import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse, parseFragment } from 'parse5';
import { renderProof, standing } from './proof.mjs';

const restricted = /\b(?:prov(?:e|es|ed|en|ing)|theorems?|confirm(?:s|ed|ing)?|verif(?:y|ies|ied|ying))\b/i;
const wordBreak = new Set(['br','hr','img','input','wbr']);
const exceptions = []; // Each future entry needs mono's exact text and sign-off in its reviewed change.
const textAttributes = new Set(['alt','aria-label','aria-description','title','placeholder','data-preview','label','aria-roledescription','aria-valuetext','aria-placeholder']);
const blockTags = new Set(['html','head','body','header','nav','main','article','section','footer','figure','figcaption','p','h1','h2','h3','h4','h5','h6','ul','ol','li','table','thead','tbody','tr','td','th','dl','dt','dd','div','aside','summary','title','desc','label','button','option','pre']);
const attribute = (node, key) => node.attrs?.find(a => a.name === key)?.value;
const children = node => node.content?.childNodes ?? node.childNodes ?? [];
const normalized = text => text.replace(/\s+/g,' ').trim();

export function checkWording(text, surface, approvals = []) {
  if (!restricted.test(text.replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g,''))) return;
  if (approvals.some(entry => entry.text === text && entry.surface === surface && entry.reason?.trim() && entry.source?.trim() && entry.signedBy === 'mono')) return;
  throw new Error(surface+': site wording requires exact human approval: '+text);
}

function visible(node) {
  if (node.nodeName === '#text') return node.value;
  if (['style','script','template'].includes(node.tagName)) return '';
  return children(node).map(visible).join('');
}

// Compare emitted content with a fresh rendering from the pinned source. Astro can
// collapse inter-element whitespace. Preserve it inside preformatted source.
function proofTree(node, literal = false) {
  if (node.nodeName === '#text') return literal ? node.value : normalized(node.value);
  const tag = node.tagName ?? node.nodeName;
  const exact = literal || ['pre','code','annotation','math'].includes(tag) || (attribute(node,'id') ?? '').startsWith('latex-source-');
  return [tag,node.namespaceURI ?? '',(node.attrs ?? []).map(a=>[a.namespace ?? '',a.name,a.value]).sort(),
    children(node).map(c=>proofTree(c,exact)).filter(v=>v !== '')];
}
const proofContents = node => JSON.stringify(children(node).map(child=>proofTree(child)).filter(v=>v !== ''));
function jsonText(value, inspect) {
  if (typeof value === 'string') inspect(value);
  else if (value && typeof value === 'object') Object.values(value).forEach(v=>jsonText(v,inspect));
}

export function auditPage(html, route, context, index, trustedProofs, approvals = []) {
  const root = parse(html,{scriptingEnabled:false});
  const links = new Set();
  let footer, proofCount=0;
  const figures = new Map(index.figures.map(f => [f.id,f]));
  function ancestors(node) {
    const chain=[];
    for (let n=node; n; n=n.parentNode) chain.push(n);
    return chain;
  }
  function obscured(node) {
    return ancestors(node).some(n=>['template','noscript','#document-fragment'].includes(n.tagName ?? n.nodeName) || attribute(n,'hidden')!==undefined || attribute(n,'inert')!==undefined ||
      attribute(n,'aria-hidden')==='true' || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(attribute(n,'style') ?? ''));
  }
  function inspect(node, surface, buffer) {
    const tag = node.tagName;
    if (node.nodeName === '#text') { buffer.push(node.value); return; }
    if (tag === 'script' && attribute(node,'type') === 'application/ld+json') {
      jsonText(JSON.parse(children(node).map(c => c.value ?? '').join('')),text=>checkWording(text,route+' JSON-LD',approvals));
    }
    if (['script','style'].includes(tag)) return;
    if (tag === 'footer' && (attribute(node,'class') ?? '').split(/\s+/).includes('provenance')) {
      if (footer || obscured(node)) throw new Error(route+': hidden or duplicate provenance footer');
      footer=node;
    }
    if (tag === 'a') links.add(attribute(node,'href'));
    const proof = attribute(node,'data-lab-proof');
    if (proof !== undefined) {
      const expected = trustedProofs.get(route);
      if (!expected || obscured(node) || tag !== 'article' || node.attrs.some(a=>a.name !== 'data-lab-proof') ||
          proof !== expected.path || proofContents(node) !== expected.signature || ++proofCount !== 1) throw new Error(route+': source proof does not match pinned '+proof);
      function sourceLinks(item) {
        if (item.tagName === 'a') links.add(attribute(item,'href'));
        if (item.tagName === 'button' || attribute(item,'role') === 'status') checkWording(visible(item),route+' proof control',approvals);
        for (const a of item.attrs ?? []) {
          if (a.name.startsWith('aria-')) checkWording(a.value,route+' proof '+a.name,approvals);
          if (a.name === 'data-preview') {
            // The final field of a record preview quotes the original statement.
            const values=a.value.split(' · '), entry=context.entries.get(values[0]);
            const authored=entry && values.slice(2).join(' · ') === entry.firstSentence ? values.slice(0,2).join(' · ') : a.value;
            checkWording(authored,route+' proof preview',approvals);
          }
        }
        if (item.tagName === 'figure' || attribute(item,'data-figure') !== undefined) throw new Error(route+': figures need a separate evidence frame outside the original proof');
        children(item).forEach(sourceLinks);
      }
      sourceLinks(node);
      return;
    }
    const quotation=attribute(node,'data-lab-quote');
    if (quotation !== undefined) {
      const match=/^(.+)#L(\d+)(?:-L(\d+))?$/.exec(quotation);
      const original=match && context.sourceText.get(match[1]);
      const first=match && Number(match[2]), last=match && Number(match[3] ?? match[2]);
      if (!original || !['q','blockquote'].includes(tag) || first<1 || last<first || last>original.split(/\r?\n/).length ||
          children(node).some(n=>n.nodeName !== '#text') || original.split(/\r?\n/).slice(first-1,last).join('\n') !== visible(node) ||
          attribute(node,'cite') !== context.commitBase+'/'+match[1].split('/').map(encodeURIComponent).join('/')+'?plain=1#L'+first ||
          node.attrs.some(a=>!['cite','data-lab-quote'].includes(a.name))) throw new Error(route+': quotation differs from '+quotation);
      return;
    }
    const id = attribute(node,'data-figure');
    if (id !== undefined && tag !== 'figure') throw new Error(route+': '+id+' must use a figure element');
    if (tag === 'figure') {
      const figure = figures.get(id);
      if (!figure || figure.evidence !== attribute(node,'data-evidence') || !figure.routes.includes(route)) throw new Error(route+': figure '+(id ?? '(missing)')+' has missing evidence or undeclared placement');
      const marks = new Map();
      let frameLabel=false;
      const altIds=(attribute(node,'aria-describedby') ?? '').split(/\s+/);
      function leafLabel(item,label) {
        return children(item).every(child=>child.nodeName==='#text') && normalized(visible(item))===label && !obscured(item);
      }
      function findMarks(item) {
        const chain=[];
        for(let n=item;n && n!==node;n=n.parentNode) chain.push(n);
        const inside=name=>chain.some(n=>n.tagName===name);
        if(attribute(item,'data-frame-evidence')!==undefined && inside('figcaption') && leafLabel(item,figure.evidence)) frameLabel=true;
        const surface = attribute(item,'data-evidence-surface');
        const layer = attribute(item,'data-layer');
        if (surface || layer) {
          const expected = figure.layers.find(l => l.id === layer);
          if (!expected || !leafLabel(item,expected.evidence)) throw new Error(route+': '+id+' '+layer+' omits its evidence label');
          const named=parent=>normalized(visible(parent)).includes(expected.name);
          const owner=chain.slice(1).find(p=>['span','li','p','th','td','dd'].includes(p.tagName));
          const itemName=owner && named(owner) && figure.layers.every(l=>l.id===layer || !normalized(visible(owner)).includes(l.name));
          const table=chain.find(n=>n.tagName==='table');
          const location = {
            caption:inside('figcaption'), table:table && !['presentation','none'].includes(attribute(table,'role')) && chain.some(n=>n.tagName==='th' && attribute(n,'scope')==='row' && named(n)),
            legend:chain.some(n=>['ul','ol','dl'].includes(n.tagName) && attribute(n,'aria-label')==='Figure legend'),
            alternative:chain.some(n=>altIds.includes(attribute(n,'id'))) || inside('svg') && (inside('title') || inside('desc')),
            reader:chain.some(n=>attribute(n,'role')==='group' && attribute(n,'aria-label')==='Evidence by layer'),
          };
          if (!location[surface] || !itemName) throw new Error(route+': '+id+' '+layer+' misplaced or hidden '+surface+' evidence');
          marks.set(layer+':'+surface,true);
        }
        children(item).forEach(findMarks);
      }
      findMarks(node);
      if (!frameLabel) throw new Error(route+': '+id+' missing visible frame evidence in caption');
      for (const layer of figure.layers) for (const surface of ['caption','legend','table','alternative','reader']) {
        if (!marks.has(layer.id+':'+surface)) throw new Error(route+': '+id+' '+layer.id+' missing '+surface+' evidence');
      }
    }
    for (const a of node.attrs ?? []) {
      if (textAttributes.has(a.name) || tag === 'meta' && a.name === 'content' || tag === 'input' && a.name === 'value' && ['button','submit','reset'].includes(attribute(node,'type'))) {
        checkWording(a.value,route+' '+tag+'@'+a.name,approvals);
      }
    }
    if (wordBreak.has(tag)) buffer.push(' ');
    if (blockTags.has(tag)) {
      const content = [];
      for (const child of children(node)) inspect(child,tag,content);
      checkWording(normalized(content.join('')),route+' '+tag,approvals);
      buffer.push(' ');
    } else for (const child of children(node)) inspect(child,surface,buffer);
  }
  inspect(root,'document',[]);
  if (trustedProofs.has(route) && proofCount !== 1) throw new Error(route+': missing attributed proof');
  const {lab, licenses,attribution} = context.manifest;
  if (!footer || !visible(footer).includes(attribution) || !visible(footer).includes(lab.commit) || !visible(footer).includes(lab.committedAt.slice(0,10))) throw new Error(route+': missing pinned attribution, date or revision');
  const footerLinks = new Set();
  function collect(node) {
    if (node.tagName === 'a') footerLinks.add(attribute(node,'href'));
    children(node).forEach(collect);
  }
  collect(footer);
  for (const url of [lab.source,licenses.writing.source,licenses.code.source,licenses.data.source,licenses.scope,licenses.notices]) {
    if (!footerLinks.has(url)) throw new Error(route+': missing footer source '+url);
  }
  return {route,links:links.size,attributedProofs:proofCount};
}

export async function proofSignatures(context) {
  const page = await renderProof(standing,context.prepared.get(standing),context);
  return new Map([[context.routes.get(standing),{path:standing,signature:proofContents(parseFragment(page.code))}]]);
}

export async function auditOutput(dist, context, index) {
  const trusted = await proofSignatures(context);
  const pages = [];
  function visit(dir) {
    for (const item of readdirSync(dir,{withFileTypes:true})) {
      const path = join(dir,item.name);
      if (item.isDirectory()) visit(path);
      else if (item.name.endsWith('.html')) {
        const route = '/'+relative(dist,path).replace(/index\.html$/,'');
        pages.push(auditPage(readFileSync(path,'utf8'),route,context,index,trusted,exceptions));
      }
    }
  }
  visit(dist);
  for (const route of trusted.keys()) if (!pages.some(p => p.route === route)) throw new Error('Missing proof page '+route);
  return pages;
}
