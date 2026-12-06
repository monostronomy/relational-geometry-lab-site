import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditPage, checkWording, proofSignatures } from '../publication.mjs';
import { proofContext } from '../proof.mjs';
import { evidenceIndex } from '../evidence.mjs';
import spec from '../../src/content/figures.json' with {type:'json'};
import { badges } from '../../src/content/evidence.ts';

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
  const trusted = await proofSignatures(context);
  const route = '/proofs/cp-005-standing/';
  const html = readFileSync(join(root,'dist',route.slice(1),'index.html'),'utf8');
  const check = (page,approvals=[]) => auditPage(page,route,context,index,trusted,approvals);
  assert.ok(html.includes('implicit function theorem'));
  check(html);
  assert.throws(()=>check(html.replace('implicit function theorem','verified physical theory')),/source proof does not match/);
  for (const snippet of [
    '<p>PR<strong>OVEN</strong> in nature</p>', '<span data-preview="Verified in a browser">hover</span>',
    '<svg><title>Proof confirms a hypothesis</title></svg>', '<img alt="a proven prediction">',
    '<meta name="description" content="A new theorem">','<a aria-label="Verified prediction">Next</a>',
  ]) assert.throws(()=>check(html.replace('</body>',snippet+'</body>')),/site wording requires exact human approval/);
  assert.throws(()=>check(html.replace('</body>','<span data-lab-proof="fake">proven</span></body>')),/source proof does not match/);
  assert.throws(()=>check(html.replace(context.manifest.licenses.notices,'/missing')),/missing footer source/);
  const fixture = {text:'A theorem in the source.',surface:route+' p',reason:'Mutation test only.',source:'R-024',signedBy:'mono'};
  const sentence = '<p>'+fixture.text+'</p>';
  check(html.replace('</body>',sentence+'</body>'),[fixture]);
  assert.throws(()=>check(html.replace('</body>',sentence.replace('the source','another source')+'</body>'),[fixture]),/site wording/);
  assert.throws(()=>checkWording(fixture.text,fixture.surface,[{...fixture,signedBy:'automation'}]),/human approval/);
  record('published-wording','original proof and exact approved fixture pass; visible, metadata, ARIA, SVG, forged source and changed approval fail',{checked:8});
  const figure = index.figures.find(f=>f.id==='V1');
  const surfaces = ['caption','legend','table','alternative','reader'];
  const panel = '<figure data-figure="V1" data-evidence="Illustration">'+figure.layers.flatMap(layer=>surfaces.map(surface=>
    '<span data-layer="'+layer.id+'" data-evidence-surface="'+surface+'">'+layer.evidence+'</span>')).join('')+'</figure>';
  const insert = part => html.replace('</main>',part+'</main>');
  check(insert(panel));
  assert.throws(()=>check(insert(panel.replace(' data-evidence="Illustration"',''))),/V1 has missing evidence/);
  assert.throws(()=>check(insert(panel.replace('data-evidence-surface="table"','data-evidence-surface="legend"'))),/V1 assumption missing table evidence/);
  assert.throws(()=>check(insert(panel.replace('>Illustration</span>','>Derived</span>'))),/V1 motion omits its evidence label/);
  record('layer-surfaces','model assumption, derived formula, measured inputs and illustrative integration retain their labels on five surfaces',{figure:figure.id,surfaces});
}
