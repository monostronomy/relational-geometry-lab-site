import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { legacyEntries, sourceDocuments } from '../corpus.mjs';
import { classifications, indexCorpus, mentions } from '../../src/content/index.ts';

const ledger = 'relational_geometry_research_ledger.md';
const fixture = text => [{ path: 'proofs/fixture.md', text }];
const expectedCounts = { CE: 3, CP: 7, DEF: 8, EXP: 3, FAIL: 6, M: 3, Q: 31, R: 41, REV: 6, SPEC: 1, SRC: 23 };

export function evaluateCatalog({ root, evidence, record }) {
  const docs = sourceDocuments(join(root, 'content/lab'));
  const catalog = indexCorpus(docs, legacyEntries(docs));
  const byId = new Map(catalog.entries.map(entry => [entry.id, entry]));
  const sources = new Map(docs.map(doc => [doc.path, doc.text.split(/\r?\n/)]));
  // Independently transcribed ID ranges in the CP-007 ledger, including its
  // founding speculation. A new or removed record needs an inventory review.
  const expected = Object.entries(expectedCounts).flatMap(([prefix, max]) =>
    Array.from({ length: max }, (_, i) => prefix + '-' + String(i + 1).padStart(3, '0')));
  assert.deepEqual([...byId.keys()].sort(), expected.sort());
  for (const entry of catalog.entries) {
    for (const source of [entry.source, entry.statement, ...entry.reviewReferences]) assert.equal(sources.get(source.path)[source.line - 1], source.text);
    assert.ok(entry.firstSentence && entry.title && entry.route.startsWith('/'));
    assert.equal(entry.anchor, entry.id.toLowerCase());
    assert.equal(entry.formalVerification, 'none recorded');
    for (const id of entry.references) assert.ok(byId.has(id));
  }
  for (const [id, refs] of catalog.references) {
    assert.ok(byId.has(id) && refs.length > 0);
    for (const ref of refs) assert.ok(mentions(ref.text).includes(id));
  }
  record('inventory', '132 independent CP-007 IDs round-trip to original source lines', { counts: expectedCounts, records: byId.size, documents: docs.length });

  const expectedRecords = [
    ['R-001', 'SOURCE', ledger, null], ['DEF-007', 'DEFINITION', 'proofs/CP-004.md', null],
    ['R-024', 'DERIVED', 'proofs/CP-005-standing.md', null], ['R-030', 'DERIVED', 'proofs/CP-006-confinement.md', null],
    ['Q-018', null, ledger, 'partial'], ['Q-016', null, ledger, 'resolved'], ['Q-027', null, ledger, 'partial'], ['Q-031', null, ledger, 'open'],
    ['FAIL-003', 'FAILURE', ledger, 'open'], ['FAIL-006', 'FAILURE', 'proofs/CP-007-resonance.md', null],
    ['SPEC-001', 'SPECULATION', ledger, null], ['Q-001', 'CONJECTURE', ledger, 'open'],
    ['CE-003', 'COUNTEREXAMPLE', 'proofs/CP-005-flow.md', null], ['M-003', 'ASSUMPTION', 'models/M-003.md', null],
    ['EXP-003', 'EXPERIMENT', 'reviews/CP-006.md', null], ['SRC-016', 'SOURCE', 'proofs/CP-005-floquet.md', null],
  ];
  for (const [id, label, path, disposition] of expectedRecords) {
    const entry = byId.get(id);
    assert.deepEqual([entry.classification, entry.source.path, entry.disposition?.status ?? null], [label, path, disposition], id);
  }
  assert.equal(byId.get('Q-016').disposition.wording, 'resolved near zero amplitude');
  assert.match(byId.get('R-030').statement.text, /partial answer to Q-018/);
  assert.ok(byId.get('R-030').references.includes('Q-018'));
  assert.ok(byId.get('R-030').reviewReferences.some(s => s.path === 'reviews/CP-006.md'));
  assert.deepEqual([...new Set(catalog.entries.map(r => r.classification).filter(Boolean))].sort(), [...classifications].sort());
  record('meaning', 'all nine classifications, qualified dispositions and independent review references', { oracleRecords: expectedRecords.length, examples: ['R-001','R-030','Q-016','FAIL-003'] });

  const active = '**R-001 · DERIVED.** Original wording.';
  const sample = [active, '**A heading.** Plain text.', '\u0060R-888\u0060', '> **R-989 · DERIVED.** A quotation.',
    '\u0060\u0060\u0060python', 'R-887', '\u0060\u0060\u0060', '[^one]: Compare R-001.', '[link](proofs/R-886.md)'].join('\n');
  const small = indexCorpus(fixture(sample));
  assert.deepEqual(small.entries.map(e => e.id), ['R-001']);
  assert.equal(small.blocks.length, 1);
  assert.equal(small.references.get('R-001').length, 2);
  assert.equal(small.entries[0].firstSentence, 'Original wording.');
  assert.deepEqual(mentions('DEF-001–004 and Q-018 through Q-020'), ['DEF-001','DEF-002','DEF-003','DEF-004','Q-018','Q-019','Q-020']);
  record('markdown', 'ignore examples, link filenames and quotes, retain footnotes and expand written ranges', { canonical: small.entries.length, liveReferences: 2 });

  const reject = (name, fn, pattern) => {
    let message;
    try { fn(); } catch (e) { message = e.message; }
    assert.ok(message, name + ' unexpectedly passed');
    assert.match(message, pattern);
    record(name, pattern.source, { message });
  };
  reject('duplicate', () => indexCorpus(fixture(active + '\n' + active)), /proofs\/fixture\.md:2 R-001: duplicate target/);
  reject('unknown', () => indexCorpus(fixture('**R-001 · CERTAIN.** Text.')), /proofs\/fixture\.md:1 R-001: unknown classification CERTAIN/);
  reject('dangling', () => indexCorpus(fixture(active + '\nSee R-999.')), /proofs\/fixture\.md:2 R-999: unresolved ID/);
  const changed = docs.map(doc => doc.path === 'models/M-003.md' ? { ...doc, text: doc.text.replace('The inertia,', 'An altered inertia,') } : doc);
  reject('stale-exception', () => legacyEntries(changed), /models\/M-003\.md:\d+ M-003: stale source exception/);

  writeFileSync(join(evidence, 'catalog.json'), JSON.stringify(catalog.entries.map(({ id, classification, route, anchor, source, disposition }) =>
    ({ id, classification, route, anchor, path: source.path, line: source.line, disposition: disposition?.wording ?? null })), null, 2) + '\n');
}
