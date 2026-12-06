import { posix } from 'node:path';

const idPattern = /\b(?:R|Q|DEF|SRC|FAIL|CE|EXP|REV|CP|M|SPEC)-\d{3}\b/g;
const text = value => ({ type: 'text', value });
export const link = (url, title, preview) => ({ type:'link', url, children:[text(title)],
  ...(preview ? { data:{ hProperties:{ dataPreview:preview } } } : {}) });

export function labLinks(context) {
  const { path, routes, files, headings, entries, commitBase, tagged } = context;
  const fail = (line, message) => { throw new Error(path + ':' + line + ': ' + message); };
  const pinned = name => commitBase + '/' + name.split('/').map(encodeURIComponent).join('/');
  const preview = entry => [entry.id,entry.classification ?? entry.disposition?.status ?? 'Question',entry.firstSentence].filter(Boolean).join(' · ');
  function decode(value, line) {
    try { return decodeURIComponent(value); }
    catch { fail(line,'invalid URL encoding '+value); }
  }
  function authored(url, line) {
    if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) return url;
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|\/)|[\\\u0000-\u001f]/i.test(url)) fail(line,'unsupported link ' + url);
    const split = url.indexOf('#');
    const address = split < 0 ? url : url.slice(0,split);
    const raw = address.replace(/\?plain=1$/,'');
    const fragment = split < 0 ? '' : decode(url.slice(split+1),line);
    const target = raw ? posix.normalize(posix.join(posix.dirname(path),decode(raw,line))) : path;
    if (!files.has(target)) fail(line,'missing lab target ' + url);
    if (raw !== address && !/^L\d+(?:-L\d+)?$/.test(fragment)) fail(line,'plain view needs a source line '+url);
    if (/^L\d+(?:-L\d+)?$/.test(fragment) && target.endsWith('.md')) {
      const count=context.prepared.get(target)?.lineCount;
      const numbers=fragment.match(/\d+/g).map(Number);
      if (!count || numbers.some(n=>n<1 || n>count) || numbers.at(-1)<numbers[0]) fail(line,'missing lab source line '+url);
      return pinned(target)+'?plain=1#'+fragment;
    }
    if (fragment && target.endsWith('.md') && !/^L\d+(?:-L\d+)?$/.test(fragment)) {
      const localEquation = target === path && tagged.has(fragment);
      if (!headings.get(target)?.has(fragment) && !localEquation) fail(line,'missing lab anchor ' + url);
    }
    const suffix = fragment ? '#' + encodeURIComponent(fragment) : '';
    if (target === path) return raw ? (routes.get(path) ?? pinned(path)) + suffix : suffix || '#';
    return (routes.get(target) ?? pinned(target)) + suffix;
  }
  function checkCitation(entry, url, line) {
    const source = entry.source.path;
    const heading = context.prepared.get(source)?.headings.get(entry.source.line);
    const targets = new Set();
    for (const base of [pinned(source),routes.get(source),...(source === path ? [''] : [])]) {
      if (base === undefined) continue;
      for (const anchor of [entry.anchor,heading]) if (anchor) targets.add(base+'#'+anchor);
    }
    targets.add(pinned(source)+'?plain=1#L'+entry.source.line);
    if (!targets.has(url)) fail(line,entry.id+' points outside its canonical source '+source+':'+entry.source.line);
  }
  function idLink(id, line) {
    const entry = entries.get(id);
    if (!entry) fail(line,'unknown research ID ' + id);
    const route = routes.get(entry.source.path);
    const heading = context.prepared.get(entry.source.path)?.headings.get(entry.source.line);
    const url = route ? route+'#'+entry.anchor : pinned(entry.source.path)+(heading ? '#'+heading : '?plain=1#L'+entry.source.line);
    return link(url,id,preview(entry));
  }
  function prose(value, section, equations, line) {
    const matches = [...value.matchAll(idPattern)].map(m => ({ index:m.index, length:m[0].length, node:idLink(m[0],line) }));
    for (const m of value.matchAll(/\((\d+)\)/g)) {
      const before = value.slice(0,m.index);
      const after = value.slice(m.index+m[0].length);
      if (!/\b(?:equations?|eq\.|equality in|required in|substitut(?:e|ing) into)\s*$/i.test(before) &&
          !/^\s+(?:gives|implies|yields|bounds|take)\b/i.test(after)) continue;
      const candidates = equations.get(m[1]) ?? [];
      const local = candidates.find(e => e.section === section);
      if (!local && candidates.length !== 1) fail(line,(candidates.length ? 'ambiguous' : 'missing') + ' equation ' + m[0]);
      const chosen = local ?? candidates[0];
      matches.push({ index:m.index,length:m[0].length,node:link('#'+chosen.id,m[0],'Equation '+m[0]) });
    }
    let last = 0;
    const nodes = [];
    for (const match of matches.sort((a,b) => a.index-b.index)) {
      if (last < match.index) nodes.push(text(value.slice(last,match.index)));
      nodes.push(match.node);
      last = match.index+match.length;
    }
    if (last < value.length) nodes.push(text(value.slice(last)));
    return nodes;
  }
  return { authored, prose, fail, preview, checkCitation };
}
