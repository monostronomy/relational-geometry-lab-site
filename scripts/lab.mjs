import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

export const labPath = 'content/lab';
export const labUrl = 'https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB';
const datasetIds = ['EXP-002', 'EXP-003'];

function git(root, ...args) {
  return execFileSync('git', ['--no-optional-locks', '-C', root, ...args], { encoding: 'utf8' }).trim();
}

// Always take the expected pin from the committed site tree. A staged gitlink
// alone must never change the research attributed to a given site revision.
export function readLab(root) {
  const siteCommit = git(root, 'rev-parse', '--verify', 'HEAD');
  const entry = git(root, 'ls-tree', siteCommit, '--', labPath);
  const [mode, type, expected, path] = entry.split(/\s+/);
  if (mode !== '160000' || type !== 'commit' || path !== labPath) {
    throw new Error('Missing committed gitlink for ' + labPath + ' in site ' + siteCommit);
  }

  const directory = join(root, labPath);
  const missing = () => new Error(labPath + ': expected ' + expected + ', actual missing; run git submodule update --init');
  if (!existsSync(join(directory, '.git'))) throw missing();
  if (realpathSync(git(directory, 'rev-parse', '--show-toplevel')) !== realpathSync(directory)) throw missing();

  const actual = git(directory, 'rev-parse', '--verify', 'HEAD');
  if (actual !== expected) throw new Error(labPath + ': expected ' + expected + ', actual ' + actual);
  if (git(directory, 'status', '--porcelain=v1', '--untracked-files=all')) {
    throw new Error(labPath + ': uncommitted changes at ' + actual + '; build from a clean lab checkout');
  }
  const treeUrl = labUrl + '/tree/' + actual;
  const blobUrl = labUrl + '/blob/' + actual + '/';
  const assets = new Map();
  const datasets = datasetIds.map(id => {
    const path = 'data/' + id + '.json';
    // Git blobs supply the original bytes independent of line-ending filters.
    const bytes = execFileSync('git', ['-C', directory, 'cat-file', 'blob', actual + ':' + path]);
    const license = JSON.parse(bytes).dataset_license;
    if (license !== 'CC0-1.0') throw new Error(path + ': expected an explicit CC0-1.0 release');
    assets.set(path, bytes);
    return { id, path, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length, license, source: blobUrl + path };
  });
  return {
    assets,
    manifest: {
      siteCommit,
      lab: { commit: actual, committedAt: git(directory, 'show', '-s', '--format=%cI', actual), source: treeUrl },
      attribution: 'Relational Geometry Lab contributors',
      licenses: {
        writing: { id: 'CC-BY-4.0', source: blobUrl + 'LICENSES/CC-BY-4.0.txt' },
        code: { id: 'MIT', source: blobUrl + 'LICENSES/MIT.txt' },
        data: { id: 'CC0-1.0', source: blobUrl + 'LICENSES/CC0-1.0.txt' },
        notices: blobUrl + 'THIRD_PARTY_NOTICES.md',
      },
      datasets,
    },
  };
}
