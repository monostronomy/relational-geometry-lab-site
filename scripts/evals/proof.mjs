import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from '@playwright/test';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import katex from 'katex';
import remarkMath from 'remark-math';
import { walk } from '../../src/plugins/remark-tex-delims.mjs';
import { build } from 'astro';
import { prepareMarkdown } from '../../src/plugins/remark-tex-delims.mjs';
import { proofContext, renderProof, standing, mathOptions } from '../proof.mjs';

const file = 'proofs/fixture.md';
const source = [
  '# Actions & phases', 'A bare R-024 and [R-017](../models/M-003.md#r-017--a-field-that-moves-the-sites-in-time).',
  'Literal cost \\$7, inline \\(a+b\\), and '+ '`'+ '\\(code\\) $1$'+'`'+'.',
  '## First', '$$', '  \\boxed{x} = 1 \\tag{1}', '$$', 'Use equation (1). A list choice (1) stays prose.',
  '## Second','\\[\\begin{pmatrix}1&0\\\\0&1\\end{pmatrix}\\tag{1}\\]','See equation (1).',
  '## First','[First equation](#eq-first-1).', '```text','A $1$ and \\(x\\).','```',
  'Use (2) dimensions as prose. In (1) dimensions as well.',
].join('\n');
async function fixture(text, context) {
  const parsed = await prepareMarkdown(text,file);
  const headings = new Map(context.headings).set(file,new Set(parsed.headings.values()));
  return renderProof(file,parsed,{ ...context, files:new Set([...context.files,file]),headings });
}

export async function evaluateProof({root,evidence,record}) {
  process.env.ASTRO_TELEMETRY_DISABLED='1';
  const context = await proofContext(root);
  const output = mkdtempSync(join(evidence,'render-'));
  let browser;
  try {
    let formulaCount = 0;
    for (const [path,parsed] of context.prepared) {
      const validate = () => tree => {
        walk(tree,node => {
          if (!['math','inlineMath'].includes(node.type)) return;
          const raw = parsed.original(node);
          const displayMode = node.type === 'math' || raw.startsWith('$$') || raw.startsWith('\\[');
          try { katex.renderToString(node.value,{...mathOptions,displayMode}); }
          catch (error) { throw new Error(path+':'+node.position.start.line+': '+error.message); }
          formulaCount++;
        });
        tree.children = [];
      };
      const processor = await createMarkdownProcessor({syntaxHighlight:false,smartypants:false,remarkPlugins:[remarkMath,validate]});
      await processor.render(parsed.normalized);
    }
    // Pin-specific counts catch silent losses while allowing an intentional new pin.
    if (context.manifest.lab.commit === 'cf3bbe712f7856be1957a981d872f7990d1f7a62a8bdf64863655a0138d0ab14') {
      assert.deepEqual([context.prepared.size,formulaCount],[39,3020]);
    }
    record('corpus-math','all recognized formulas at the historical pin parse in strict KaTeX', {documents:context.prepared.size,formulaCount});
    const proof = await renderProof(standing,context.prepared.get(standing),context);
    assert.equal(proof.displays,5);
    if (context.manifest.lab.commit.startsWith('cf3bbe712f78')) assert.equal(proof.inline,63);
    const through = await fixture('# Links\n\nR-017 and Q-016.\n\n[Line](../models/M-003.md?plain=1#L44)',context);
    assert.ok(through.code.includes('/models/M-003.md#r-017--a-field-that-moves-the-sites-in-time'));
    assert.ok(through.code.includes('/relational_geometry_research_ledger.md?plain=1#L'));
    assert.ok(through.code.includes('/models/M-003.md?plain=1#L44'));
    const sample = await fixture(source,context);
    assert.deepEqual(sample.headings.map(h => h.slug),['actions--phases','first','second','first-1']);
    assert.deepEqual([sample.inline,sample.displays,sample.codeBlocks],[1,2,1]);
    assert.ok(sample.code.includes('list choice (1) stays prose.'));
    assert.ok(sample.code.includes('In (1) dimensions as well.'));
    const fences = await fixture(['# Samples','','~~~~','before','```','after','~~~~','','1. Example','','   ````','   one','   ```','   two','   ````'].join('\n'),context);
    assert.ok(fences.code.includes('before\n```\nafter'));
    assert.ok(fences.code.includes('one\n```\ntwo'));
    const readme = readFileSync(join(root,'content/lab/README.md'),'utf8');
    const meanWidth = readme.split('\n').filter(line => line.includes('\\(')).join('\n');
    assert.ok(meanWidth.length > 0);
    const alternate = await fixture(meanWidth,context);
    assert.ok(alternate.inline > 0);
    const cp3path = 'proofs/CP-003.md';
    const cp3 = await renderProof(cp3path,context.prepared.get(cp3path),context);
    assert.ok(cp3.code.includes('data-preview="Equation (1)"'));
    record('source-fixtures','real standing proof, CP-003 tags, README alternate delimiters and duplicate GitHub heading slugs',
      { standingDisplays:proof.displays,standingInline:proof.inline,cp003Displays:cp3.displays,readmeInline:alternate.inline });
    for (const [name,markdown,message] of [
      ['bad line','# Link\n\n[Line](../models/M-003.md?plain=1#L99999)',/fixture\.md:3: missing lab source line/],
      ['bad formula','# T\n\n$\\notAnActualSymbol$', /fixture\.md:3:.*KaTeX/],
      ['duplicate tag','# T\n\n$$a\\tag{1}$$\n\n$$b\\tag{1}$$', /fixture\.md:5: duplicate equation/],
      ['ambiguous equation',source+'\n\nUse equation (1).',/fixture\.md:\d+: ambiguous equation/],
      ['missing file','# T\n\n[missing](unknown.md)',/fixture\.md:3: missing lab target/],
      ['missing anchor','# T\n\n[missing](../models/M-003.md#no-such-heading)',/fixture\.md:3: missing lab anchor/],
      ['remote image','# T\n\n![Figure](https://example.com/figure.png)',/fixture\.md:3: image needs a local/],
      ['reference image','# T\n\n![Figure][plot]\n\n[plot]: figure.png',/fixture\.md:3: image needs a local/],
      ['neutral HTML','# T\n\n<span>Original formatting</span>',/fixture\.md:3: authored HTML/],
      ['unsupported TeX URL','# T\n\n$\\url{https://example.com}$',/fixture\.md:3:.*unsupported TeX command/],
      ['malformed URL','# T\n\n[Odd](%z1)',/fixture\.md:3: invalid URL encoding/],
      ['incorrect citation','# T\n\n[R-017](../README.md)',/fixture\.md:3: R-017 points outside/],
      ['duplicate element ID','# Latex source\n\n## Latex-source-1\n\n$$x$$',/fixture\.md:5: duplicate rendered ID/],
      ['ambiguous dollar','# T\n\n\\(x$y\\)',/fixture\.md:3: dollar inside alternate/],
      ['unknown record','# T\n\nR-999.',/fixture\.md:3: unknown research ID/],
      ['unsupported scheme','# T\n\n[Test](javascript:example)',/fixture\.md:3: unsupported link/],
    ]) {
      await assert.rejects(fixture(markdown,context),message);
      record(name,'reject with source file and line',{rejected:true});
    }
    await build({root,outDir:output});
    writeFileSync(join(output,'sample.html'),'<!doctype html><html lang="en"><title>Equation fixtures</title><main>'+sample.code+'</main></html>');
    browser = await chromium.launch({channel:'chrome'});
    const mime = {'.html':'text/html','.css':'text/css','.js':'application/javascript','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf'};
    for (const javaScriptEnabled of [true,false]) {
      const ctx = await browser.newContext({javaScriptEnabled,viewport:{width:375,height:800},permissions:['clipboard-read','clipboard-write']});
      const external = [];
      await ctx.route('**/*', async route => {
        const {origin,pathname} = new URL(route.request().url());
        if (origin !== 'https://reader.test') {
          external.push(route.request().url());
          return route.abort();
        }
        const target = resolve(output,'.'+decodeURIComponent(pathname)+(pathname.endsWith('/') ? 'index.html' : ''));
        if (!target.startsWith(output+sep)) return route.abort();
        try { await route.fulfill({contentType:mime[extname(target)],body:readFileSync(target)}); }
        catch { await route.fulfill({status:404,body:'Missing asset'}); }
      });
      const page = await ctx.newPage();
      await page.goto('https://reader.test/');
      await page.getByRole('link',{name:/R-024/}).click();
      await page.locator('math').first().waitFor({state:'attached'});
      const math = page.locator('math');
      const mathCount = await math.count();
      assert.equal(await math.count(),proof.inline+proof.displays);
      assert.equal(await page.locator('math annotation[encoding="application/x-tex"]').count(),await math.count());
      assert.equal(await page.locator('.katex-error, a a').count(),0);
      const ids = await page.locator('[id]').evaluateAll(nodes => nodes.map(n => n.id));
      assert.equal(new Set(ids).size,ids.length);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1));
      const scroll = page.locator('.math-scroll').first();
      await scroll.focus();
      assert.ok(await scroll.evaluate(el => el === document.activeElement && el.scrollWidth > el.clientWidth));
      const href = await page.locator('a').filter({hasText:'R-017'}).first().getAttribute('href');
      assert.ok(href.includes('/blob/'+context.manifest.lab.commit+'/models/M-003.md#r-017--'));
      if (javaScriptEnabled) {
        const raw = readFileSync(join(root,'content/lab',standing),'utf8').split('$$')[1];
        const id = page.locator('a[data-preview]').filter({hasText:'R-017'}).first();
        await id.focus();
        await page.getByRole('tooltip').waitFor({state:'visible'});
        await page.keyboard.press('Escape');
        assert.equal(await page.getByRole('tooltip').count(),0);
        await page.getByRole('button',{name:/^Copy LaTeX/}).first().click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()),raw);
      } else {
        assert.equal(await page.getByRole('button',{name:/^Copy LaTeX/}).count(),0);
      }
      // Fulfill only the authored source navigation with a local stand-in.
      // A math asset or script fetching a remote URL is still a test failure.
      const sourceTarget = new URL(href);
      await page.route(sourceTarget.origin+sourceTarget.pathname, route => route.fulfill({contentType:'text/html',body:'<title>Pinned research source</title>'}));
      await page.locator('a').filter({hasText:'R-017'}).first().focus();
      await Promise.all([page.waitForURL(href),page.keyboard.press('Enter')]);
      assert.equal(page.url(),href);
      await page.goBack();
      assert.ok(new URL(page.url()).pathname.endsWith('/proofs/cp-005-standing/'));
      await page.goto('https://reader.test/sample.html');
      await page.getByRole('link',{name:'First equation'}).click();
      assert.equal(new URL(page.url()).hash,'#eq-first-1');
      await page.goBack();
      assert.equal(new URL(page.url()).hash,'');
      assert.equal(await page.locator('a a').count(),0);
      assert.equal(await page.locator('a[href="#eq-second-1"]').count(),1);
      assert.ok((await page.locator('pre code').first().textContent()).includes('A $1$ and \\(x\\).'));
      assert.deepEqual(external,[]);
      record(javaScriptEnabled?'browser':'no-javascript','375 px proof, keyboard scroll, working anchors and Back with zero external requests',
        {mathElements:mathCount,viewport:375,external,javaScriptEnabled});
      await ctx.close();
    }
  } finally { await browser?.close(); rmSync(output,{recursive:true,force:true}); }
}
