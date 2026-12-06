import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {parse} from 'parse5';

export const routes=['/','/proofs/cp-005-standing/','/experiments/exp-003/'];
export function filesUnder(root){
  const files=[];
  function visit(dir){
    for(const entry of readdirSync(join(root,dir),{withFileTypes:true})){
      const path=join(dir,entry.name);
      if(entry.isDirectory())visit(path);
      else if(entry.isFile())files.push(path);
      else throw Error('Unexpected linked asset '+path);
    }
  }
  visit('');return files.sort();
}
export function checkInputs(paths) {
  const pages=new Set(routes.map(r=>'src/pages/'+(r==='/'?'index':r.slice(1,-1))+'.astro'));
  pages.add('src/pages/404.astro');
  for(const path of paths) {
    if(path.startsWith('src/pages/') && !pages.has(path) || /^(?:public\/|dist\/)?(?:functions(?:\/|$)|_worker\.js(?:\/|$)|_routes\.json$)|^wrangler\.(?:toml|jsonc?)$|^src\/middleware\./i.test(path))
      throw Error('Unexpected deployment entry '+path);
  }
}
export function inspectHTML(html,route,inventory){
  function visit(node){
    const attrs=new Map((node.attrs??[]).map(a=>[a.name,a.value]));
    if(['form','iframe','frame','object','embed','base','style'].includes(node.tagName) || [...attrs.keys()].some(k=>/^on/i.test(k) || k==='formaction') ||
       node.tagName==='meta' && attrs.get('http-equiv')?.toLowerCase()==='refresh')throw Error(route+' contains a forbidden element or action '+node.tagName);
    if(node.tagName==='script'){
      const src=attrs.get('src');
      if(!src?.startsWith('/_astro/') || !inventory.has(src.slice(1)) || node.childNodes.some(c=>c.value?.trim()))throw Error(route+' requires an external built script');
    }
    for(const child of node.content?.childNodes??node.childNodes??[])visit(child);
  }
  visit(parse(html,{scriptingEnabled:false}));
}
export function checkStatic(root,dist){
  const top=readdirSync(root);
  checkInputs([...top,...filesUnder(join(root,'src')).map(p=>'src/'+p),...filesUnder(join(root,'public')).map(p=>'public/'+p)]);
  const files=filesUnder(dist);
  checkInputs(files.map(f=>'dist/'+f));
  const inventory=new Set(files);
  const content=files.filter(f=>f.endsWith('.html'));
  const expected=['404.html',...routes.map(r=>(r+'index.html').slice(1))].sort();
  if(content.join()!==expected.join())throw Error('Expected home, proof, experiment and a 404 document; found '+content.join(', '));
  for(const file of content)inspectHTML(readFileSync(join(dist,file),'utf8'),file,inventory);
  return files;
}
export function assertPolicy(headers,path,{checkCache=true}={}) {
  const csp=headers.get('content-security-policy')??'';
  const rules=new Map(csp.split(';').map(v=>v.trim().split(/\s+/)).filter(p=>p[0]).map(([key,...v])=>[key,v.join(' ')]));
  const required={"default-src":"'none'","script-src":"'self'","script-src-attr":"'none'","style-src":"'self'","style-src-attr":"'unsafe-inline'","font-src":"'self'","connect-src":"'self'","frame-ancestors":"'none'","object-src":"'none'","form-action":"'none'","base-uri":"'none'","img-src":"'self' data:"};
  if(rules.size!==Object.keys(required).length || Object.entries(required).some(([k,v])=>rules.get(k)!==v) || headers.get('x-content-type-options')!=='nosniff')throw Error(path+' has unexpected response policy');
  if(headers.get('referrer-policy')!=='no-referrer' || headers.get('x-frame-options')!=='DENY')throw Error(path+' missing document safety headers');
  if(!checkCache)return;
  const cache=(headers.get('cache-control')??'').toLowerCase().split(',').map(v=>v.trim());
  const directives=path.startsWith('/_astro/')?['immutable','max-age=31536000','public']:['max-age=0','must-revalidate','public'];
  if(cache.sort().join()!==directives.sort().join())throw Error(path+' has incorrect caching '+cache.join(','));

}
export function previewOrigin(value) {
  const parsed=new URL(value);
  if(!/^https:\/\/[a-f0-9]{8,64}\.relational-geometry-lab-site\.pages\.dev\/?$/.test(value))throw Error('Use the immutable HTTPS Pages deployment URL for this project');
  return parsed.origin;
}
