import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import katex from 'katex';
import remarkMath from 'remark-math';
import { labLinks } from '../src/plugins/remark-lab-links.mjs';
import { prepareMarkdown, walk } from '../src/plugins/remark-tex-delims.mjs';
import { readCatalog, sourceDocuments } from './corpus.mjs';
import { readLab } from './lab.mjs';

export const standing = 'proofs/CP-005-standing.md';
const route = '/proofs/cp-005-standing/';
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\r','&#13;');
const html = value => ({ type:'html', value });

export async function proofContext(root = process.cwd(), manifest = readLab(root).manifest) {
  const lab = join(root,'content/lab');
  const docs = sourceDocuments(lab);
  const entries = new Map(readCatalog(lab).entries.map(entry => [entry.id,entry]));
  const files = new Set(execFileSync('git',['-C',lab,'ls-tree','-r','--name-only','-z',manifest.lab.commit], {encoding:'utf8'}).split('\0').filter(Boolean));
  const prepared = new Map();
  const headings = new Map();
  for (const doc of docs) {
    const parsed = await prepareMarkdown(doc.text,doc.path);
    prepared.set(doc.path,parsed);
    headings.set(doc.path,new Set(parsed.headings.values()));
  }
  return { lab, manifest, entries, files, headings, prepared, routes:new Map([[standing,route]]),
    commitBase:manifest.lab.source.replace('/tree/','/blob/') };
}

export async function renderProof(path, parsed, context) {
  const sections = new Map();
  const tags = new Set();
  const equations = new Map();
  const anchors = new Map();
  for (const entry of context.entries.values()) {
    if (entry.source.path !== path) continue;
    const line = entry.source.line;
    anchors.set(line,[...(anchors.get(line) ?? []),entry.anchor]);
  }
  const resolver = labLinks({ ...context, path, tagged:tags });
  let displays = 0;
  let inline = 0;
  let codeBlocks = 0;
  const compiled = new Map();
  const transform = () => tree => {
    let section = 'document';
    // Index first so forward references and duplicate numbers in different
    // sections resolve exactly as backward references do.
    walk(tree, node => {
      const line = node.position?.start.line ?? 1;
      if (node.type === 'heading') {
        section = parsed.headings.get(line);
        node.data = { hProperties:{ id:section } };
      }
      sections.set(node,section);
      if (!['inlineMath','math'].includes(node.type)) return;
      const raw = parsed.original(node);
      const opening = raw.startsWith('\\[') || raw.startsWith('\\(') ? raw.slice(0,2) : raw.match(/^\$+/)?.[0];
      if (!opening) resolver.fail(line,'missing TeX delimiter');
      const display = node.type === 'math' || opening === '\\[' || opening.length > 1 && opening[0] === '$';
      const ending = opening === '\\[' ? '\\]' : opening === '\\(' ? '\\)' : opening;
      if (raw.length < opening.length*2 || !raw.endsWith(ending)) resolver.fail(line,'missing closing math delimiter');
      const latex = raw.slice(opening.length,-ending.length);
      let rendered;
      try {
        rendered = katex.renderToString(latex, { displayMode:display, output:'htmlAndMathml', throwOnError:true, strict:'error', trust:false });
      } catch (e) { resolver.fail(line,e.message); }
      if (!display) { inline++; compiled.set(node,rendered); return; }
      displays++;
      const number = latex.match(/\\tag\{([0-9]+)\}/)?.[1];
      const id = number ? 'eq-'+section+'-'+number : '';
      if (id) {
        if (tags.has(id)) resolver.fail(line,'duplicate equation '+number+' in '+section);
        tags.add(id);
        equations.set(number,[...(equations.get(number) ?? []),{ section,id }]);
      }
      const source = 'latex-source-'+displays;
      compiled.set(node,'<span class="display-wrap"'+(id ? ' id="'+escape(id)+'"' : '')+'><span class="math-scroll" tabindex="0" role="region" aria-label="Equation, scrolls sideways">'+rendered+'</span><button hidden type="button" data-copy="'+source+'">Copy LaTeX</button><span role="status"></span><span hidden id="'+source+'">'+escape(latex)+'</span></span>');
    });

    function replace(parent, allowProse = true) {
      if (!parent.children) return;
      parent.children = parent.children.flatMap(node => {
        const line = node.position?.start.line ?? 1;
        let result;
        if (compiled.has(node)) result = [html(compiled.get(node))];
        else if (node.type === 'html') result = [{type:'text',value:node.value}];
        else if (node.type === 'text' && allowProse) result = resolver.prose(node.value,sections.get(node),equations,line);
        else if (node.type === 'code') {
          const source = 'code-source-'+(++codeBlocks);
          const fenced = parsed.original(node).match(/^(?: {0,3})(`{3,}|~{3,})[^\r\n]*\r?\n([\s\S]*?)^ {0,3}(?:`{3,}|~{3,})[ \t]*$/m);
          const content = fenced?.[2] ?? node.value;
          result = [html('<div class="code-block"><pre><code id="'+source+'">'+escape(content)+'</code></pre><button hidden type="button" data-copy="'+source+'">Copy code</button><span role="status"></span></div>')];
        } else {
          if (['link','definition','image'].includes(node.type)) node.url = resolver.authored(node.url,line);
          if (node.type === 'link' && node.children.length === 1) {
            const entry = context.entries.get(node.children[0].value);
            if (entry) node.data = {hProperties:{dataPreview:[entry.id,entry.classification ?? 'Question',entry.firstSentence].join(' · ')}};
          }
          replace(node,allowProse && !['link','linkReference','heading','image','definition'].includes(node.type));
          if (node.type === 'paragraph') {
            const links = node.children;
            let start = links.length;
            while (start > 0 && (links[start-1].type === 'link' || (links[start-1].type === 'text' && /^\s*·\s*$/.test(links[start-1].value)))) start--;
            if (links.slice(start).filter(child => child.type === 'link').length >= 2) {
              const row = links.splice(start);
              links.push({ type:'emphasis', data:{hName:'span',hProperties:{className:['link-row']}}, children:row });
            }
          }
          result = node.type === 'table' ? [html('<div class="table-scroll" tabindex="0" role="region" aria-label="Data table, scrolls sideways">'),node,html('</div>')] : [node];
        }
        if (parent.type === 'root' && node.type !== 'definition') {
          const canonical = (anchors.get(line) ?? []).filter(id => id !== parsed.headings.get(line));
          result.unshift(...canonical.map(id => html('<span id="'+escape(id)+'" class="claim-anchor"></span>')));
          anchors.delete(line);
        }
        return result;
      });
    }
    replace(tree);
    if (anchors.size) resolver.fail([...anchors.keys()][0], 'canonical definition has no rendered block');
  };
  const processor = await createMarkdownProcessor({ syntaxHighlight:false,smartypants:false,remarkPlugins:[remarkMath,transform] });
  const result = await processor.render(parsed.normalized, {fileURL: pathToFileURL(join(context.lab,path))});
  return { code:result.code, headings:result.metadata.headings, displays, inline, codeBlocks };
}
