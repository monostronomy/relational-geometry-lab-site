import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {readFileSync,statSync,writeFileSync} from 'node:fs';
import {extname,join} from 'node:path';
import {chromium} from '@playwright/test';
import {assertPolicy,checkInputs,checkStatic,inspectHTML,previewOrigin,routes} from '../preview-policy.mjs';

const require=createRequire(import.meta.url);
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf','.woff2':'font/woff2','.woff':'font/woff','.json':'application/json','.txt':'text/plain'};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const fixtureOrigin='https://reader.test';
const redirectPath='/proofs/CP-005-standing.md';
const missingPath='/absent-reader-page-for-verification';
const capture=(folder,file,value)=>writeFileSync(join(folder,file),JSON.stringify(value,null,2)+'\n');

function responseRules(dist){
  const rules=[],redirects=new Map();
  for(const line of readFileSync(join(dist,'_headers'),'utf8').split('\n')){
    if(!line.trim() || line.trim().startsWith('#'))continue;
    if(!/^\s/.test(line))rules.push({pattern:line.trim(),headers:{}});
    else {
      const i=line.indexOf(':');assert.ok(i>0);
      rules.at(-1).headers[line.slice(0,i).trim().toLowerCase()]=line.slice(i+1).trim();
    }
  }
  for(const line of readFileSync(join(dist,'_redirects'),'utf8').trim().split('\n')){
    const [from,to,status]=line.split(/\s+/);assert.equal(status,'301');redirects.set(from,to);
  }
  return {redirects,headers(path){
    const result={};
    for(const {pattern,headers} of rules){
      // reader.test is a local preview fixture. Provider hostname rules are checked on the hosted deployment.
      if(pattern.startsWith('https:'))continue;
      if(pattern===path || pattern.endsWith('*') && path.startsWith(pattern.slice(0,-1))) {
        for(const [key,value] of Object.entries(headers))result[key]=result[key]?result[key]+', '+value:value;
      }
    }
    return result;
  }};
}

async function crawl({dist,files,evidence,origin,enabled=true,hosted=false}){
  const rules=responseRules(dist),browser=await chromium.launch({channel:'chrome'}),trace=[],scans=[],errors=[],screens=[];
  const prefix=(hosted?'hosted':'local')+(enabled?'':'-no-script');
  try{
    const ctx=await browser.newContext({javaScriptEnabled:enabled,viewport:{width:375,height:850},colorScheme:'dark',serviceWorkers:'block'});
    let action='load';
    await ctx.addInitScript(()=>{window.policyIssues=[];document.addEventListener('securitypolicyviolation',e=>window.policyIssues.push(e.violatedDirective));});
    await ctx.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname;
      if(url.origin!==origin || request.method()!=='GET'){errors.push(request.method()+' '+url.origin+path);return route.abort();}
      if(hosted)return route.continue();
      if(rules.redirects.has(path))return route.fulfill({status:301,headers:{location:rules.redirects.get(path)}});
      const file=path.slice(1)+(path.endsWith('/')?'index.html':'');
      if(!files.includes(file)){
        if(path!==missingPath)errors.push(path);
        return route.fulfill({status:404,contentType:'text/html',body:readFileSync(join(dist,'404.html')),headers:rules.headers(path)});
      }
      return route.fulfill({body:readFileSync(join(dist,file)),contentType:types[extname(file)],headers:rules.headers(path)});
    });
    ctx.on('request',request=>{
      const url=new URL(request.url());
      if(url.origin!==origin || request.method()!=='GET')errors.push('Unexpected browser request '+request.method()+' '+url.origin+url.pathname);
    });
    const responses=[];
    ctx.on('response',response=>{
      const path=new URL(response.url()).pathname,initiator=action;
      if(response.status()===301)return;
      responses.push((async()=>{
        const headers=new Headers(await response.allHeaders());
        if(path===missingPath){assert.equal(response.status(),404);assertPolicy(headers,path,{checkCache:false});}
        else {assert.equal(response.status(),200,path);assertPolicy(headers,path);}
        assert.equal(headers.has('set-cookie'),false,path);
        if(hosted && routes.includes(path))assert.match(headers.get('x-robots-tag')??'',/noindex/i);
        const size=await response.request().sizes();
        trace.push({action:initiator,method:response.request().method(),path,status:response.status(),type:response.request().resourceType(),responseBytes:size.responseBodySize});
      })().catch(e=>errors.push(String(e.message))));
    });
    const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
    const manifest=JSON.parse(readFileSync(join(dist,'build.json')));
    const axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
    for(const [index,path] of routes.entries()){
      action='read '+path;
      if(index===0)await page.goto(origin+'/');
      if(index===1)await page.getByRole('link',{name:'Read R-024 and explore the standing wave'}).click();
      if(index===2)await page.getByRole('link',{name:'Explore the recorded frequency shifts in EXP-003'}).click();
      assert.equal(new URL(page.url()).pathname,path);
      const footer=await page.locator('footer').innerText();assert.ok(footer.includes(manifest.lab.commit)&&footer.includes(manifest.lab.committedAt.slice(0,10)));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      if(index===0)assert.equal(await page.locator('.open-questions a').count(),3);
      if(index===1){assert.equal(await page.locator('.katex').count(),68);assert.ok(await page.locator('[data-figure="V1"] [data-still]').count());}
      if(index===2){assert.equal(await page.locator('[data-mode]').count(),5);assert.ok(await page.locator('[data-figure="V3"] a[href="/data/EXP-003.json"]').count());}
      if(enabled){
        await page.evaluate(axe);
        const scan=await page.evaluate(async()=>{
          const result=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});
          return {violations:result.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),incomplete:result.incomplete.map(v=>v.id)};
        });
        scans.push({path,...scan});assert.deepEqual(scan.violations,[],path);
        writeFileSync(join(evidence,prefix+'-'+['home','proof','experiment'][index]+'-accessibility.txt'),await page.locator('main').ariaSnapshot());
      }
      if(!hosted && enabled){
        const name=['home','proof','experiment'][index];
        for(const media of ['screen','print']){
          await page.emulateMedia({media});
          let target=index===0?page.locator('main header'):index===1?page.locator('.stage-image'):page.locator('.frequency-mode').first();
          await target.scrollIntoViewIfNeeded();await page.evaluate(()=>document.fonts.ready);
          const file=name+'-'+(media==='screen'?'mobile':'print')+'.png';
          if(index===0 && media==='screen')await page.screenshot({path:join(evidence,file)});
          else await target.screenshot({path:join(evidence,file)});
          screens.push(file);
          if(media==='print'){
            assert.equal(await page.locator('.topbar').isVisible(),false);
            assert.equal(await page.locator('footer').isVisible(),true);
            await page.evaluate(()=>scrollTo(0,0));
            const overview=name+'-print-page.png';await page.screenshot({path:join(evidence,overview)});screens.push(overview);
          }
        }
        await page.emulateMedia({media:'screen'});
      }
      if(enabled)assert.deepEqual(await page.evaluate(()=>window.policyIssues),[],path);
    }
    if(enabled){
      action='change local settings and phase';
      await page.locator('[data-toggle-theme]').click();
      await page.goto(origin+routes[1]+'?a=0.04&frame=7&scale=1');
      await page.waitForFunction(()=>document.querySelector('[data-motion-stage]')?.dataset.step==='7');
      const other=await ctx.newPage();await other.goto(origin+routes[1]);
      await other.waitForSelector('[data-transport]:not([hidden])');
      assert.equal(await other.locator('[data-motion-stage]').getAttribute('data-step'),'0');
      assert.equal(await other.locator('#wave-amplitude').inputValue(),'0.08');
      assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),['rgl-reading']);
      assert.deepEqual(await page.evaluate(()=>Object.keys(sessionStorage)),[]);
      assert.deepEqual(await ctx.cookies(),[]);
      assert.deepEqual(await page.evaluate(()=>window.policyIssues),[]);
      await ctx.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Blocked','SecurityError');}}));
      await page.goto(origin+'/');
      await page.locator('[data-toggle-theme]').click();
      assert.ok(await page.locator('.open-questions').isVisible());
    }
    action=hosted?'permanent redirect':'declared redirect destination';
    assert.equal(rules.redirects.get(redirectPath),routes[1]);
    // Playwright handles only the first hop of a fulfilled 301 in an offline profile.
    // The real preview follows the redirect over HTTP and checks fragment inheritance.
    await page.goto(origin+(hosted?redirectPath:rules.redirects.get(redirectPath))+'#constructing-a-periodic-orbit');
    assert.equal(new URL(page.url()).pathname,routes[1]);assert.equal(new URL(page.url()).hash,'#constructing-a-periodic-orbit');
    assert.equal(await page.locator('#constructing-a-periodic-orbit').count(),1);
    action='missing page';
    const missing=await page.goto(origin+missingPath);assert.equal(missing.status(),404);
    assert.equal(await page.getByRole('heading',{level:1}).innerText(),'Page not found');
    assert.ok((await page.locator('footer').innerText()).includes(manifest.lab.commit));
    await page.waitForLoadState('networkidle');await Promise.all(responses);
    assert.deepEqual(errors,[]);
    capture(evidence,prefix+'-crawl.json',{origin,siteCommit:manifest.siteCommit,labCommit:manifest.lab.commit,trace,scans,screens});
    return {routes,requests:trace.length,scans,screens};
  } finally{await browser.close();}
}

export async function evaluatePreview({root,evidence,record,localOnly=false}){
  const dist=join(root,'dist'),files=checkStatic(root,dist);
  for(const path of ['functions/test.js','_worker.js','src/pages/api/test.ts','wrangler.toml','public/_worker.js','dist/_worker.js'])assert.throws(()=>checkInputs([path]),/deployment entry/);
  for(const html of ['<script>1</script>','<form action="/test"></form>','<button onclick="focus()">x</button>'])assert.throws(()=>inspectHTML(html,'fixture',new Set()),/forbidden|external/);
  const inventory=files.map(path=>({path,bytes:statSync(join(dist,path)).size})).sort((a,b)=>b.bytes-a.bytes);
  assert.ok(inventory.length<=20000 && inventory[0].bytes<=25*1024*1024);
  record('static-files','Only the three reader pages and static files, within the Pages Free limits',{files:files.length,largest:inventory[0]});
  const manifest=JSON.parse(readFileSync(join(dist,'build.json')));
  const redirects=responseRules(dist).redirects;
  assert.equal(redirects.get(redirectPath),routes[1]);assert.equal(redirects.get('/experiments/EXP-003'),routes[2]);
  for(const [from,to] of redirects){assert.ok(routes.includes(to),from);assert.ok(!redirects.has(to));}
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
  assert.equal(manifest.siteCommit,git('rev-parse','HEAD'));assert.equal(manifest.siteDirty,false);
  assert.equal(manifest.lab.commit,git('ls-tree','HEAD','--','content/lab').split(/\s+/)[2]);
  for(const item of manifest.datasets)assert.equal(hash(readFileSync(join(dist,item.path))),item.sha256);
  for(const enabled of [true,false]){
    const summary=await crawl({dist,files,evidence,origin:fixtureOrigin,enabled});
    record(enabled?'three-page-reader':'without-javascript','Original research, both figures, exact pin, first-party GET requests and declared redirect destination',summary);
  }
  if(localOnly)return;
  if(!process.env.RGL_PREVIEW_URL)return ['commit-specific Cloudflare Pages deployment','mono preview, accessibility and Pages settings review'];
  const origin=previewOrigin(process.env.RGL_PREVIEW_URL);
  const expected=files.filter(f=>!['_headers','_redirects','404.html'].includes(f));
  for(const file of expected){
    const path='/'+(file.endsWith('index.html') ? file.slice(0,-'index.html'.length) : file);
    const response=await fetch(origin+path,{redirect:'error',signal:AbortSignal.timeout(15000)});
    assert.equal(response.status,200,file);assertPolicy(response.headers,path);
    assert.equal(hash(Buffer.from(await response.arrayBuffer())),hash(readFileSync(join(dist,file))),file);
  }
  for(const [from,to] of responseRules(dist).redirects){
    const redirect=await fetch(origin+from,{redirect:'manual',signal:AbortSignal.timeout(15000)});
    assert.equal(redirect.status,301,from);assert.equal(new URL(redirect.headers.get('location'),origin).href,origin+to);
  }
  const missing=await fetch(origin+missingPath,{redirect:'error',signal:AbortSignal.timeout(15000)});
  assert.equal(missing.status,404);assertPolicy(missing.headers,missingPath,{checkCache:false});
  assert.equal(hash(Buffer.from(await missing.arrayBuffer())),hash(readFileSync(join(dist,'404.html'))));
  for(const enabled of [true,false])record(enabled?'hosted-preview':'hosted-no-script','Genuine Pages response headers, first-party assets and anchored navigation',await crawl({dist,files,evidence,origin,enabled,hosted:true}));
  if(!process.env.RGL_REVIEW_COMMENT)return ['mono preview, accessibility and Pages settings review'];
  const id=process.env.RGL_REVIEW_COMMENT;
  assert.match(id,/^[1-9]\d{0,17}$/);
  const repo='repos/monostronomy/relational-geometry-lab-site';
  const api=path=>JSON.parse(execFileSync('gh',['api',repo+path],{encoding:'utf8'}));
  const comment=api('/issues/comments/'+id);
  assert.equal(comment.user.login,'monostronomy');
  const number=new URL(comment.issue_url).pathname.match(/^\/repos\/monostronomy\/relational-geometry-lab-site\/issues\/(\d+)$/)?.[1];
  assert.ok(number);const pr=api('/pulls/'+number);
  assert.equal(pr.head.repo.full_name,'monostronomy/relational-geometry-lab-site');assert.equal(pr.head.sha,manifest.siteCommit);
  const lines=comment.body.split(/\r?\n/).map(s=>s.trim());
  assert.ok(lines.includes('Accept slice 1 '+origin),'The review must accept this immutable preview');
  record('owner-acceptance','mono accepted this exact hosted preview',{comment:comment.html_url,origin,site:manifest.siteCommit,lab:manifest.lab.commit});
}
