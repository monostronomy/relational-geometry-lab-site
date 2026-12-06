import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {chromium} from '@playwright/test';
import {trajectory,expansion,stageMotion,stepsPerQuarter} from '../../src/figures/standing-wave/model.ts';
import {openStatic} from '../browser/static-output.mjs';
const require=createRequire(import.meta.url);
const near=(a,b,t)=>assert.ok(Math.abs(a-b)<=t,'Expected '+b+' ± '+t+', got '+a);
export async function evaluateStanding({root,evidence,record}) {
  const data=JSON.parse(readFileSync(join(root,'content/lab/data/EXP-003.json'),'utf8')),shots=data.measurements;
  const zero=trajectory(0,shots);
  assert.ok(zero.points.every(p=>p.field===0 && p.radius===1 && p.fieldSpeed===0 && p.radialSpeed===0));
  const native=[],remainders=[];
  for(const input of shots) {
    const o=trajectory(input.amplitude,shots,input.steps_per_quarter),last=o.points.at(-1),half=o.points[o.steps/2];
    const closure=Math.max(Math.hypot(last.radius-input.initial_radius,last.radialSpeed),Math.hypot(last.field/input.amplitude-1,last.fieldSpeed/input.amplitude));
    near(closure,input.full_period_closure,2e-13);assert.ok(closure<2e-10);
    near(half.field,-input.amplitude,2e-11);near(half.radius,input.initial_radius,2e-11);
    const minima=o.points.filter((p,i,a)=>i>0 && i<a.length-1 && p.radius<a[i-1].radius && p.radius<a[i+1].radius);
    assert.equal(minima.length,2);
    const radiusError=Math.max(...o.points.map(p=>Math.abs(p.radius-p.approxRadius)));
    const fieldError=Math.max(...o.points.map(p=>Math.abs(p.field-p.approxField)));
    native.push({A:o.A,stepsPerQuarter:o.resolution,closure,nativeClosure:input.full_period_closure,minima:minima.length});
    if(o.resolution===stepsPerQuarter)remainders.push({A:o.A,radiusError,fieldError});
  }
  remainders.sort((a,b)=>b.A-a.A);
  for(let i=1;i<remainders.length;i++) {
    const big=remainders[i-1],small=remainders[i];
    assert.ok(big.radiusError/small.radiusError>15 && big.radiusError/small.radiusError<17);
    assert.ok(big.fieldError/small.fieldError>28 && big.fieldError/small.fieldError<36);
  }
  const a=.08, run=trajectory(a,shots);near(run.swing,.0002752688172043011,1e-12);
  const time=.63,phase=Math.sqrt(8)*(1-61*a*a/186)*time;
  near(expansion(a,time).radius,1-2*a*a/3+2*a*a*Math.cos(2*phase)/93,1e-14);
  near(expansion(a,time).field,a*Math.cos(phase)+a*a*a*(Math.cos(3*phase)-Math.cos(phase))/744,1e-14);
  assert.equal(trajectory(.15,shots).shot,false);
  const model=stageMotion(run),p=model.snapshot(17);assert.equal(p.marks.length,4);
  writeFileSync(join(evidence,'v1-oracle.json'),JSON.stringify({native,remainders,leadingSwing:run.swing},null,2));
  record('native-return','equilibrium, eight native shooting grids, half-cycle sign and two radius minima',{native,remainders,leadingSwing:run.swing});
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const path='/proofs/cp-005-standing/';
    const {page,context,failures}=await openStatic(browser,join(root,'dist'),path+'?a=0.08&frame=17&scale=1',{viewport:{width:375,height:850},colorScheme:'dark'});
    const stage=page.locator('#standing-stage'),wave=page.locator('[data-wave]'),amplitude=page.locator('#wave-amplitude');
    await wave.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('#standing-stage').dataset.step==='17');
    assert.equal(await stage.getAttribute('data-gain'),'1');
    const before=await stage.locator('[data-stage-readout]').textContent();
    await stage.getByRole('button',{name:'True scale'}).click();assert.equal(await stage.getAttribute('data-gain'),'40');
    assert.equal(await stage.locator('[data-stage-readout]').textContent(),before);
    await stage.locator('[data-scrub]').fill('32');
    const xs=await wave.locator('.trace-live [data-clock]').evaluateAll(lines=>lines.map(l=>Number(l.getAttribute('x1'))));
    assert.deepEqual(xs,[203.5,203.5]);
    await page.waitForFunction(()=>new URL(location.href).searchParams.get('frame')==='32');
    await page.reload();await page.waitForFunction(()=>document.querySelector('#standing-stage').dataset.step==='32');
    assert.equal(await stage.getAttribute('data-gain'),'40');
    await stage.getByRole('button',{name:'Reset'}).click();assert.equal(await stage.getAttribute('data-step'),'0');
    await amplitude.fill('0.15');await page.waitForFunction(()=>document.querySelector('[data-seed]').textContent.includes('estimated'));
    assert.ok((await wave.locator('#wave-scope').textContent()).includes('no numerical upper bound'));
    assert.ok((await amplitude.evaluate(e=>getComputedStyle(e).backgroundImage)).includes('repeating-linear-gradient'));
    await amplitude.fill('0.04');assert.ok((await wave.locator('[data-seed]').textContent()).includes('EXP-003 shooting'));
    assert.ok((await wave.locator('#wave-scope').textContent()).includes('no numerical upper bound'));
    await amplitude.fill('0');assert.ok((await wave.locator('#wave-scope').textContent()).includes('radius is one'));
    await stage.locator('[data-scrub]').fill('51');
    assert.ok((await stage.locator('[data-stage-readout]').textContent()).includes('radius 1.000000000 · mode field 0.0000000'));
    await amplitude.fill('0.08');await page.waitForFunction(()=>document.querySelector('.trace-live svg')?.dataset.amplitude==='0.08');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await stage.locator('[data-play]').click();
    await page.waitForFunction(()=>Number(document.querySelector('#standing-stage').dataset.step)>1);
    await stage.locator('[data-play]').click();
    const paused=await stage.getAttribute('data-step');
    await page.waitForFunction(expected=>new URL(location.href).searchParams.get('frame')===expected,paused);
    await page.reload();await page.waitForFunction(expected=>document.querySelector('#standing-stage').dataset.step===expected,paused);
    await page.emulateMedia({media:'print'});assert.match(await wave.locator('.print-settings').innerText(),/on-screen view when printed/);const shared=new URL(page.url());shared.hash='standing-wave';assert.equal(await wave.locator('[data-print-url]').textContent(),shared.href);
    await page.emulateMedia({media:'screen'});
    await page.goto('https://reader.test'+path+'?a=bad&frame=999&scale=100');
    await stage.locator('[data-play]').waitFor();assert.equal(await amplitude.inputValue(),'0.08');assert.equal(await stage.getAttribute('data-step'),'0');
    await amplitude.fill('0.001');await page.waitForFunction(()=>document.querySelector('.trace-live svg')?.dataset.amplitude==='0.001');
    for(const chart of await wave.locator('.trace-live svg').all()){
      const ticks=await chart.locator('g[aria-label="y-axis tick label"] text').allTextContents();
      assert.ok(ticks.length>=2);assert.equal(new Set(ticks).size,ticks.length);
    }
    await amplitude.fill('0.08');await page.waitForFunction(()=>document.querySelector('.trace-live svg')?.dataset.amplitude==='0.08');
    await stage.screenshot({path:join(evidence,'standing-mobile.png')});
    await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
    const scan=await page.evaluate(async()=>{const result=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});return {violations:result.violations.map(v=>({id:v.id,targets:v.nodes.slice(0,3).map(n=>n.target)})),incomplete:result.incomplete.map(v=>v.id)};});
    assert.deepEqual(scan.violations,[]);assert.deepEqual(failures,[]);
    record('browser-controls','same phase on both plots, real URL reload, scale reset, estimates separated from saved seeds and unquantified range',{traceCursor:xs,scale:40,scan});
    await context.close();
    const plain=await openStatic(browser,join(root,'dist'),path,{javaScriptEnabled:false,viewport:{width:375,height:850},colorScheme:'light'});
    assert.ok(await plain.page.locator('[data-still]').isVisible());
    assert.equal(await plain.page.locator('.trace-live svg').count(),2);assert.equal(await plain.page.locator('math').count(),68);
    await plain.page.emulateMedia({media:'print'});assert.ok(await plain.page.locator('.trace-print').isVisible());assert.ok(await plain.page.locator('.print-settings').isVisible());assert.equal(await plain.page.locator('.print-settings').innerText(),'Printed reference frame at A = 0.08.');assert.deepEqual(plain.failures,[]);
    record('static-and-print','68 mathematical expressions, both static traces, four-site drawing and reference setting',{scripts:false});
    await plain.context.close();
  }finally{await browser.close();}
}
