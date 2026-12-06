import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { build } from 'astro';
import { prepareFonts } from '../fonts.mjs';
import { chromium } from '@playwright/test';
const require = createRequire(import.meta.url);
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.json': 'application/json' };
export async function evaluateLayout({ root, evidence, record }) {
  await prepareFonts(root);
  mkdirSync(join(root,'.astro'), {recursive:true});
  const output = mkdtempSync(join(root,'.astro','layout-fixture-'));
  let browser;
  try {
    // Test-only routes use the same layouts; a normal build never emits them.
    await build({ root, outDir: output, integrations: [{ name: 'layout-fixtures', hooks: {
      'astro:config:setup': ({ injectRoute }) => {
        for (const name of ['reading', 'explorer']) injectRoute({ pattern: '/fixture/' + name, entrypoint: join(root, 'tests/browser', name + '.astro') });
      },
    } }] });
    browser = await chromium.launch({ channel: 'chrome' });
    const contextFor = async options => {
      const ctx = await browser.newContext(options);
      await ctx.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== 'https://reader.test') return route.abort();
        const file = resolve(output, '.' + decodeURIComponent(url.pathname) + (url.pathname.endsWith('/') ? 'index.html' : ''));
        if (!file.startsWith(output + sep)) return route.abort();
        try { await route.fulfill({ contentType: mime[extname(file)] ?? 'application/octet-stream', body: readFileSync(file) }); }
        catch { await route.fulfill({ status: 404, body: 'Missing fixture asset' }); }
      });
      return ctx;
    };
    const ctx = await contextFor({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark', permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('https://reader.test/fixture/reading/');
    const fontResults = [];
    await page.locator('.settings summary').click();
    for (const [preset, display, ui] of [['a','Array','Khand'],['b','Clash Display','Satoshi'],['c','Cabinet Grotesk','General Sans']]) {
      await page.selectOption('[data-pref="font"]', preset);
      const loaded = await page.evaluate(async ([display, ui]) => {
        const check = async (selector, family) => {
          const actual = getComputedStyle(document.querySelector(selector)).fontFamily.split(',')[0].replaceAll('"','').trim();
          const faces = await document.fonts.load('16px "' + family + '"');
          return actual === family && faces.length === 1 && faces[0].status === 'loaded';
        };
        return await check('.brand',display) && await check('[data-toggle-theme]',ui);
      }, [display,ui]);
      assert.ok(loaded, 'Local UI font pair failed: ' + preset);
      fontResults.push([display, ui]);
    }
    await page.selectOption('[data-pref="font"]', 'a');
    const accentResults = [];
    for (const theme of ['dark','light']) {
      await page.selectOption('[data-pref="theme"]', theme);
      for (const base of ['tinted','neutral']) {
      await page.selectOption('[data-pref="base"]',base);
      for (const accent of ['indigo','orange','emerald','volt','crimson','gold','graphite']) {
        await page.selectOption('[data-pref="accent"]', accent);
        const colors = await page.evaluate(() => {
          const probe = document.createElement('span');
          document.body.append(probe);
          const rgb = token => { probe.style.color = 'var(--' + token + ')'; return getComputedStyle(probe).color; };
          const data = Object.fromEntries(['accent-primary','accent-text','canvas','surface','focus-ring','series-1'].map(k => [k,rgb(k)]));
          probe.remove();
          return data;
        });
        const luminance = rgb => rgb.match(/[\d.]+/g).slice(0,3).map(n => +n / 255)
          .map(x => x <= .04045 ? x/12.92 : ((x+.055)/1.055)**2.4).reduce((n,x,i) => n + x*[.2126,.7152,.0722][i],0);
        const ratio = (a,b) => (Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
        const link = ratio(colors['accent-text'],colors.canvas);
        const surfaceText = ratio(colors['accent-text'],colors.surface);
        const focus = Math.min(ratio(colors['focus-ring'],colors.canvas),ratio(colors['focus-ring'],colors.surface));
        assert.ok(link >= 5 && surfaceText >= 4.5 && focus >= 3, theme + ' ' + accent + ' link ' + link + ' focus ' + focus);
        const fallback = accent === 'graphite' || (theme === 'light' && ['orange','emerald','volt','gold'].includes(accent));
        assert.equal(colors['focus-ring'], fallback ? (theme === 'dark' ? 'rgb(145, 201, 224)' : 'rgb(31, 111, 139)') : colors['accent-primary']);
        assert.equal(colors['series-1'], theme === 'dark' ? 'rgb(90, 153, 255)' : 'rgb(20, 72, 196)');
        accentResults.push({theme,base,accent,link,surfaceText,focus});
      }
      }
    }
    await page.locator('[data-reset-settings]').click();
    await page.locator('.settings summary').click();
    record('owner-design', 'six locally loaded faces, seven accents across both themes, correct focus fallback and stable data colors', { fontResults, accentResults });
    const measures = [];
    for (const width of [375,800,801,1099,1100,1279,1280]) {
      await page.setViewportSize({ width, height: 900 });
      const measured = await page.evaluate(() => ({
        onPage: document.documentElement.scrollWidth,
        toc: document.querySelector('.toc').getBoundingClientRect().width,
        note: getComputedStyle(document.querySelector('.sidenote')).gridColumnStart,
        noteX: document.querySelector('.sidenote').getBoundingClientRect().left,
        copyX: document.querySelector('.section-copy').getBoundingClientRect().left,
        drawer: document.querySelector('.mobile-nav').getBoundingClientRect().width > 0,
        bar: document.querySelector('.topbar').getBoundingClientRect().height,
      }));
      assert.equal(measured.bar, 56);
      assert.ok(measured.onPage <= width + 1);
      assert.equal(measured.toc, width >= 1280 ? 220 : width >= 1100 ? 200 : 0);
      assert.equal(measured.drawer, width < 1100);
      assert.equal(measured.noteX > measured.copyX + 100, width >= 1280);
      measures.push({ width, ...measured });
    }
    const measureLines = () => page.locator('p[data-measure]').evaluateAll(paragraphs => {
      const lengths = [];
      for (const p of paragraphs) {
        const text = p.firstChild;
        const r = document.createRange();
        let y, count = 0;
        for (let i = 0; i < text.length; i++) {
          r.setStart(text, i); r.setEnd(text, i + 1);
          const top = r.getBoundingClientRect().top;
          if (y !== undefined && Math.abs(top - y) > 1) { lengths.push(count); count = 0; }
          y = top; count++;
        }
      }
      return lengths.slice(0, 10).sort((a,b) => a-b);
    });
    const sampled = [];
    for (const width of [801,1100,1280]) {
      await page.setViewportSize({width,height:900});
      const data = await measureLines();
      assert.equal(data.length,10);
      const middle = (data[4]+data[5])/2;
      assert.ok(middle >= 66 && middle <= 75, width+'px full-line median '+middle);
      sampled.push({width,median:middle});
    }
    const lines = await measureLines();
    assert.equal(lines.length, 10);
    const median = (lines[4] + lines[5]) / 2;
    record('breakpoints', '56 px bar, 220/200 px TOC and inline notes below 1280 px', { measures });
    writeFileSync(join(evidence,'line-measure.json'), JSON.stringify({ expected:[66,75], lines, median,sampled },null,2) + '\n');
    const ref = page.locator('a[data-preview]');
    const delay = await ref.evaluate(link => new Promise(resolve => {
      const start = performance.now();
      const observer = new MutationObserver(() => {
        if (link.getAttribute('aria-describedby')?.includes('reference-preview')) {
          observer.disconnect(); resolve(performance.now() - start);
        }
      });
      observer.observe(link, {attributes:true,attributeFilter:['aria-describedby']});
      link.focus();
    }));
    assert.ok(delay >= 295 && delay < 3000, 'Unexpected preview delay ' + delay);
    await page.getByRole('tooltip').waitFor({ state: 'visible' });
    const text = await page.getByRole('tooltip').textContent();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('tooltip').count(), 0);
    assert.equal(await ref.evaluate(a => a === document.activeElement), true);
    await page.locator('.topbar .brand').focus();
    await ref.hover();
    await page.getByRole('tooltip').waitFor({ state:'visible' });
    assert.equal(await page.getByRole('tooltip').textContent(), text);
    await page.keyboard.press('Escape');
    await page.getByText('Copy code', { exact: true }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await page.locator('#copy-source').textContent());
    record('controls', '300 ms preview, consistent focus and hover, Escape keeps focus, verbatim clipboard', { preview: text, delayMs:delay });
    const scans = [], contrast = [];
    for (const width of [375,1280]) {
      await page.setViewportSize({width,height:900});
      for (const theme of ['dark','light']) {
        await page.locator('.settings summary').click();
        await page.selectOption('[data-pref="theme"]', theme);
        for (const base of ['tinted','neutral']) {
          await page.selectOption('[data-pref="base"]', base);
          const ratios = await page.evaluate(() => {
            const luminance = color => {
              const [r,g,b] = color.match(/[\d.]+/g).slice(0,3).map(n => Number(n)/255)
                .map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
              return .2126*r + .7152*g + .0722*b;
            };
            const bg = luminance(getComputedStyle(document.documentElement).backgroundColor);
            return ['.prose p','.prose h1','.provenance','a[data-preview]'].map(sel => {
              const fg = luminance(getComputedStyle(document.querySelector(sel)).color);
              return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05);
            });
          });
          assert.ok(ratios.every(value => value >= 4.5));
          contrast.push({width,theme,base,body:ratios[0],heading:ratios[1],footer:ratios[2],link:ratios[3]});
          for (const size of ['small','normal','large']) {
            await page.selectOption('[data-pref="size"]', size);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
          }
        }
        await page.selectOption('[data-pref="size"]', 'normal');
        await page.selectOption('[data-pref="base"]', 'tinted');
        await page.locator('.settings summary').click();
        await page.evaluate(() => scrollTo(0,0));
        await page.screenshot({ path: join(evidence, theme + '-' + width + '.png') });
        await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
        const result = await page.evaluate(async () => {
          const { violations, incomplete } = await window.axe.run(document, { runOnly: { type:'tag', values:['wcag2a','wcag2aa','wcag21aa','wcag22aa'] } });
          return { violations: violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), incomplete: incomplete.map(v => v.id) };
        });
        assert.deepEqual(result.violations, []);
        scans.push({ width, theme, ...result });
      }
    }
    record('readability', 'no overflow in 24 theme, base, scale and width combinations; no automated A/AA violations at four checkpoints', { scans });
    await page.setViewportSize({width:375,height:800});
    await page.locator('.mobile-nav summary').focus();
    await page.keyboard.press('Enter');
    await page.locator('.mobile-nav a[href="#example"]').focus();
    await page.keyboard.press('Enter');
    assert.equal(new URL(page.url()).hash, '#example');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('.prose h1').evaluate(e => getComputedStyle(e).color),'rgb(17, 24, 39)');
    assert.equal(await page.locator('.topbar').isVisible(), false);
    assert.equal(await page.locator('.provenance').isVisible(), true);
    await page.emulateMedia({media:'screen'});
    await page.goto('https://reader.test/fixture/explorer/');
    for (const width of [375,1280]) {
      await page.setViewportSize({width,height:800});
      await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
      const violations = await page.evaluate(async () => (await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v => v.id));
      assert.deepEqual(violations,[]);
      scans.push({layout:'explorer',width,violations});
    }
    for (const name of ['Explorer controls','Explorer data']) {
      await page.getByRole('region',{name}).focus();
      assert.equal(await page.getByRole('region',{name}).evaluate(n => n === document.activeElement), true);
    }
    const lightPalettes = [];
    for (const javaScriptEnabled of [false,true]) {
      const alternate = await contextFor({javaScriptEnabled, viewport:{width:375,height:800}, colorScheme:'light'});
      if (javaScriptEnabled) await alternate.addInitScript(() => Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Denied','SecurityError');}}));
      const p = await alternate.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto('https://reader.test/fixture/reading/');
      assert.ok(await p.locator('main h1').isVisible());
      assert.equal(await p.locator('[data-js-controls]').isVisible(),javaScriptEnabled);
      lightPalettes.push(await p.evaluate(() => {
        const style = getComputedStyle(document.documentElement);
        return Object.fromEntries([...style].filter(key => /^--(?:c60-|c30-|series-|div-|status-|focus-|figure-bg|accent-text)/.test(key)).map(key => [key,style.getPropertyValue(key).trim().toLowerCase()]));
      }));
      assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--series-1').trim().toLowerCase()),'#1448c4');
      await p.locator('.mobile-nav summary').click(); await p.locator('.mobile-nav a[href="#proof"]').click();
      assert.equal(new URL(p.url()).hash, '#proof');
      await alternate.close();
    }
    assert.deepEqual(lightPalettes[0],lightPalettes[1]);
    const missing = await contextFor({viewport:{width:375,height:800}});
    let blockedPreference = false;
    await missing.route(/initial-preferences[^/]*[.]js$/, route => { blockedPreference = true; return route.abort(); });
    const fallback = await missing.newPage();
    fallback.on('pageerror', error => errors.push(error.message));
    await fallback.goto('https://reader.test/fixture/reading/');
    assert.equal(blockedPreference,true);
    assert.equal(await fallback.locator('[data-js-controls]').isVisible(),false);
    await fallback.locator('.mobile-nav summary').click();
    await fallback.locator('.mobile-nav a[href="#proof"]').click();
    assert.equal(new URL(fallback.url()).hash,'#proof');
    await missing.close();
    assert.deepEqual(errors, []);
    record('fallbacks', 'print retains provenance, rails focus, no JS or storage still permits navigation', { pageErrors: errors, browser: browser.version() });
    writeFileSync(join(evidence,'measurements.json'), JSON.stringify({measures,lines,scans,contrast},null,2) + '\n');
    assert.ok(median >= 66 && median <= 75, 'Full-line median: ' + median + ' characters; samples: ' + lines);
    record('line-length', '66–75 characters on ten full visual lines in prose', { lines, median,sampled });

  } finally {
    await browser?.close();
    rmSync(output, { recursive:true, force:true });
  }
}
