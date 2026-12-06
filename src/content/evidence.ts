import type { Entry } from './index.ts';

export const badges = {
  SOURCE: ['■','Source'], DEFINITION: ['','Definition'], ASSUMPTION: ['▲','Assumption'],
  DERIVED: ['■','Derived'], CONJECTURE: ['□','Open'], EXPERIMENT: ['●','Measured'],
  COUNTEREXAMPLE: ['✕','Counterexample'], FAILURE: ['✕','Failure'], SPECULATION: ['◇','Speculative'],
} as const;

export function isOpen(entry: Entry): boolean {
  return entry.disposition?.currentStatus === 'open' || ['partial','open'].includes(entry.disposition?.status ?? '')
    || entry.classification === 'CONJECTURE';
}

export function claimView(entry: Entry, entries: Map<string, Entry>) {
  const open = isOpen(entry);
  const badge = entry.classification ? badges[entry.classification] : null;
  const explicit = [...entry.statement.text.matchAll(/\bpartial (?:answer|result) (?:to|for) (Q-\d{3}(?:(?:\s*,\s*(?:and\s+)?|\s+and\s+)Q-\d{3})*)/gi)]
    .flatMap(match => match[1]!.match(/Q-\d{3}/g) ?? []);
  return {
    id:entry.id, badge:badge?.[1] ?? (open ? 'Open' : null), glyph:badge?.[0] ?? (open ? '□' : ''),
    open, result:entry.classification === 'DERIVED' && !open,
    partialAnswers:entry.classification !== 'DERIVED' ? [] : explicit.filter(id => { const question = entries.get(id); return question && isOpen(question); }),
    reviewPaths:[...new Set(entry.reviewReferences.map(ref => ref.path))], formal:entry.formalVerification,
  };
}
