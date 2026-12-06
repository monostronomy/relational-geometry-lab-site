import { createHash } from 'node:crypto';
import { readLab } from './lab.mjs';
import definitions from '../src/content/figures.json' with { type:'json' };
import { claimView, isOpen } from '../src/content/evidence.ts';

export const evidenceLabels = ['Derived','Measured','Illustration','Schematic'];
const originRules = {
  model:['Schematic','ASSUMPTION'], formula:['Derived','DERIVED'], data:['Measured','EXPERIMENT'],
  browser:['Illustration','DERIVED'], extrapolation:['Illustration','EXPERIMENT'], source:['Source','SOURCE'],
};

function valuesAt(record, path) {
  let values = [record];
  for (const field of path.split('.')) {
    const next = [];
    for (const item of values) {
      if (!item || typeof item !== 'object') return [];
      if (field === '*') {
        const members = Object.values(item);
        if (!members.length) return [];
        next.push(...members);
      } else if (Object.hasOwn(item,field)) next.push(item[field]);
      else return [];
    }
    values = next;
  }
  return values;
}

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function fields(value, allowed, where) {
  if (!record(value) || Object.keys(value).some(key => !allowed.includes(key))) throw new Error('src/content/figures.json '+where+': invalid fields');
}
export function evidenceIndex(context, spec = definitions, assets = readLab(context.root).assets) {
  const { entries, manifest } = context;
  fields(spec,['sources','figures'],'manifest');
  if (!record(spec.sources) || !Array.isArray(spec.figures) || !spec.figures.length) throw new Error('src/content/figures.json: expected sources and figures');
  const usedSources = new Set();
  const claims = [...entries.values()].map(entry => claimView(entry,entries));
  const datasets = new Map();
  const ids = new Set();
  const figures = spec.figures.map(figure => {
    fields(figure,['id','evidence','routes','layers'],'figure');
    const fail = message => { throw new Error('src/content/figures.json '+figure.id+': '+message); };
    if (!figure.id || ids.has(figure.id)) fail('missing or duplicate figure ID');
    ids.add(figure.id);
    if (!evidenceLabels.includes(figure.evidence)) fail('missing or invalid frame evidence');
    if (!Array.isArray(figure.routes) || !figure.routes.length || figure.routes.some(route => !/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*\/$/.test(route))) fail('invalid planned route');
    if (!Array.isArray(figure.layers) || !figure.layers.length) fail('missing layers');
    const layerIds = new Set();
    const layers = figure.layers.map(layer => {
      fields(layer,['id','name','evidence','origin','sources','dataset','keys'],figure.id+' layer');
      if ('keys' in layer && (!Array.isArray(layer.keys) || !layer.keys.length || !layer.dataset || layer.keys.some(k=>typeof k !== 'string' || !k.length))) fail(layer.id+' invalid dataset keys');
      if (typeof layer.name !== 'string' || !layer.name.trim()) fail(layer.id+' missing layer name');
      if (!layer.id || layerIds.has(layer.id)) fail('missing or duplicate layer '+layer.id);
      layerIds.add(layer.id);
      const rule = originRules[layer.origin];
      if (!rule || layer.evidence !== rule[0]) fail(layer.id+' incompatible or missing evidence for '+layer.origin);
      if (!Array.isArray(layer.sources) || !layer.sources.length) fail(layer.id+' missing sources');
      const sources = layer.sources.map(id => {
        const entry = entries.get(id), expected = spec.sources[id];
        if (!entry || !expected) fail(layer.id+' unknown source '+id);
        fields(expected,['classification','path','sha256','sectionSha256'],id);
        usedSources.add(id);
        const { path,line,text } = entry.statement;
        const diagnostic = id+' at '+path+':'+line;
        if (path !== expected.path || entry.classification !== expected.classification) fail(diagnostic+' changed source or classification');
        if (createHash('sha256').update(text).digest('hex') !== expected.sha256) fail(diagnostic+' statement changed');
        const lines=context.sourceText.get(path).split(/\r?\n/);
        const headings=[...context.prepared.get(path).headings.keys()];
        const depthAt=n=>context.prepared.get(path).headingDepths.get(n);
        const parent=headings.filter(n=>n<=line).at(-1);
        const end=headings.find(n=>n>line && depthAt(n)<=(parent ? depthAt(parent) : 1));
        const span=lines.slice(line-1,end ? end-1 : lines.length).join('\n').trimEnd();
        if (createHash('sha256').update(span).digest('hex') !== expected.sectionSha256) fail(diagnostic+' supporting source section changed');
        return {id,path,line,classification:entry.classification,sha256:expected.sha256,sectionSha256:expected.sectionSha256,license:manifest.licenses.writing.id};
      });
      for (const source of sources) {
        if (source.classification !== rule[1] || (['formula','data'].includes(layer.origin) && isOpen(entries.get(source.id)))) {
          fail(layer.id+' requires '+rule[1]+' source, found '+source.id+' at '+source.path+':'+source.line);
        }
      }
      let data = null;
      if (layer.dataset || layer.origin === 'data' || layer.origin === 'extrapolation') {
        const dataset = manifest.datasets.find(d => d.id === layer.dataset);
        if (!dataset || dataset.license !== 'CC0-1.0' || !layer.keys?.length) fail(layer.id+' needs a released dataset and named keys');
        if (!datasets.has(dataset.id)) datasets.set(dataset.id,JSON.parse(assets.get(dataset.path).toString('utf8')));
        for (const key of layer.keys) {
          const values = valuesAt(datasets.get(dataset.id),key);
          if (!values.length || values.some(v => !Number.isFinite(v))) fail(layer.id+' missing or nonnumeric '+dataset.path+'#'+key);
        }
        data = { path:dataset.path,keys:layer.keys,sha256:dataset.sha256,license:dataset.license };
      }
      return { ...layer,sources,data };
    });
    if (!layers.some(layer => layer.evidence === figure.evidence)) fail('frame evidence absent from layers');
    return { ...figure,layers };
  });
  for (const id of Object.keys(spec.sources)) if (!usedSources.has(id)) throw new Error('src/content/figures.json: unused source '+id);
  return {labCommit:manifest.lab.commit,claims,figures};
}
