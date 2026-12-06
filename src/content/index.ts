export const classifications = ['SOURCE', 'DEFINITION', 'ASSUMPTION', 'DERIVED', 'CONJECTURE', 'EXPERIMENT', 'COUNTEREXAMPLE', 'FAILURE', 'SPECULATION'] as const;
export type Classification = typeof classifications[number];
export type Source = { path: string; line: number; text: string };
export type Document = { path: string; text: string };
export type Exception = { id: string; title: string; classification: Classification; source: Source; reason: string };
type Disposition = { status: 'open' | 'partial' | 'resolved'; wording: string; source: Source; currentStatus?: 'open'; currentSource?: Source };
export type Entry = {
  id: string; title: string; firstSentence: string; classification: Classification | null;
  source: Source; statement: Source; labelSource: Source | null; anchor: string; route: string; references: string[];
  disposition: Disposition | null; reviewReferences: Source[]; formalVerification: 'none recorded';
};
const ledger = 'relational_geometry_research_ledger.md';
const idPattern = /\b(R|Q|DEF|SRC|FAIL|CE|EXP|REV|CP|M|SPEC)-(\d{3})\b/g;

function visibleInline(text: string): string {
  // Keep link text; filenames and fragments often contain incidental IDs.
  return text.replace(/(`+)([^\n]*?)\1/g, ' ').replace(/\]\((?:[^()\n]|\([^()\n]*\))*\)/g, ']');
}

export function mentions(text: string): string[] {
  const prose = visibleInline(text);
  const out = new Set<string>();
  for (const m of prose.matchAll(idPattern)) {
    out.add(m[0]);
    const tail = prose.slice(m.index! + m[0].length);
    const range = tail.match(/^\s*–\s*(?:([A-Z]+)-)?(\d{3})\b/) ?? tail.match(/^\s+(?:to|through)\s+([A-Z]+)-(\d{3})\b/);
    if (range && (!range[1] || range[1] === m[1])) {
      for (let n = Number(m[2]) + 1; n <= Number(range[2]); n++) out.add(m[1] + '-' + String(n).padStart(3, '0'));
    }
  }
  return [...out];
}

function linesOf(doc: Document): Source[] {
  let fence = '';
  return doc.text.split(/\r?\n/).map((text, i) => {
    const marker = text.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    let hidden = Boolean(fence);
    if (marker && !fence) { fence = marker[1]!; hidden = true; }
    else if (marker && marker[1]![0] === fence[0] && marker[1]!.length >= fence.length && !marker[2]!.trim()) fence = '';
    if (/^(?: {4}|\t| {0,3}>)/.test(text)) hidden = true;
    return { path: doc.path, line: i + 1, text: hidden ? '' : text };
  });
}

function requireLabel(word: string, source: Source, id: string): Classification {
  const label = classifications.find(c => c === word);
  if (!label) throw new Error(source.path + ':' + source.line + ' ' + id + ': unknown classification ' + word);
  return label;
}

function routeFor(source: Source, id: string): string {
  if (id.startsWith('EXP-')) return '/experiments/' + id.toLowerCase() + '/';
  if (/^(proofs|models|reviews)\//.test(source.path)) return '/' + source.path.slice(0, -3).toLowerCase() + '/';
  if (id.startsWith('CP-')) return '/checkpoints/';
  if (id.startsWith('Q-')) return '/open/';
  if (id.startsWith('SRC-')) return '/sources/';
  return '/results/';
}

function firstSentence(text: string): string {
  const stop = /[.?!](?=\s|$)/g;
  // Keep mathematical decimals, URLs, inline formulae and abbreviations
  // inside a preview. The full original source line accompanies it.
  const masked = text.replace(/\$[^$]+\$|\]\([^\s]*\)|\b(?:e\.g\.|i\.e\.|pp?\.|[A-Z]\.(?=\s))/g, s => ' '.repeat(s.length));
  const end = stop.exec(masked);
  return (end ? text.slice(0, end.index + 1) : text).trim();
}

export function indexCorpus(documents: Document[], exceptions: Exception[] = []) {
  const entries = new Map<string, Entry>();
  const references = new Map<string, Source[]>();
  const dispositions = new Map<string, Disposition>();
  const explicitlyOpen = new Map<string, Source>();
  const ledgerResults = new Map<string, { statement: Source; body: string; question: string }>();
  const blocks: { source: Source; classification: Classification }[] = [];
  const applied = new Set<string>();

  function define(id: string, source: Source, label: Classification | null, title: string, statement = source, body = statement.text, labelSource = statement) {
    const previous = entries.get(id);
    if (previous) throw new Error(source.path + ':' + source.line + ' ' + id + ': duplicate target; first at ' + previous.source.path + ':' + previous.source.line);
    const refs = mentions([source.text,statement.text,labelSource.text.startsWith('Status:') ? labelSource.text : ''].join(' ')).filter(x => x !== id);
    entries.set(id, { id, title, classification: label, source, statement, labelSource: label ? labelSource : null, firstSentence: firstSentence(body),
      anchor: id.toLowerCase(), route: routeFor(source, id), references: refs, disposition: null,
      reviewReferences: [], formalVerification: 'none recorded' });
  }

  const ordered = [...documents].sort((a,b) => Number(b.path === ledger) - Number(a.path === ledger) || a.path.localeCompare(b.path,'en'));
  for (const doc of ordered) {
    const lines = linesOf(doc);
    let section = '';
    let inherited = new Map<string, { label: Classification; statement: Source }>();
    for (const [i, s] of lines.entries()) {
      const t = s.text;
      if (!t.trim()) continue;
      if (doc.path === 'HANDOFF.md' && t.startsWith('**Still open.**')) {
        for (const m of t.matchAll(/\b((?:Q|FAIL)-\d{3}) (?:asks|needs)\b/g)) explicitlyOpen.set(m[1]!, s);
      }
      for (const id of mentions(t)) {
        const locations = references.get(id) ?? [];
        locations.push(s);
        references.set(id, locations);
      }
      const next = () => lines.slice(i + 1).find(line => line.text.trim()) ?? s;
      const heading = t.match(/^(#{1,6})\s+(.+)$/);
      if (heading) {
        section = heading[2]!;
        if (heading[1] === '#') inherited = new Map();
        const h = section.match(/^([A-Z]+-\d{3})(.*?)\s+[·—]\s+(.+)$/);
        if (h && (doc.path.startsWith('proofs/') || doc.path.startsWith('models/') || doc.path.startsWith('reviews/'))) {
          const id = h[1]!, kind = id.split('-')[0]!;
          const intro = next();
          if (h[2]!.trim()) {
            // A joint title can label individually headed results further down.
            const joint = mentions(h[1] + h[2]);
            const label = intro.text.match(/^\*\*([A-Z]+)\b/);
            if (joint.length > 1 && label) for (const item of joint) inherited.set(item, { label: requireLabel(label[1]!, intro, item), statement: intro });
          } else if (['R', 'CE', 'EXP', 'DEF', 'REV'].includes(kind)) {
            const sectionLines = lines.slice(i + 1);
            const end = sectionLines.findIndex(l => /^#/.test(l.text));
            const local = end < 0 ? sectionLines : sectionLines.slice(0, end);
            const typed = local.find(l => /^\*\*(DERIVED|COUNTEREXAMPLE|EXPERIMENT|SOURCE|CONJECTURE|SPECULATION)\b/.test(l.text));
            let label: Classification | null = null;
            if (kind === 'DEF') label = 'DEFINITION';
            else if (kind === 'EXP') label = 'EXPERIMENT';
            else if (kind !== 'REV') {
              const word = typed?.text.match(/^\*\*([A-Z]+)\b/)?.[1] ?? inherited.get(id)?.label;
              if (!word) throw new Error(s.path + ':' + s.line + ' ' + id + ': missing substantive classification');
              label = requireLabel(word, typed ?? s, id);
            }
            const explicit = intro.text.match(/^\*\*([A-Z]+)\./);
            if ((kind === 'EXP' || kind === 'DEF') && explicit && requireLabel(explicit[1]!, intro, id) !== label) {
              throw new Error(intro.path + ':' + intro.line + ' ' + id + ': conflicting classification ' + explicit[1]);
            }
            const joint = inherited.get(id);
            const result = joint ? ledgerResults.get(id) : null;
            const stmt = result?.statement ?? (kind === 'REV' || kind === 'DEF' ? intro : typed ?? intro);
            const body = result?.body ?? stmt.text.replace(/^\*\*[^*]+\*\*\s*/, '');
            define(id, s, label, h[3]!, stmt, body, joint?.statement ?? (kind === 'DEF' ? s : stmt));
            if (result) entries.get(id)!.references = [...new Set([result.question, ...mentions(firstSentence(result.body)).filter(x => x !== id)])];
          }
        }
        if (doc.path === ledger && /^((?:SRC|EXP|R)-\d{3})\s+—\s+/.test(section)) {
          const id = mentions(section)[0]!;
          const rest = lines.slice(i + 1);
          const end = rest.findIndex(l => /^#/.test(l.text));
          const body = end < 0 ? rest : rest.slice(0, end);
          const status = body.find(l => l.text.startsWith('Status:'));
          const word = status?.text.match(/^Status:\s*([A-Z]+)/)?.[1] ?? '';
          const stmt = body.find(l => l.text.trim() && !l.text.startsWith('Status:')) ?? s;
          // A leading author or organization followed by a period is part of
          // the citation. Preserve the whole bibliographical line as preview.
          define(id, s, requireLabel(word, status ?? s, id), section.split(' — ')[1]!, stmt, stmt.text, status ?? s);
          if (id.startsWith('SRC-')) entries.get(id)!.firstSentence = stmt.text;
        }
      }

      const legacy = exceptions.filter(e => e.source.path === s.path && e.source.line === s.line);
      for (const e of legacy) {
        if (s.text !== e.source.text) throw new Error(s.path + ':' + s.line + ' ' + e.id + ': stale source exception');
        define(e.id, s, e.classification, e.title, s, t.replace(/^\*\*[^*]+\*\*\s*/, ''));
        if (!blocks.some(b => b.source === s && b.classification === e.classification)) blocks.push({source:s,classification:e.classification});
        applied.add(e.id);
      }

      for (const match of t.matchAll(/\*\*([^*]+?)\*\*/g)) {
        const marker = match[1]!;
        if (!visibleInline(t).includes(match[0])) continue;
        const tail = t.slice(match.index! + match[0].length).trim();
        const direct = marker.match(/^((?:R|DEF|SRC|CE|FAIL|EXP|M|SPEC)-\d{3})\s*·\s*([A-Za-z]+)\b/);
        if (direct && !legacy.some(e => e.id === direct[1])) {
          const label = requireLabel(direct[2]!, s, direct[1]!);
          define(direct[1]!, s, label, firstSentence(tail), s, tail);
          if (!blocks.some(b => b.source === s && b.classification === label)) blocks.push({ source: s, classification: label });
        }
        const prefix = marker.match(/^([A-Z]+)(?=[\s.;·]|$)/);
        if (prefix && classifications.some(c => c === prefix[1])) {
          const label = requireLabel(prefix[1]!, s, section);
          if (!blocks.some(b => b.source === s && b.classification === label)) blocks.push({ source: s, classification: label });
          for (const pair of marker.matchAll(/\b([A-Z]+)\s+((?:R|DEF|SRC|CE|FAIL|EXP|M|SPEC)-\d{3})\b/g)) {
            define(pair[2]!, s, requireLabel(pair[1]!, s, pair[2]!), firstSentence(tail), s, tail);
          }
        } else if (!direct && /^([A-Z]{3,})\s*(?:[.·]|\s+[A-Z]+-\d{3})/.test(marker)) {
          const word = marker.match(/^[A-Z]+/)![0];
          requireLabel(word, s, mentions(marker)[0] ?? section);
        }
      }

      if (doc.path === ledger) {
        const plain = t.match(/^((DEF|Q|FAIL|SPEC)-\d{3})(?:\s*\(([^)]+)\))?\s*(?::|—)\s*(.*)$/);
        if (plain) {
          const [, id, kind, title, body] = plain;
          const label = kind === 'DEF' ? 'DEFINITION' : kind === 'FAIL' ? 'FAILURE' : kind === 'SPEC' ? 'SPECULATION' : title?.includes('CONJECTURE') ? 'CONJECTURE' : null;
          const explicit = body!.match(/^\*\*([A-Z]+)\./);
          if (explicit && requireLabel(explicit[1]!, s, id!) !== label) throw new Error(s.path + ':' + s.line + ' ' + id + ': conflicting classification ' + explicit[1]);
          define(id!, s, label, title ?? firstSentence(body!), s, body);
          if (kind === 'Q' && (label === 'CONJECTURE' || body!.startsWith('RESOLVED'))) {
            dispositions.set(id!, { status: label ? 'open' : 'resolved', wording: t, source: s });
          }
        }
        const row = t.match(/^\|\s*(Q-\d{3}(?:\s+and Q-\d{3})?)\s*·\s*([^|]+)\|/i)
          ?? t.match(/^- \*\*(Q-\d{3})\s*·\s*(resolved)\.\*\*/i);
        if (row) {
          const wording = row[2]!.trim();
          const normalized = wording.toLowerCase();
          if (!/^(?:resolved\b.*|open|partial)$/.test(normalized)) throw new Error(s.path + ':' + s.line + ' ' + row[1] + ': unknown disposition ' + wording);
          for (const id of mentions(row[1]!)) {
            const body = t.replace(row[0], '').replace(/\s*\|$/, '').trim();
            const firstResult = body.match(/^(R-\d{3})\b/);
            if (firstResult && row[1] === id) ledgerResults.set(firstResult[1]!, { statement:s, body, question:id });
            if (!entries.has(id)) define(id, s, null, firstSentence(body), s, body);
            dispositions.set(id, { status: normalized.startsWith('resolved') ? 'resolved' : normalized === 'open' ? 'open' : 'partial', wording, source: s });
          }
        }
        for (const item of t.matchAll(/\b(FAIL-\d{3}) remains open\b[^.]*\./g)) {
          dispositions.set(item[1]!, { status: 'open', wording: item[0], source: s });
        }
      }
      if (doc.path === 'CHANGELOG.md') {
        const cp = t.match(/^- \*\*(CP-\d{3})\*\* · (.+)/);
        if (cp) define(cp[1]!, s, null, firstSentence(cp[2]!), s, cp[2]);
      }
      if (doc.path.startsWith('models/')) {
        const citation = t.match(/^(?:\*\*Sources\.\*\*\s*)?(SRC-\d{3}) is (.+)$/);
        if (citation) define(citation[1]!, s, 'SOURCE', firstSentence(citation[2]!), s, citation[2]);
      }
    }
  }
  for (const e of exceptions) if (!applied.has(e.id)) throw new Error(e.source.path + ':' + e.source.line + ' ' + e.id + ': stale source exception');
  for (const [id, locations] of references) {
    const entry = entries.get(id);
    if (!entry) throw new Error(locations[0]!.path + ':' + locations[0]!.line + ' ' + id + ': unresolved ID');
    entry.reviewReferences = locations.filter(s => s.path.startsWith('reviews/') &&
      ![entry.source,entry.statement,entry.labelSource].some(def => def?.path === s.path && def.line === s.line));
  }
  for (const entry of entries.values()) {
    entry.disposition = dispositions.get(entry.id) ?? null;
    const currentSource = explicitlyOpen.get(entry.id);
    if (currentSource) {
      if (entry.disposition?.status === 'resolved') throw new Error(currentSource.path + ':' + currentSource.line + ' ' + entry.id + ': conflicting disposition with ' + entry.disposition.source.path + ':' + entry.disposition.source.line);
      const recorded = entry.disposition ?? { wording:currentSource.text, source:currentSource, status:'open' };
      entry.disposition = { ...recorded, currentStatus:'open', currentSource };
    }
  }
  return { entries: [...entries.values()].sort((a, b) => a.id.localeCompare(b.id, 'en')), blocks, references };
}
