import { mkdir, readFile, writeFile, mkdtemp, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readLab } from './lab.mjs';
import { proofContext } from './proof.mjs';
import { evidenceIndex } from './evidence.mjs';
import { checkStatic } from './preview-policy.mjs';
import { auditOutput } from './publication.mjs';

import { prepareFonts } from './fonts.mjs';

const root = process.cwd();
await prepareFonts(root);
const nodePin = (await readFile(join(root, '.node-version'), 'utf8')).trim();
if (process.versions.node !== nodePin) throw new Error('Expected Node ' + nodePin + ', actual ' + process.versions.node);
const { manifest, assets } = readLab(root);
const context = await proofContext(root,manifest);
const evidence = evidenceIndex(context,undefined,assets);
console.log('Indexed ' + evidence.claims.length + ' research records.');
process.env.ASTRO_TELEMETRY_DISABLED = '1';
const { build } = await import('astro');
const destination = join(root,'dist');
await mkdir(join(root,'.astro'),{recursive:true});
const output = await mkdtemp(join(root,'.astro','publication-'));
try {
  await build({ root, outDir:output, vite:{define:{'import.meta.env.READER_MANIFEST':JSON.stringify(manifest)}} });
  const pages = await auditOutput(output,context,evidence);
  await writeFile(join(output,'evidence.json'),JSON.stringify({...evidence,pages},null,2)+'\n');
  await mkdir(join(output,'data'),{recursive:true});
  for (const [path,bytes] of assets) await writeFile(join(output,path),bytes);
  await writeFile(join(output,'build.json'),JSON.stringify(manifest,null,2)+'\n');
  checkStatic(root,output);
  await rm(destination,{recursive:true,force:true});
  await rename(output,destination);
} finally {
  await rm(output,{recursive:true,force:true});
}
