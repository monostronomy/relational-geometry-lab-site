import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sources from './font-sources.json' with { type: 'json' };

function matches(bytes, source) {
  return bytes.toString('ascii', 0, 4) === 'wOF2' &&
    createHash('sha256').update(bytes).digest('hex') === source.sha256;
}

export async function prepareFonts(root, { online = false } = {}) {
  const folder = join(root, 'public/fonts/licensed');
  if (online) await mkdir(folder, { recursive: true });
  for (const source of sources) {
    if (!/^[a-z-]+\.woff2$/.test(source.file) || new URL(source.url).origin !== 'https://cdn.fontshare.com') {
      throw new Error('Invalid publisher entry for ' + source.family);
    }
    const file = join(folder, source.file);
    let current;
    try { current = await readFile(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (current && matches(current, source)) continue;
    if (!online) throw new Error(source.family + ' missing or changed. Run node scripts/prepare-fonts.mjs before the offline build.');
    const response = await fetch(source.url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(source.family + ': publisher returned HTTP ' + response.status);
    const limit = 2 * 1024 * 1024;
    if (Number(response.headers.get('content-length')) > limit) throw new Error(source.family + ': font exceeds 2 MiB');
    let size = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) throw new Error(source.family + ': font exceeds 2 MiB');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks,size);
    if (!matches(bytes, source)) throw new Error(source.family + ': unexpected publisher file. Review the download and license.');
    const temporary = file + '.' + randomUUID();
    try { await writeFile(temporary, bytes, { flag: 'wx' }); await rename(temporary, file); }
    finally { await rm(temporary, { force: true }); }
  }
}
