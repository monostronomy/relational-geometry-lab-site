import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import definitions from '../src/content/figures.json' with { type:'json' };
import { claimView } from '../src/content/evidence.ts';

export const evidenceLabels = ['Derived','Measured','Illustration','Schematic'];
const originRules = {
  model:['Schematic','ASSUMPTION'], formula:['Derived','DERIVED'], data:['Measured','EXPERIMENT'],
  browser:['Illustration','DERIVED'], extrapolation:['Illustration','EXPERIMENT'], source:['Schematic','SOURCE'],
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

export function evidenceIndex(context, spec = definitions) {
  const { entries, manifest, lab } = context;
  const claims = [...entries.values()].map(entry => claimView(entry,entries));
  const datasets = new Map();
  const ids = new Set();
  const figures = spec.figures.map(figure => {
    const fail = message => { throw new Error('src/content/figures.json '+figure.id+': '+message); };
    if (!figure.id || ids.has(figure.id)) fail('missing or duplicate figure ID');
    ids.add(figure.id);
    if (!evidenceLabels.includes(figure.evidence)) fail('missing or invalid frame evidence');
    if (!figure.routes?.length || figure.routes.some(route => !/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*\/$/.test(route))) fail('invalid planned route');
    if (!figure.layers?.length) fail('missing layers');
    const layerIds = new Set();
    const layers = figure.layers.map(layer => {
      if (!layer.id || layerIds.has(layer.id)) fail('missing or duplicate layer '+layer.id);
      layerIds.add(layer.id);
      const rule = originRules[layer.origin];
      if (!rule || layer.evidence !== rule[0]) fail(layer.id+' incompatible or missing evidence for '+layer.origin);
      if (!Array.isArray(layer.sources) || !layer.sources.length) fail(layer.id+' missing sources');
      const sources = layer.sources.map(id => {
        const entry = entries.get(id), expected = spec.sources[id];
        if (!entry || !expected) fail(layer.id+' unknown source '+id);
        const { path,line,text } = entry.statement;
        const diagnostic = id+' at '+path+':'+line;
        if (path !== expected.path || entry.classification !== expected.classification) fail(diagnostic+' changed source or classification');
        if (createHash('sha256').update(text).digest('hex') !== expected.sha256) fail(diagnostic+' statement changed');
        return {id,path,line,classification:entry.classification,sha256:expected.sha256,license:manifest.licenses.writing.id};
      });
      if (!sources.some(s => s.classification === rule[1])) fail(layer.id+' requires '+rule[1]+' source');
      let data = null;
      if (layer.dataset || layer.origin === 'data' || layer.origin === 'extrapolation') {
        const dataset = manifest.datasets.find(d => d.id === layer.dataset);
        if (!dataset || dataset.license !== 'CC0-1.0' || !layer.keys?.length) fail(layer.id+' needs a released dataset and named keys');
        if (!datasets.has(dataset.id)) datasets.set(dataset.id,JSON.parse(readFileSync(join(lab,dataset.path),'utf8')));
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
  return {labCommit:manifest.lab.commit,claims,figures};
}
