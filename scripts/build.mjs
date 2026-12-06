import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readLab } from './lab.mjs';
import { proofContext } from './proof.mjs';
import { evidenceIndex } from './evidence.mjs';
import { auditOutput } from './publication.mjs';

const root = process.cwd();
const nodePin = (await readFile(join(root, '.node-version'), 'utf8')).trim();
if (process.versions.node !== nodePin) throw new Error('Expected Node ' + nodePin + ', actual ' + process.versions.node);
const { manifest, assets } = readLab(root);
const context = await proofContext(root,manifest);
const evidence = evidenceIndex(context);
console.log('Indexed ' + evidence.claims.length + ' research records.');
process.env.ASTRO_TELEMETRY_DISABLED = '1';
const { build } = await import('astro');
await build({ root, vite: { define: { 'import.meta.env.READER_MANIFEST': JSON.stringify(manifest) } } });

const output = join(root, 'dist');
const pages = await auditOutput(output,context,evidence);
await writeFile(join(output,'evidence.json'),JSON.stringify({...evidence,pages},null,2)+'\n');
await mkdir(join(output, 'data'), { recursive: true });
for (const [path, bytes] of assets) await writeFile(join(output, path), bytes);
await writeFile(join(output, 'build.json'), JSON.stringify(manifest, null, 2) + '\n');
