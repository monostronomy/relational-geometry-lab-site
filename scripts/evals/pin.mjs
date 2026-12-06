import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { prepareFonts } from '../fonts.mjs';

const upstream = 'https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB.git';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function command(cwd, file, args, allowFailure = false) {
  const result = spawnSync(file, args, { cwd, encoding: 'utf8', timeout: 120_000 });
  if (result.error) throw result.error;
  const output = (result.stdout + result.stderr).trim();
  if (!allowFailure && result.status !== 0) throw new Error(file + ' failed: ' + output);
  return { code: result.status, output };
}

function inventory(dir, prefix = '') {
  const result = {};
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (item.name === '.git') continue;
    const path = prefix + item.name;
    const file = join(dir, item.name);
    if (item.isDirectory()) Object.assign(result, inventory(file, path + '/'));
    else result[path] = digest(readFileSync(file));
  }
  return result;
}

export async function evaluatePin({ root, evidence, record }) {
  await prepareFonts(root);
  const scratch = mkdtempSync(join(tmpdir(), 'reader-pin-'));
  const fixture = join(scratch, 'site');
  const lab = join(fixture, 'content/lab');
  const dist = join(fixture, 'dist');
  const git = (cwd, ...args) => command(cwd, 'git', args).output;
  const commit = dir => git(dir, 'rev-parse', 'HEAD');
  const emptyCommit = dir => git(dir, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--allow-empty', '-m', 'Evaluation fixture');
  // Resolve only the public lab URL to the existing local checkout. The
  // recursive clone still has to initialize a genuine detached submodule.
  try {
    const upstreamFixture = join(scratch, 'upstream');
    const expectedPin = commit(join(root, 'content/lab'));
    git(root, 'clone', '--no-local', join(root, 'content/lab'), upstreamFixture);
    git(upstreamFixture, 'switch', '-C', 'main', expectedPin);
    const divergingPath = join(upstreamFixture, 'data/EXP-002.json');
    const laterData = JSON.parse(readFileSync(divergingPath, 'utf8'));
    writeFileSync(divergingPath, JSON.stringify({ ...laterData, fixtureRevision: 'newer main' }));
    git(upstreamFixture, 'add', 'data/EXP-002.json');
    emptyCommit(upstreamFixture);
    const newer = commit(upstreamFixture);
    assert.notEqual(newer, expectedPin);
    const localLab = pathToFileURL(upstreamFixture).href;
    git(root, '-c', 'protocol.file.allow=always', '-c', 'url.' + localLab + '.insteadOf=' + upstream,
      'clone', '--recursive', '--no-local', root, fixture);
    // A recursive checkout receives the same locally provisioned publisher assets as the release.
    cpSync(join(root, 'public/fonts/licensed'), join(fixture, 'public/fonts/licensed'), { recursive: true });
    const siteCommit = commit(fixture);
    assert.equal(siteCommit, commit(root));
    const labCommit = commit(lab);
    const date = git(lab, 'log', '-1', '--format=%cI');
    assert.equal(labCommit, expectedPin);
    assert.equal(git(lab, 'rev-parse', 'refs/remotes/origin/main'), newer);
    assert.notEqual(siteCommit, labCommit);
    assert.equal(command(lab, 'git', ['symbolic-ref', '-q', 'HEAD'], true).code, 1);
    const before = inventory(lab);
    const store = dirname(command(root, 'pnpm', ['store', 'path']).output);
    command(fixture, 'pnpm', ['install', '--offline', '--frozen-lockfile', '--store-dir', store]);
    const invalidPage = join(fixture, 'src/pages/invalid-type.astro');
    writeFileSync(invalidPage, '---\nconst title: string = 17;\n---\n<h1>{title}</h1>\n');
    const typeError = command(fixture, 'pnpm', ['exec', 'astro', 'check'], true);
    assert.equal(typeError.code, 1);
    assert.match(typeError.output, /invalid-type\.astro/);
    assert.match(typeError.output, /ts\(2322\)/);
    rmSync(invalidPage);
    record('template-type-error', 'Astro rejects an incompatible assignment in a page', { diagnostic: 'TS2322' });
    const trace = join(scratch, 'network.log');
    const build = () => command(fixture, 'pnpm', ['build']);
    command(fixture, 'strace', ['-f', '-qq', '-s', '256', '-e', 'trace=%network', '-e', 'signal=none', '-o', trace, 'pnpm', 'build']);
    const network = readFileSync(trace, 'utf8').split('\n').filter(line => /(?:connect|sendto|sendmsg|sendmmsg)\(.*\bAF_INET6?\b/.test(line));
    writeFileSync(join(evidence, 'network.log'), ['Build-time IP destination syscalls: ' + network.length, ...network].join('\n') + '\n');
    assert.equal(network.length, 0, 'Build attempted an IP connection: ' + network[0]);
    record('offline-build', 'fresh recursive clone, frozen cache, zero outbound IP destinations', { outbound: network.length, detached: true });
    const snapshot = () => JSON.parse(readFileSync(join(dist, 'build.json'), 'utf8'));
    const manifest = snapshot();
    assert.equal(manifest.siteCommit, siteCommit);
    assert.equal(manifest.siteDirty, false);
    assert.deepEqual(manifest.lab, { commit: labCommit, committedAt: date, source: upstream.slice(0, -4) + '/tree/' + labCommit });
    const html = readFileSync(join(dist, 'index.html'), 'utf8');
    for (const text of [labCommit, date, manifest.lab.source, 'Relational Geometry Lab contributors', 'CC BY 4.0', 'MIT', 'CC0 1.0', '/build.json']) assert.ok(html.includes(text), 'Missing from HTML: ' + text);
    assert.match(html, /<main\b/);
    assert.match(html, /<h1\b[^>]*>Relational Geometry Lab<\/h1>/);
    for (const key of ['writing', 'code', 'data']) assert.ok(html.includes(manifest.licenses[key].source));
    for (const key of ['scope','notices']) assert.ok(html.includes(manifest.licenses[key]));
    assert.notEqual(digest(readFileSync(divergingPath)), manifest.datasets[0].sha256);
    assert.deepEqual(manifest.datasets.map(d => d.id), ['EXP-002', 'EXP-003']);
    for (const data of manifest.datasets) {
      const expectedPath = 'data/' + data.id + '.json';
      assert.equal(data.path, expectedPath);
      assert.ok(html.includes('/' + expectedPath));
      const original = readFileSync(join(lab, expectedPath));
      assert.deepEqual(readFileSync(join(dist, expectedPath)), original);
      assert.equal(data.sha256, digest(original));
      assert.equal(data.bytes, original.length);
      assert.equal(data.license, 'CC0-1.0');
    }
    const files = inventory(dist);
    build();
    assert.deepEqual(inventory(dist), files);
    assert.deepEqual(inventory(lab), before);
    record('repeat-build', 'unchanged research tree and byte-identical outputs on two builds', { files, labCommit, date });
    record('historical-pin', 'remote main has changed data but the build serves the older pinned bytes',
      { remoteMain: newer, built: labCommit, newerDataHash: digest(readFileSync(divergingPath)), builtDataHash: manifest.datasets[0].sha256 });
    writeFileSync(join(evidence, 'build.json'), JSON.stringify(manifest, null, 2) + '\n');
    emptyCommit(fixture);
    build();
    assert.notEqual(commit(fixture), siteCommit);
    assert.deepEqual(snapshot(), { ...manifest, siteCommit: commit(fixture) });
    record('site-revision', 'changing the site commit preserves the research record', { siteCommit: commit(fixture), labCommit });
    writeFileSync(join(fixture, 'local-draft.md'), 'Local change.');
    build();
    assert.equal(snapshot().siteDirty, true);
    record('local-draft', 'a local site edit is disclosed in the manifest', { siteDirty: true });

    // Remove only generated output in this disposable clone, so stale pages
    // cannot accidentally satisfy the rejection check.
    rmSync(dist, { recursive: true });
    const negative = (name, diagnostic) => {
      const result = command(fixture, 'pnpm', ['build'], true);
      assert.ok(Number.isInteger(result.code) && result.code > 0, name + ' did not fail normally');
      const message = 'Error: ' + diagnostic;
      assert.ok(result.output.split('\n').includes(message), 'Expected ' + message + '\n' + result.output);
      writeFileSync(join(evidence, name + '.log'), result.output.replaceAll(scratch, '<fixture>') + '\n');
      assert.ok(!existsSync(dist), name + ' rendered a page');
      record(name, diagnostic, { exitCode: result.code, message, rendered: false });
    };
    const saved = join(scratch, 'saved-lab');
    renameSync(lab, saved);
    mkdirSync(lab);
    negative('empty-submodule', 'content/lab: expected ' + labCommit + ', actual missing; run git submodule update --init');
    rmSync(lab, { recursive: true });
    renameSync(saved, lab);
    emptyCommit(lab);
    negative('mismatched-pin', 'content/lab: expected ' + labCommit + ', actual ' + commit(lab));
    git(lab, 'switch', '--detach', labCommit);
    writeFileSync(join(lab, 'data/EXP-002.json'), '{}\n');
    negative('dirty-lab', 'content/lab: uncommitted changes at ' + labCommit + '; build from a clean lab checkout');
    git(lab, 'restore', 'data/EXP-002.json');
    writeFileSync(join(lab, 'untracked-fixture.md'), 'Uncommitted experiment.');
    negative('untracked-lab', 'content/lab: uncommitted changes at ' + labCommit + '; build from a clean lab checkout');
    const gitPointer = readFileSync(join(lab, '.git'));
    writeFileSync(join(lab, '.git'), 'gitdir: ../missing-fixture-directory\n');
    negative('unreadable-lab', 'content/lab: expected ' + labCommit + ', actual unreadable HEAD');
    writeFileSync(join(lab, '.git'), gitPointer);
    rmSync(join(lab, 'untracked-fixture.md'));
    const cff = join(lab, 'CITATION.cff');
    const sourceCff = readFileSync(cff, 'utf8');
    const rejectChange = (name, path, contents, diagnostic) => {
      const file = join(lab, path);
      const original = readFileSync(file);
      writeFileSync(file, contents);
      git(lab,'add',path); emptyCommit(lab); git(fixture,'add','content/lab'); emptyCommit(fixture);
      negative(name, diagnostic);
      writeFileSync(file,original);
      git(lab,'add',path); emptyCommit(lab); git(fixture,'add','content/lab'); emptyCommit(fixture);
    };
    const scope = readFileSync(join(lab,'LICENSE'),'utf8');
    rejectChange('wrong-scope','LICENSE',scope.replace('covers original software','formerly covered original software'),'LICENSE: expected active grant for LICENSES/MIT.txt');
    const data = JSON.parse(readFileSync(join(lab,'data/EXP-003.json'),'utf8'));
    rejectChange('unreleased-data','data/EXP-003.json',JSON.stringify({...data,dataset_license:'unspecified'}),'data/EXP-003.json: expected an explicit CC0-1.0 release');
    rejectChange('missing-authors','CITATION.cff','authors: []','CITATION.cff: missing authors');
    rejectChange('nameless-author','CITATION.cff','authors: [{}]','CITATION.cff: author needs a name');
    rejectChange('multiple-citations','CITATION.cff',sourceCff+'\n---\nauthors: []\n','CITATION.cff: expected a single citation document');
    const modules = join(fixture,'.gitmodules');
    const config = readFileSync(modules,'utf8');
    writeFileSync(modules, config.replace(upstream,'https://example.invalid/other.git'));
    git(fixture,'add','.gitmodules'); emptyCommit(fixture);
    negative('wrong-upstream','content/lab: unexpected canonical submodule URL');
    writeFileSync(modules,config); git(fixture,'add','.gitmodules'); emptyCommit(fixture);
    writeFileSync(cff, 'authors:\n  - given-names: Vincent\n    name-particle: van\n    family-names: Gogh\n  - alias: Research group\n');
    git(lab, 'add', 'CITATION.cff');
    emptyCommit(lab); git(fixture, 'add', 'content/lab'); emptyCommit(fixture);
    build();
    assert.equal(snapshot().attribution, 'Vincent van Gogh, Research group');
    assert.ok(readFileSync(join(dist,'index.html'),'utf8').includes('Vincent van Gogh, Research group'));
    record('rights', 'a new lab pin changes the attribution in both manifest and footer', { attribution:snapshot().attribution });
    rmSync(dist, { recursive:true });
    git(lab,'mv','LICENSES/MIT.txt','LICENSES/renamed-fixture.txt');
    emptyCommit(lab); git(fixture, 'add', 'content/lab'); emptyCommit(fixture);
    negative('missing-license','LICENSES/MIT.txt: missing license or notice in ' + commit(lab));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
