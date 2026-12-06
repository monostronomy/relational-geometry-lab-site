import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readLab } from './lab.mjs';

import { prepareFonts } from './fonts.mjs';

const root = process.cwd();
await prepareFonts(root);
const { manifest, assets } = readLab(root);
process.env.ASTRO_TELEMETRY_DISABLED = '1';
const { build } = await import('astro');
await build({ root });

const output = join(root, 'dist');
await mkdir(join(output, 'data'), { recursive: true });
for (const [path, bytes] of assets) await writeFile(join(output, path), bytes);
await writeFile(join(output, 'build.json'), JSON.stringify(manifest, null, 2) + '\n');
