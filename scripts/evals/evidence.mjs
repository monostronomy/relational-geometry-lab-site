import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditPage, checkWording, proofSignatures } from '../publication.mjs';
import { proofContext } from '../proof.mjs';
import { evidenceIndex } from '../evidence.mjs';
import spec from '../../src/content/figures.json' with {type:'json'};
import { badges, claimView } from '../../src/content/evidence.ts';

export async function evaluateEvidence({root,record}) {
  const context = await proofContext(root);
  const index = evidenceIndex(context);
  const claims = new Map(index.claims.map(claim => [claim.id,claim]));
  for (const id of ['Q-018','Q-027','Q-031','FAIL-003']) {
    assert.ok(claims.get(id).open); assert.equal(claims.get(id).result,false);
  }
  assert.equal(claims.get('Q-016').open,false);
  assert.equal(claims.get('Q-001').badge,'Open');
  assert.equal(claims.get('R-001').badge,'Source');
  assert.equal(claims.get('R-024').badge,'Derived');
  assert.equal(claims.get('R-024').result,true);
  assert.equal(claims.get('FAIL-003').badge,'Failure');
  assert.ok(claims.get('R-030').partialAnswers.includes('Q-018'));
  const entries = new Map(context.entries);
  entries.set('Q-018',{...entries.get('Q-018'),disposition:{status:'partial'}});
  const multi = {...entries.get('R-030'), statement:{text:'A partial answer to Q-018 and Q-031.'}};
  assert.deepEqual(claimView(multi,entries).partialAnswers,['Q-018','Q-031']);
  assert.ok(claims.get('R-030').reviewPaths.length);
  assert.equal(claims.get('R-030').formal,'none recorded');
  assert.equal(claims.get('SPEC-001').result,false);
  assert.equal(Object.keys(badges).length,9);
  record('claim-status','original labels, current openness, partial answers and formal status are independent',{open:index.claims.filter(c=>c.open).map(c=>c.id),partial:claims.get('R-030').partialAnswers});
  const changed = (name, change, error) => {
    const copy = structuredClone(spec);
    change(copy);
    assert.throws(()=>evidenceIndex(context,copy),error);
    record(name,'figure and source diagnostic',{rejected:true});
  };
  changed('missing-frame',s=>delete s.figures[0].evidence,/V1: missing or invalid frame/);
  changed('wrong-label',s=>s.sources['R-024'].classification='SOURCE',/V1: R-024 at proofs\/CP-005-standing\.md:3 changed/);
  changed('stale-statement',s=>s.sources['R-033'].sha256='0'.repeat(64),/V3: R-033 at proofs\/CP-006-other-phases\.md:3 statement changed/);
  changed('missing-key',s=>s.figures[1].layers[1].keys.push('measurements.*.notRecorded'),/V3: samples missing or nonnumeric data\/EXP-003\.json#measurements\.\*\.notRecorded/);
  changed('browser-as-derived',s=>s.figures[0].layers[1].evidence='Derived',/V1: motion incompatible or missing evidence/);
  changed('unreleased-data',s=>s.figures[0].layers[3].dataset='EXP-404',/V1: initial-data needs a released dataset/);
  changed('malformed-manifest',s=>delete s.sources,/expected sources and figures/);
  changed('malformed-routes',s=>s.figures[0].routes='bad',/V1: invalid planned route/);
  changed('malformed-keys',s=>s.figures[0].layers[3].keys='period',/V1: initial-data invalid dataset keys/);
  changed('unknown-field',s=>s.figures[1].layers[0].datset='EXP-003',/V3 layer: invalid fields/);
  changed('unused-source',s=>s.sources['unused']={},/unused source unused/);
  changed('mixed-origins',s=>s.figures[1].layers[0].sources.push('EXP-003'),/V3: prediction requires DERIVED source, found EXP-003/);
  const published = JSON.parse(readFileSync(join(root,'dist/evidence.json'),'utf8'));
  const {pages,...emitted} = published;
  assert.deepEqual(emitted,index);
  assert.ok(pages.some(page=>page.attributedProofs === 1));
  assert.equal(JSON.parse(readFileSync(join(root,'dist/build.json'),'utf8')).siteCommit,context.manifest.siteCommit);
  const law = context.entries.get('R-001'), ls=law.statement;
  const lines=context.sourceText.get(ls.path).split(/\r?\n/).slice(ls.line-1);
  const headings=[...context.prepared.get(ls.path).headingDepths];
  const own=headings.filter(([line])=>line<=ls.line).at(-1)?.[1] ?? 1;
  const boundary=headings.find(([line,depth])=>line>ls.line && depth<=own);
  const next=boundary ? boundary[0]-ls.line : -1;
  const hash=t=>createHash('sha256').update(t).digest('hex');
  const mixed=structuredClone(spec);
  mixed.sources[law.id]={path:ls.path,classification:'SOURCE',sha256:hash(ls.text),sectionSha256:hash((next<0?lines:lines.slice(0,next)).join('\n').trimEnd())};
  mixed.figures[0].layers.push({id:'law',name:'Price law',evidence:'Source',origin:'source',sources:[law.id]});
  assert.equal(evidenceIndex(context,mixed).figures[0].layers.at(-1).evidence,'Source');
  mixed.figures[0].layers.at(-1).evidence='Schematic';
  assert.throws(()=>evidenceIndex(context,mixed),/law incompatible or missing evidence/);
  changed('changed-supporting-math',s=>s.sources['R-024'].sectionSha256='0'.repeat(64),/R-024.*supporting source section changed/);
  const trusted = await proofSignatures(context);
  const route = '/proofs/cp-005-standing/';
  const html = readFileSync(join(root,'dist',route.slice(1),'index.html'),'utf8');
  const check = (page,approvals=[]) => auditPage(page,route,context,index,trusted,approvals);
  assert.ok(html.includes('implicit function theorem'));
  check(html);
  assert.throws(()=>check(html.replace('implicit function theorem','verified physical theory')),/source proof does not match/);
  for (const modification of [
    html.replace('<article data-lab-proof','<article hidden data-lab-proof'),
    html.replace(/(<article data-lab-proof[^>]*>[\s\S]*?<a )href="[^"]+"/,'$1href="#different"'),
    html.replace('</article>','<hr></article>'),
  ]) { assert.notEqual(modification,html); assert.throws(()=>check(modification),/source proof does not match/); }
  for (const snippet of [
    '<p>PR<strong>OVEN</strong> in nature</p>', '<span data-preview="Verified in a browser">hover</span>',
    '<svg><title>Proof confirms a hypothesis</title></svg>', '<img alt="a proven prediction">',
    '<p>See<br>verified</p>','<p>The theorems apply</p>','<p>An example ver&shy;ified here</p>',
    '<input type="button" value="Confirms a theory">','<input aria-valuetext="proven">',
    '<script type="application/ld+json">{"description":"theorem"}</script>',
    '<meta property="og:title" content="Theorems">',
    '<meta name="description" content="A new theorem">','<a aria-label="Verified prediction">Next</a>',
  ]) assert.throws(()=>check(html.replace('</body>',snippet+'</body>')),/site wording requires exact human approval/);
  assert.throws(()=>check(html.replace('</body>','<span data-lab-proof="fake">proven</span></body>')),/source proof does not match/);
  assert.throws(()=>check(html.replace(context.manifest.licenses.notices,'/missing')),/missing footer source/);
  const fixture = {text:'A theorem in the source.',surface:route+' p',reason:'Mutation test only.',source:'R-024',signedBy:'mono'};
  const sentence = '<p>'+fixture.text+'</p>';
  check(html.replace('</body>',sentence+'</body>'),[fixture]);
  assert.throws(()=>check(html.replace('</body>',sentence.replace('the source','another source')+'</body>'),[fixture]),/site wording/);
  assert.throws(()=>checkWording(fixture.text,fixture.surface,[{...fixture,signedBy:'automation'}]),/human approval/);
  record('published-wording','original proof and exact approved fixture pass; visible, metadata, ARIA, SVG, forged source and changed approval fail',{proofStructure:true,metadata:true,linkedData:true,accessibleNames:true});
  const figure = index.figures.find(f=>f.id==='V1');
  const surfaces = ['caption','legend','table','alternative','reader'];
  const marks=surface=>figure.layers.map(layer=>'<span>'+layer.name+' · <span data-layer="'+layer.id+'" data-evidence-surface="'+surface+'">'+layer.evidence+'</span></span>').join(' ');
  const panel='<figure data-figure="V1" data-evidence="Illustration" aria-describedby="alt">'+
    '<figcaption><span data-frame-evidence>Illustration</span>'+marks('caption')+'</figcaption>'+
    '<ul aria-label="Figure legend"><li>'+marks('legend')+'</li></ul>'+
    '<table><tbody><tr><th scope="row">'+marks('table')+'</th></tr></tbody></table>'+
    '<div id="alt">'+marks('alternative')+'</div><div role="group" aria-label="Evidence by layer">'+marks('reader')+'</div></figure>';
  const insert = part => html.replace('</main>',part+'</main>');
  check(insert(panel));
  const swapped=panel.replace('Numerical motion ·','Model geometry ·');
  assert.throws(()=>check(insert(swapped)),/V1 motion misplaced or hidden caption evidence/);
  assert.throws(()=>check(insert(panel.replace('<figure','<div').replace('</figure>','</div>'))),/V1 must use a figure element/);
  assert.throws(()=>check(insert(panel.replace('>Derived</span>','>Possibly Derived</span>'))),/omits its evidence label/);
  assert.throws(()=>check(insert(panel.replace(' data-evidence="Illustration"',''))),/V1 has missing evidence/);
  assert.throws(()=>check(insert(panel.replace('data-evidence-surface="table"','data-evidence-surface="legend"'))),/V1 assumption misplaced or hidden legend evidence/);
  assert.throws(()=>check(insert(panel.replace('data-layer="motion" data-evidence-surface="caption">Illustration','data-layer="motion" data-evidence-surface="caption">Derived'))),/V1 motion omits its evidence label/);
  assert.throws(()=>check(insert(panel.replace('<table>','<table hidden>'))),/omits its evidence label/);
  assert.throws(()=>check(insert(panel.replace('>Derived</span>','><span hidden>Derived</span></span>'))),/omits its evidence label/);
  assert.throws(()=>check(insert(panel.replace('<table>','<table role="presentation">'))),/misplaced or hidden table evidence/);
  assert.throws(()=>check(insert(panel.replace('aria-describedby="alt"','aria-describedby="proof"'))),/misplaced or hidden alternative evidence/);
  assert.throws(()=>check(insert(panel.replace('data-layer="motion" data-evidence-surface="caption">Illustration','data-layer="motion" data-evidence-surface="caption"><span aria-hidden="true">Illustration</span>'))),/omits its evidence label/);
  assert.throws(()=>check(insert(panel.replace('data-frame-evidence','data-no-label'))),/missing visible frame evidence/);
  const quotePath='proofs/CP-005-standing.md';
  const originals=context.sourceText.get(quotePath).split('\n');
  const i=originals.findIndex(s=>s.includes('implicit function theorem'));
  const line=originals[i].replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const quote='<q data-lab-quote="'+quotePath+'#L'+(i+1)+'" cite="'+context.commitBase+'/'+quotePath+'?plain=1#L'+(i+1)+'">'+line+'</q>';
  check(insert(quote));
  assert.throws(()=>check(insert(quote.replace('implicit function','different'))),/quotation differs/);
  record('layer-surfaces','model assumption, derived formula, measured inputs and illustrative integration retain their labels on five surfaces',{figure:figure.id,surfaces});
}
