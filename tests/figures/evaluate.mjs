import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join,extname,sep} from 'node:path';
import {createRequire} from 'node:module';
import {build} from 'astro';
import {chromium} from '@playwright/test';
import {rk4} from '../../src/lib/rk4.ts';
import {labData, validateRows} from '../../src/lib/labData.ts';
const require=createRequire(import.meta.url);
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.ttf':'font/ttf'};

export async function evaluateFigures({root,evidence,record}) {
  const errors=[];
  for(const n of [32,64,128]) {
    let state=[1,0]; const dt=2*Math.PI/n;
    for(let i=0;i<n;i++) state=rk4(state,dt,([x,v])=>[v,-x]);
    errors.push(Math.hypot(state[0]-1,state[1]));
  }
  const ratios=[errors[0]/errors[1],errors[1]/errors[2]];
  assert.ok(ratios.every(value=>value>12 && value<20));
  writeFileSync(join(evidence,'oscillator.json'),JSON.stringify({steps:[32,64,128],errors,ratios,units:'model state norm'},null,2));
  record('oscillator','RK4 global order four against the analytic full-period return',{errors,ratios});
  const {frame,dataFor}=await labData('V3',root);
  assert.throws(()=>validateRows(frame,{},[]),/V3 missing text equivalent for prediction/);
  assert.throws(()=>dataFor('undeclared'),/V3 undeclared has no released dataset/);
  const raw=JSON.parse(readFileSync(join(root,'content/lab/data/EXP-003.json'),'utf8'));
  const values=[raw.predicted_half_coefficients.shear,raw.measurements.find(row=>row.steps_per_quarter===256 && row.amplitude===.08).half_detuning_coefficients.shear];
  const fine=raw.measurements.filter(r=>r.steps_per_quarter===256).sort((a,b)=>a.amplitude-b.amplitude);
  values.push((4*fine[0].half_detuning_coefficients.shear-fine[1].half_detuning_coefficients.shear)/3);
  assert.throws(()=>validateRows({...frame,layers:frame.layers.slice(1)},{},[]),/layer list differs/);
  record('source-and-alternatives','numeric values from original rows; dropping the equivalent or source fails',{values});
  const dir=mkdtempSync(join(evidence,'frames-'));
  let browser;
  try {
    await build({root,outDir:dir,integrations:[{name:'figure-fixture',hooks:{'astro:config:setup':({injectRoute})=>
      injectRoute({pattern:'/fixture/figures',entrypoint:join(root,'tests/figures/fixture.astro')})}}]});
    browser=await chromium.launch({channel:'chrome'});
    const outside=[];
    const make=async options=>{
      const context=await browser.newContext(options);
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin!=='https://reader.test'){outside.push(url.href);return route.abort();}
        const path=resolve(dir,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
        if(!path.startsWith(dir+sep)) return route.abort();
        try {await route.fulfill({contentType:mime[extname(path)]??'application/octet-stream',body:readFileSync(path)});}
        catch {await route.fulfill({status:404,body:'Missing local asset'});}
      });
      const page=await context.newPage();
      await page.goto('https://reader.test/fixture/figures/');
      return {context,page};
    };
    for (const density of [1,2]) {
      const {context,page}=await make({deviceScaleFactor:density,viewport:{width:800,height:800},colorScheme:'dark'});
      const stage=page.locator('#test-stage'), canvas=stage.locator('canvas');
      const control=label=>stage.getByRole('button',{name:label,exact:true});
      assert.equal(await stage.getByRole('img',{name:'Displacement fixture'}).count(),1);
      const step=async()=>Number(await stage.getAttribute('data-step'));
      await stage.scrollIntoViewIfNeeded();await canvas.waitFor({state:'visible'});
      assert.equal(await canvas.getAttribute('aria-label'),'Displacement fixture');
      assert.equal(await stage.locator('[data-still]').isVisible(),false);
      await page.waitForTimeout(2050);assert.equal(await step(),0);
      const ratio=await canvas.evaluate(el=>el.width/el.getBoundingClientRect().width);
      assert.ok(Math.abs(ratio-density)<.01);
      await control('Play').click();await page.waitForFunction(()=>Number(document.querySelector('#test-stage').dataset.step)>1);
      await control('Pause').click();const stopped=await step();
      await page.waitForTimeout(2050);assert.equal(await step(),stopped);
      await control('Step').focus();await page.keyboard.press('Enter');assert.equal(await step(),stopped+1);
      await control('Play').click();await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
      await page.waitForFunction(()=>document.querySelector('#test-stage').dataset.playing==='false');
      const offscreen=await step();await stage.scrollIntoViewIfNeeded();await page.waitForTimeout(200);assert.equal(await step(),offscreen);
      await control('Reset').click();assert.equal(await step(),0);
      await stage.locator('[data-scrub]').focus();await page.keyboard.press('ArrowRight');
      assert.equal(await step(),1);
      // Locate actual blue canvas pixels, away from the neutral reference line.
      const markX=()=>canvas.evaluate(el=>{
        const ctx=el.getContext('2d'), data=ctx.getImageData(0,0,el.width,el.height).data;
        let sum=0,count=0;
        for(let i=0;i<data.length;i+=4) if(data[i]===90 && data[i+1]===153 && data[i+2]===255) {sum+=(i/4)%el.width+.5;count++;}
        if(!count)throw new Error('Missing shear-colored mark');
        return sum/count*600/el.width;
      });
      await stage.locator('[data-scrub]').fill('20');
      const magnified=await markX(),readout=await stage.locator('[data-stage-readout]').textContent();
      await control('True scale').click();const actual=await markX();
      assert.ok(Math.abs((magnified-300)/(actual-300)-3)<.06);
      assert.equal(await stage.locator('[data-stage-readout]').textContent(),readout);
      assert.ok((await stage.locator('[data-gain]').textContent()).endsWith('×1'));
      await stage.locator('[data-transport] button').evaluateAll(nodes=>{for(const n of nodes){const rect=n.getBoundingClientRect();if(Math.min(rect.width,rect.height)<24) throw new Error('small control '+n.textContent);}});
      const figure=page.locator('figure'),nav=figure.getByRole('slider',{name:'Read a data point'});
      await nav.focus();assert.ok((await nav.getAttribute('aria-valuetext')).includes('Derived'));
      await page.keyboard.press('ArrowRight');assert.ok((await nav.getAttribute('aria-valuetext')).includes('Measured'));
      await figure.locator('summary').click();
      assert.deepEqual(await figure.locator('tr[data-point] td:nth-child(3)').allTextContents(),values.map(String));
      const geometry=()=>figure.locator('[data-panel] circle').evaluateAll(points=>points.map(p=>[p.getAttribute('cx'),p.getAttribute('stroke')]));
      const color=()=>figure.locator('[data-panel] circle').first().evaluate(p=>getComputedStyle(p).stroke);
      assert.equal(await color(),'rgb(90, 153, 255)');
      const original=await geometry();
      await page.locator('[data-toggle-theme]').click();
      assert.deepEqual(await geometry(),original);
      assert.equal(await color(),'rgb(20, 72, 196)');
      await page.waitForFunction(()=>{const c=document.querySelector('#test-stage canvas'),rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        for(let i=0;i<rgba.length;i+=4) if(rgba[i]===20 && rgba[i+1]===72 && rgba[i+2]===196) return true;
        return false;
      });assert.equal(await step(),20);
      assert.equal(await nav.inputValue(),'1');
      const result=await figure.ariaSnapshot();
      assert.ok(result.includes('Analytic prediction') && result.includes('Measured'));
      writeFileSync(join(evidence,'accessible-figure.txt'),result+'\n');
      await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
      const scan=await page.evaluate(async()=>{const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});return {violations:r.violations.map(v=>v.id),incomplete:r.incomplete.map(v=>v.id)};});
      assert.deepEqual(scan.violations,[]);
      await figure.locator('summary').click();
      await page.emulateMedia({media:'print'});assert.ok(await figure.locator('tr[data-point]').first().isVisible());assert.equal(await stage.locator('[data-still]').isVisible(),true);assert.equal(await canvas.isVisible(),false);
      record('stage-dpr-'+density,'stationary load, pause, off-screen stop, keyboard steps, calibrated displacement, same data and print',{ratio,stopped,offscreen,magnified,actual,values,scan});
      await context.close();
    }
    const reduced=await make({reducedMotion:'reduce'});
    assert.equal(await reduced.page.getByRole('button',{name:'Play'}).isDisabled(),true);
    await reduced.page.locator('[data-scrub]').fill('12');assert.equal(await reduced.page.locator('#test-stage').getAttribute('data-step'),'12');
    await reduced.context.close();
    const fallback=await make({javaScriptEnabled:false,viewport:{width:375,height:800},colorScheme:'light'});
    assert.equal(await fallback.page.locator('[data-still]').isVisible(),true);
    assert.equal(await fallback.page.locator('[data-transport]').isVisible(),false);
    assert.equal(await fallback.page.locator('[data-panel]').count(),2);
    await fallback.page.locator('figure summary').click();
    assert.deepEqual(await fallback.page.locator('tr[data-point] td:nth-child(3)').allTextContents(),values.map(String));
    await fallback.page.screenshot({path:join(evidence,'static-mobile.png'),fullPage:true});
    await fallback.context.close();assert.deepEqual(outside,[]);
    record('reduced-and-static','scrubbing only under reduced motion; matched static diagrams and table with scripts disabled',{data:values,externalRequests:outside});
  } finally {await browser?.close();rmSync(dir,{recursive:true,force:true});}
}
