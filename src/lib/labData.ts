import definitions from '../content/figures.json' with {type:'json'};
import { readLab } from '../../scripts/lab.mjs';
import { evidenceIndex } from '../../scripts/evidence.mjs';
import { proofContext } from '../../scripts/proof.mjs';

export type Source = { id:string; path:string; line:number };
export type Layer = { id:string; name:string; evidence:string; sources:Source[]; data:null | { path:string; keys:string[]; sha256:string; license:string } };
export type FrameEvidence = { id:string; evidence:string; routes:string[]; layers:Layer[] };

export async function labData(id: string, root='.') {
  const { manifest, assets } = readLab(root);
  const context = await proofContext(root,manifest);
  const index = evidenceIndex(context,undefined,assets);
  const frame = index.figures.find(figure => figure.id === id) as FrameEvidence | undefined;
  if (!frame) throw new Error('Missing figure in evidence manifest: '+id);
  function dataFor(layerId: string): unknown {
    const source = frame?.layers.find(layer=>layer.id === layerId)?.data;
    if (!source) throw new Error(id+' '+layerId+' has no released dataset');
    const bytes = assets.get(source.path);
    if (!bytes || !manifest.datasets.some(file=>file.path === source.path && file.sha256 === source.sha256 && file.bytes === bytes.length)) throw new Error(id+' '+source.path+' differs from the pinned source');
    return JSON.parse(bytes.toString('utf8'));
  }
  return {frame,manifest,commitBase:context.commitBase,dataFor};
}

export interface Row {layer:string; label:string; value:string; unit:string}
export function validateRows(frame:FrameEvidence,layerNames:Record<string,string>,rows:Row[]) {
  const canonical=definitions.figures.find(f=>f.id===frame.id);
  if (!canonical || canonical.evidence!==frame.evidence || canonical.layers.length!==frame.layers.length || !canonical.layers.every((l,i)=>l.id===frame.layers[i]?.id && l.evidence===frame.layers[i]?.evidence && l.sources.join()===frame.layers[i]?.sources.map(s=>s.id).join())) throw new Error(frame.id+' layer list differs from the evidence manifest');
  for (const layer of frame.layers) {
    if (!layerNames[layer.id]?.trim() || !rows.some(row=>row.layer === layer.id)) throw new Error(frame.id+' missing text equivalent for '+layer.id);
  }
  for(const row of rows) if (!frame.layers.some(layer=>layer.id===row.layer) || ![row.label,row.value,row.unit].every(v=>typeof v==='string' && v.trim())) throw new Error(frame.id+' invalid table equivalent');
}
