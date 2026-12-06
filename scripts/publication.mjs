import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse, parseFragment } from 'parse5';
import { renderProof, standing } from './proof.mjs';

const restricted = /\b(?:proved|proven|theorem|confirms|verified)\b/i;
const textAttributes = new Set(['alt','aria-label','aria-description','title','placeholder','data-preview']);
const blockTags = new Set(['html','head','body','header','nav','main','article','section','footer','figure','figcaption','p','h1','h2','h3','h4','h5','h6','ul','ol','li','table','thead','tbody','tr','td','th','dl','dt','dd','div','aside','summary','title','desc','label','button','option','pre']);
const attribute = (node, key) => node.attrs?.find(a => a.name === key)?.value;
const children = node => node.childNodes ?? [];
const normalized = text => text.replace(/\s+/g,' ').trim();

export function checkWording(text, surface, approvals = []) {
  if (!restricted.test(text)) return;
  if (approvals.some(entry => entry.text === text && entry.surface === surface && entry.reason?.trim() && entry.source?.trim() && entry.signedBy === 'mono')) return;
  throw new Error(surface+': site wording requires exact human approval: '+text);
}

function visible(node) {
  if (node.nodeName === '#text') return node.value;
  if (['style','script','template'].includes(node.tagName)) return '';
  return children(node).map(visible).join('');
}

// Compare the proof's visible text and all text-bearing attributes to an
// independent rendering of the pinned Markdown. A source marker alone grants
// no exemption to summaries, captions, popovers or inserted visitor copy.
function copySignature(root) {
  const attributes = [];
  function visit(node) {
    for (const {name,value} of node.attrs ?? []) if (textAttributes.has(name)) attributes.push([node.tagName,name,value]);
    children(node).forEach(visit);
  }
  visit(root);
  const words = [];
  function textNodes(node) {
    if (node.nodeName === '#text') {
      const value = normalized(node.value);
      if (value) words.push(value);
    } else children(node).forEach(textNodes);
  }
  textNodes(root);
  return JSON.stringify([words,attributes]);
}

export function auditPage(html, route, context, index, trustedProofs, approvals = []) {
  const root = parse(html);
  const links = new Set();
  let footer, proofCount=0;
  const figures = new Map(index.figures.map(f => [f.id,f]));
  function inspect(node, surface, buffer) {
    const tag = node.tagName;
    if (node.nodeName === '#text') { buffer.push(node.value); return; }
    if (['script','style','template'].includes(tag)) return;
    if (tag === 'footer' && (attribute(node,'class') ?? '').split(/\s+/).includes('provenance')) footer=node;
    if (tag === 'a') links.add(attribute(node,'href'));
    const proof = attribute(node,'data-lab-proof');
    if (proof !== undefined) {
      const expected = trustedProofs.get(route);
      if (!expected || proof !== expected.path || copySignature(node) !== expected.signature || ++proofCount !== 1) throw new Error(route+': source proof does not match pinned '+proof);
      return;
    }
    const id = attribute(node,'data-figure');
    if (tag === 'figure') {
      const figure = figures.get(id);
      if (!figure || figure.evidence !== attribute(node,'data-evidence') || !figure.routes.includes(route)) throw new Error(route+': figure '+(id ?? '(missing)')+' has missing evidence or undeclared placement');
      const marks = new Map();
      function findMarks(item) {
        const surface = attribute(item,'data-evidence-surface');
        const layer = attribute(item,'data-layer');
        if (surface || layer) {
          const expected = figure.layers.find(l => l.id === layer);
          if (!expected || !normalized(visible(item)).includes(expected.evidence)) throw new Error(route+': '+id+' '+layer+' omits its evidence label');
          marks.set(layer+':'+surface,true);
        }
        children(item).forEach(findMarks);
      }
      findMarks(node);
      for (const layer of figure.layers) for (const surface of ['caption','legend','table','alternative','reader']) {
        if (!marks.has(layer.id+':'+surface)) throw new Error(route+': '+id+' '+layer.id+' missing '+surface+' evidence');
      }
    }
    for (const a of node.attrs ?? []) {
      if (textAttributes.has(a.name) || tag === 'meta' && ['description','og:description'].includes(attribute(node,'name') ?? attribute(node,'property')) && a.name === 'content') {
        checkWording(a.value,route+' '+tag+'@'+a.name,approvals);
      }
    }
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
  return new Map([[context.routes.get(standing),{path:standing,signature:copySignature(parseFragment(page.code))}]]);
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
        pages.push(auditPage(readFileSync(path,'utf8'),route,context,index,trusted));
      }
    }
  }
  visit(dist);
  for (const route of trusted.keys()) if (!pages.some(p => p.route === route)) throw new Error('Missing proof page '+route);
  return pages;
}
