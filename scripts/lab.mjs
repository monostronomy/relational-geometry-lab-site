import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { parseFrontmatter } from 'astro/markdown';
import { authorCredit, licenseMap } from '../src/content/credits.ts';

export const labPath = 'content/lab';
export const labUrl = 'https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB';
const datasetIds = ['EXP-002', 'EXP-003'];

function git(root, ...args) {
  return execFileSync('git', ['--no-optional-locks', '-C', root, ...args], { encoding: 'utf8' }).trim();
}

// Always take the expected pin from the committed site tree. A staged gitlink
// alone must never change the research attributed to a given site revision.
export function readLab(root = process.cwd()) {
  const siteCommit = git(root, 'rev-parse', '--verify', 'HEAD');
  const entry = git(root, 'ls-tree', siteCommit, '--', labPath);
  const [mode, type, expected, path] = entry.split(/\s+/);
  if (mode !== '160000' || type !== 'commit' || path !== labPath) {
    throw new Error('Missing committed gitlink for ' + labPath + ' in site ' + siteCommit);
  }

  const directory = join(root, labPath);
  const missing = () => new Error(labPath + ': expected ' + expected + ', actual missing; run git submodule update --init');
  if (!existsSync(join(directory, '.git'))) throw missing();
  let checkoutRoot;
  let actual;
  try {
    checkoutRoot = realpathSync(git(directory, 'rev-parse', '--show-toplevel'));
    actual = git(directory, 'rev-parse', '--verify', 'HEAD');
  } catch {
    throw new Error(labPath + ': expected ' + expected + ', actual unreadable HEAD');
  }
  if (checkoutRoot !== realpathSync(directory)) throw missing();
  if (actual !== expected) throw new Error(labPath + ': expected ' + expected + ', actual ' + actual);
  if (git(directory, 'status', '--porcelain=v1', '--untracked-files=all')) {
    throw new Error(labPath + ': uncommitted changes at ' + actual + '; build from a clean lab checkout');
  }
  const treeUrl = labUrl + '/tree/' + actual;
  const blobUrl = labUrl + '/blob/' + actual + '/';
  const declaredUrl = git(root, 'config', '--blob', siteCommit + ':.gitmodules', '--get', 'submodule.content/lab.url');
  if (declaredUrl !== labUrl + '.git') throw new Error(labPath + ': unexpected canonical submodule URL');
  for (const path of ['LICENSE', 'LICENSES/CC-BY-4.0.txt', 'LICENSES/MIT.txt', 'LICENSES/CC0-1.0.txt', 'THIRD_PARTY_NOTICES.md']) {
    let type;
    try { type = git(directory, 'cat-file', '-t', actual + ':' + path); } catch { /* Not present at the pin. */ }
    if (type !== 'blob') throw new Error(path + ': missing license or notice in ' + actual);
  }
  const citation = git(directory, 'show', actual + ':CITATION.cff').replace(/^---\s*\n/, '');
  const { frontmatter, content } = parseFrontmatter('---\n' + citation + '\n---\n');
  if (content.trim()) throw new Error('CITATION.cff: expected a single citation document');
  const assets = new Map();
  const datasets = datasetIds.map(id => {
    const path = 'data/' + id + '.json';
    // Git blobs supply the original bytes independent of line-ending filters.
    const size = Number(git(directory, 'cat-file', '-s', actual + ':' + path));
    const bytes = execFileSync('git', ['-C', directory, 'cat-file', 'blob', actual + ':' + path], { maxBuffer: size + 1 });
    const license = JSON.parse(bytes).dataset_license;
    if (license !== 'CC0-1.0') throw new Error(path + ': expected an explicit CC0-1.0 release');
    assets.set(path, bytes);
    return { id, path, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length, license, source: blobUrl + path };
  });
  return {
    assets,
    manifest: {
      siteCommit,
      siteDirty: Boolean(git(root, 'status', '--porcelain=v1', '--ignore-submodules=all')),
      lab: { commit: actual, committedAt: git(directory, 'show', '-s', '--format=%cI', actual), source: treeUrl },
      attribution: authorCredit(frontmatter.authors),
      licenses: licenseMap(blobUrl, git(directory, 'show', actual + ':LICENSE')),
      datasets,
    },
  };
}
