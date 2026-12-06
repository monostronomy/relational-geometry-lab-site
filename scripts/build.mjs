import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readLab } from './lab.mjs';
import { readCatalog } from './corpus.mjs';

const root = process.cwd();
const nodePin = (await readFile(join(root, '.node-version'), 'utf8')).trim();
if (process.versions.node !== nodePin) throw new Error('Expected Node ' + nodePin + ', actual ' + process.versions.node);
const { manifest, assets } = readLab(root);
const catalog = readCatalog(join(root, 'content/lab'));
console.log('Indexed ' + catalog.entries.length + ' research records.');
process.env.ASTRO_TELEMETRY_DISABLED = '1';
const { build } = await import('astro');
await build({ root, vite: { define: { 'import.meta.env.READER_MANIFEST': JSON.stringify(manifest) } } });

const output = join(root, 'dist');
await mkdir(join(output, 'data'), { recursive: true });
for (const [path, bytes] of assets) await writeFile(join(output, path), bytes);
await writeFile(join(output, 'build.json'), JSON.stringify(manifest, null, 2) + '\n');
