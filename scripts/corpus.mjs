import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { indexCorpus } from '../src/content/index.ts';

// The first model shares a paragraph with DEF-004. M-003's assumption
// is unnumbered. FAIL-006 names the failed inference without a badge.
const exceptions = [
  { id:'M-001', classification:'ASSUMPTION', title:'First dynamical assumption',
    target:['relational_geometry_research_ledger.md','DEF-004 (first dynamical assumption, M-001)','511ce9061546eaef9113924155265508f30b5dfeb3c81547464e0f051c7a357d'], reason:'The source names M-001 inside DEF-004.' },
  { id:'M-003', classification:'ASSUMPTION', title:'Waves that change the geometry supporting them',
    target:['models/M-003.md','**ASSUMPTION.**','6a7ce42ed45c0e876cf581760a6044685c4bceb45b411d0a778146d10eac3b76'],
    evidence:['models/M-003.md','# M-003 ·','2b6b36bd9cae6eca392c7715235037759164282a7e9fdd55a8c62820d94a442c'], reason:'The assumptions paragraph belongs to the model named in the document title.' },
  { id:'FAIL-006', classification:'FAILURE', title:'Inferring a physical resonance coefficient from the lower return-map terms',
    target:['proofs/CP-007-resonance.md','**FAIL-006 ·','fe5f295aa2cb36d3906256376303f3c7ed2f30e7f10e9cff3818ab235213a660'],
    evidence:['relational_geometry_research_ledger.md','| Q-027 · partial |','5402001ca3df22c534987be7426184087e4b68229dfe81fa5675ac5ea83c6851'], reason:'The comparison maps rule out the named inference, and the CP-007 cycle index lists FAIL-006.' },
];

export function sourceDocuments(lab) {
  const paths = ['relational_geometry_research_ledger.md', 'CHECKPOINT.md', 'CHANGELOG.md', 'HANDOFF.md', 'README.md'];
  for (const dir of ['models', 'proofs', 'reviews']) {
    for (const name of readdirSync(join(lab, dir)).sort()) if (name.endsWith('.md')) paths.push(dir + '/' + name);
  }
  return paths.map(path => ({ path, text: readFileSync(join(lab, path), 'utf8') }));
}

export function legacyEntries(docs) {
  function locate(id, [path, prefix, hash]) {
    const text = docs.find(d => d.path === path)?.text ?? '';
    const matches = text.split(/\r?\n/).map((text, i) => ({ text, line: i + 1, path })).filter(s => s.text.startsWith(prefix));
    const source = matches[0];
    if (!source) throw new Error(path + ' ' + id + ': source prefix not found; review its evidence');
    if (matches.length !== 1 || createHash('sha256').update(source.text).digest('hex') !== hash) {
      throw new Error(path + ':' + (source?.line ?? 1) + ' ' + id + ': stale source exception; review its evidence');
    }
    return { ...source, sha256: hash };
  }
  return exceptions.map(({id, title, classification, target, evidence, reason}) => {
    const source = locate(id, target);
    return { id, title, classification, source, evidence:evidence ? locate(id, evidence) : source, reason };
  });
}

export function readCatalog(lab) {
  const docs = sourceDocuments(lab);
  return indexCorpus(docs, legacyEntries(docs));
}
