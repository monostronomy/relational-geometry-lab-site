import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,extname,resolve,sep} from 'node:path';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {chromium} from '@playwright/test';
import {frequencies,logFloor} from '../../src/figures/exp003/series.mjs';
import {errorChart} from '../../src/figures/exp003/charts.mjs';
const require=createRequire(import.meta.url);
const modeKeys=['shear','breathing','centroid_shift','parallel_field','perpendicular_field'];
const near=(a,b,tolerance=1e-12)=>assert.ok(Number.isFinite(a) && Math.abs(a-b)<=tolerance,'Expected '+b+', got '+a);

async function coordinates(chart,selector){
  const geometry=await chart.evaluate((svg,selector)=>{
            const xy=element=>element.getAttribute('transform')?.match(/translate\(([-.\d]+)[, ]+([-.\d]+)\)/)?.slice(1,3).map(Number) ?? [Number(element.getAttribute('cx')),Number(element.getAttribute('cy'))];
            function axis(direction) {
              return [...svg.querySelectorAll('g[aria-label="'+direction+'-axis tick label"] text')].map(e=>({v:Number(e.textContent.replace('−','-')),pixel:xy(e)[direction==='x'?0:1]}));
            }
            return {x:axis('x'),y:axis('y'),coords:[...svg.querySelector(selector).children].map(xy)};
          },selector);
  for(const ticks of [geometry.x,geometry.y]){
    assert.ok(ticks.length>=2,'Expected at least two calibrated axis ticks');
    assert.equal(new Set(ticks.map(t=>t.v)).size,ticks.length);
  }
  return geometry;
}
function project(value,ticks,log=false){
  const scale=log?Math.log10:v=>v;
  return ticks[0].pixel+(scale(value)-scale(ticks[0].v))*(ticks[1].pixel-ticks[0].pixel)/(scale(ticks[1].v)-scale(ticks[0].v));
}

export async function evaluateFrequencies({root,evidence,record}) {
  const raw=JSON.parse(readFileSync(join(root,'content/lab/data/EXP-003.json'),'utf8')), result=frequencies(raw);
  const expected=[1555/84816,91*Math.SQRT2/1488,4643*Math.SQRT2/10416,-48077*Math.sqrt(7)/296856,-193*Math.sqrt(7)/5208];
  const samples=raw.measurements;
  let marks=0;
  for (const [i,s] of result.series.entries()) {
    assert.equal(s.key,modeKeys[i]);near(s.prediction,expected[i]);
    for(const p of s.points) {
      const input=samples.find(r=>r.amplitude===p.amplitude && r.steps_per_quarter===p.steps);
      near(p.a2,input.amplitude*input.amplitude);near(p.value,input.half_detuning_coefficients[modeKeys[i]]);marks++;
    }
    const get=a=>samples.find(r=>r.amplitude===a && r.steps_per_quarter===256).half_detuning_coefficients[modeKeys[i]];
    near(s.extrapolated,(4*get(.01)-get(.02))/3);
    assert.ok(s.extrapolationError<5e-5);
  }
  assert.equal(marks,40);assert.equal(new Set(result.series.map(s=>s.limit)).size,3);
  near(result.fullPrediction,1555/42408);near(result.fullExtrapolated,.03666769804210509);
  assert.ok(result.phaseSpread>3.26e-11 && result.phaseSpread<3.3e-11);
  record('original-rows','forty half-return coefficients, two signed field shifts, five independent extrapolations and full shear cross-check',
    {marks,series:result.series.map(s=>({mode:s.key,prediction:s.prediction,extrapolation:s.extrapolated,discrepancy:s.extrapolationError})),fullShearPhaseSpreadTurns:result.phaseSpread});
  const shuffled=structuredClone(raw);
  shuffled.measurements.reverse();
  for(const row of shuffled.measurements) row.half_detuning_coefficients=Object.fromEntries(Object.entries(row.half_detuning_coefficients).reverse());
  assert.deepEqual(frequencies(shuffled),result);
  for(const [name,mutate,pattern] of [
    ['missing-resolution',r=>r.measurements.pop(),/expected eight/],
    ['substituted-full-shear',r=>r.predicted_half_coefficients.shear=r.predicted_coefficient,/shear prediction/],
    ['swapped-modes',r=>{const v=r.measurements[0].half_detuning_coefficients;[v.shear,v.parallel_field]=[v.parallel_field,v.shear];},/coefficient differs from half-return phase/],
    ['missing-mode',r=>delete r.measurements[0].half_phase_turns.breathing,/expected five named modes/],
  ]) {const invalid=structuredClone(raw);mutate(invalid);assert.throws(()=>frequencies(invalid),pattern);record(name,'precise source diagnostic',{rejected:true});}
  const tiny=structuredClone(result.series);tiny[0].points[0].error=0;tiny[0].extrapolationError=1e-18;
  assert.ok(logFloor([0,1e-18])>0);const zero=errorChart(tiny);
  assert.ok(!/NaN|Infinity/.test(zero) && zero.includes('Exact zero displayed separately') && zero.includes('0 (exact)'));
  const {document}=parseHTML(zero);
  const zeroTick=[...document.querySelectorAll('g[aria-label="y-axis tick label"] text')].find(t=>t.textContent==='0 (exact)');
  const tickY=Number(zeroTick.getAttribute('transform').split(',')[1].replace(')',''));
  const zeroDot=document.querySelector('.errors-shear-128 circle');
  near(Number(zeroDot.getAttribute('cy')),tickY,.005);
  assert.ok(tickY<250,'Exact zero sits above the bottom axis');
  record('log-zero-and-shuffle','finite explicit zero treatment, invariant input order',{floor:logFloor([0,1e-18])});
  const browser=await chromium.launch({channel:'chrome'}),screens=[];
  const output=join(root,'dist'), mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.ttf':'font/ttf','.json':'application/json'};
  try {
    for(const enabled of [true,false]) {
      const ctx=await browser.newContext({javaScriptEnabled:enabled,viewport:{width:375,height:850},colorScheme:'dark'});
      const requests=[],outside=[];
      await ctx.route('**/*',async route=>{
        const url=new URL(route.request().url());requests.push(url.pathname);
        if(url.origin!=='https://reader.test'){outside.push(url.href);return route.abort();}
        const path=resolve(output,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
        if(!path.startsWith(output+sep)) return route.abort();
        try{await route.fulfill({contentType:mime[extname(path)],body:readFileSync(path)});}catch{await route.fulfill({status:404,body:'Missing asset'});}
      });
      const page=await ctx.newPage();await page.goto('https://reader.test/');
      await page.getByRole('link',{name:/EXP-003 · Compare/}).click();
      const figure=page.locator('figure[data-figure="V3"]'),panels=figure.locator('[data-mode]');
      assert.equal(await panels.count(),5);assert.equal(await figure.locator('svg.frequency-chart').count(),12);
      for(const [index,key] of modeKeys.entries()){
        const panel=panels.nth(index);assert.equal(await panel.getAttribute('data-mode'),key);
        for(const detail of [false,true]) for(const resolution of [128,256]) {
          const chart=panel.locator('svg').nth(detail?1:0);
          const input=samples.filter(r=>(!detail || r.amplitude<=.02) && r.steps_per_quarter===resolution).sort((a,b)=>a.amplitude-b.amplitude);
          const texts=await chart.locator('.samples-'+resolution+' title').allTextContents();
          assert.deepEqual(texts,input
            .map(r=>resolution+' steps per quarter · A = '+r.amplitude+' · '+r.half_detuning_coefficients[key]));
          const geometry=await coordinates(chart,'.samples-'+resolution);
          input.forEach((row,i)=>{
            near(geometry.coords[i][0],project(row.amplitude**2,geometry.x),.005);
            near(geometry.coords[i][1],project(row.half_detuning_coefficients[key],geometry.y),.005);
          });
        }
        for(const detail of [0,1]) for(const [selector,value] of [['.prediction-zero',expected[index]],['.extrapolated-zero',result.series[index].extrapolated]]){
          const geometry=await coordinates(panel.locator('svg').nth(detail),selector);
          near(geometry.coords[0][0],project(0,geometry.x),.005);near(geometry.coords[0][1],project(value,geometry.y),.005);
        }
        const error=figure.locator('svg[aria-label^="Absolute coefficient"]');
        for(const resolution of [128,256]) {
          const g=await coordinates(error,'.errors-'+key+'-'+resolution);
          const rows=samples.filter(r=>r.steps_per_quarter===resolution).sort((a,b)=>a.amplitude-b.amplitude);
          for(const [i,row] of rows.entries()) {
            near(g.coords[i][0],project(row.amplitude,g.x),.005);
            near(g.coords[i][1],project(Math.abs(row.half_detuning_coefficients[key]-expected[index]),g.y,true),.005);
          }
        }
        const intercept=await coordinates(error,'.error-zero-'+key);
        const measured=a=>samples.find(r=>r.amplitude===a && r.steps_per_quarter===256).half_detuning_coefficients[key];
        near(intercept.coords[0][0],project(0,intercept.x),.005);
        near(intercept.coords[0][1],project(Math.abs((4*measured(.01)-measured(.02))/3-expected[index]),intercept.y,true),.005);
        assert.equal(await panel.locator('.analytic-line line').count(),2);assert.equal(await panel.locator('.extrapolation-line path').count(),2);
      }
      await figure.locator('[data-table] summary').click();
      const rows=await figure.locator('tr[data-point]').evaluateAll(rs=>rs.map(r=>Array.from(r.cells,c=>c.textContent.trim())));
      for(const [i,key] of modeKeys.entries()) for (const r of samples) {
        const row=rows.find(c=>c[1]===result.series[i].name+' · A = '+r.amplitude+', A² = '+r.amplitude**2+', '+r.steps_per_quarter+' steps per quarter');
        assert.ok(row && row[0].includes('Measured'));near(Number(row[2]),r.half_detuning_coefficients[key]);assert.equal(row[3],'turns per amplitude squared');
      }
      if(enabled) {
        const slider=figure.getByRole('slider',{name:'Read a data point'});await slider.focus();await page.keyboard.press('ArrowRight');
        assert.ok((await slider.getAttribute('aria-valuetext')).includes('half-phase limit'));
        await figure.locator('[data-table] summary').click();
        for(const width of [375,1280]) for(const theme of ['dark','light']) for(const base of ['tinted','neutral']){
          await page.setViewportSize({width,height:850});
          await page.evaluate(([theme,base])=>Object.assign(document.documentElement.dataset,{theme,base}),[theme,base]);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
          const name=[width,theme,base].join('-')+'.png';await panels.first().screenshot({path:join(evidence,name)});screens.push(name);
        }
        await page.setViewportSize({width:375,height:850});
        await figure.locator('.frequency-zoom').evaluateAll(ds=>ds.forEach(d=>d.open=true));
        const clipped=await figure.locator('svg.frequency-chart').evaluateAll(charts=>charts.flatMap(svg=>{
          const box=svg.getBoundingClientRect();
          return [...svg.querySelectorAll('text')].filter(t=>{const rect=t.getBoundingClientRect();return rect.left<box.left-1||rect.right>box.right+1||rect.top<box.top-1||rect.bottom>box.bottom+1;}).map(t=>t.textContent);
        }));
        assert.deepEqual(clipped,[],'Chart labels must fit at mobile width');
        for(const [name,index] of [['error',5],['limits',6]]){
          const file=name+'-375.png';await figure.locator('.frequency-panels section').nth(index).screenshot({path:join(evidence,file)});screens.push(file);
        }
        await figure.locator('.frequency-zoom').evaluateAll(ds=>ds.forEach(d=>d.open=false));
        await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
        const scan=await page.evaluate(async()=>{const a=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});return {violations:a.violations.map(v=>({id:v.id,targets:v.nodes.slice(0,3).map(n=>({target:n.target,html:n.html}))})),incomplete:a.incomplete.map(v=>v.id)};});
        assert.deepEqual(scan.violations,[]);record('browser-access','keyboard values, eight visual states and no automated WCAG A/AA failures',{screens,scan});
      }
      assert.deepEqual(outside,[]);assert.ok(requests.every(r=>!r.includes('observablehq') && !r.includes('linkedom')));
      record(enabled?'svg':'no-script','seven primary plots, five small-amplitude enlargements and all source samples agree with independent table and mark checks',{marks,requests:requests.length});
      await ctx.close();
    }
  }finally{await browser.close();}
  writeFileSync(join(evidence,'v3-oracle.json'),JSON.stringify({marks,fullExtrapolated:result.fullExtrapolated,fullPhaseSpread:result.phaseSpread,screens},null,2));
}
