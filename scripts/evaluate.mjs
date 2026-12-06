import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { evaluatePreview } from './evals/preview.mjs';
import { evaluatePin } from './evals/pin.mjs';
import { evaluateCatalog } from './evals/catalog.mjs';
import { evaluateProof } from './evals/proof.mjs';
import { evaluateEvidence } from './evals/evidence.mjs';
import { evaluateStanding } from '../tests/figures/standing.mjs';
import { evaluateFrequencies } from '../tests/figures/exp003.mjs';
import { evaluateFigures } from '../tests/figures/evaluate.mjs';
import { evaluateLayout } from './evals/layout.mjs';

process.env.ASTRO_TELEMETRY_DISABLED = '1';
const root = process.cwd();
const args = process.argv.slice(2);
const ticket = n => 'SITE-' + String(n).padStart(3, '0');
const lastTicket = [9, 13, 17, 23];
const suites = new Map([['SITE-001', evaluatePin], ['SITE-002', evaluateCatalog], ['SITE-003', evaluateProof], ['SITE-004', evaluateLayout], ['SITE-005', evaluateEvidence], ['SITE-006', evaluateFigures], ['SITE-007', evaluateFrequencies], ['SITE-008', evaluateStanding], ['SITE-009', evaluatePreview]]);
const slice = args[0] === '--slice' && args.length === 2 && /^[1-4]$/.test(args[1]) ? Number(args[1]) : 0;
const localOnly=args.length===2 && args[0]==='SITE-009' && args[1]==='--local';
if (!slice && !localOnly && (args.length !== 1 || !suites.has(args[0]))) {
  console.error('Expected an implemented ticket (' + [...suites.keys()].join(', ') + ') or --slice 1 through 4');
  process.exit(2);
}
const name = slice ? 'slice-' + slice : args[0];
const evidence = join(root, 'artifacts', localOnly ? name+'-local' : name);
mkdirSync(evidence, { recursive: true });
const tickets = slice ? Array.from({ length: lastTicket[slice - 1] }, (_, i) => ticket(i + 1)) : [name];
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const report = {
  invocation: ['node', 'scripts/evaluate.mjs', ...args].join(' '),
  siteCommit: git('rev-parse', 'HEAD'),
  labCommit: git('ls-tree', 'HEAD', '--', 'content/lab').split(/\s+/)[2],
  node: process.version,
  pnpm: execFileSync('pnpm', ['--version'], { encoding: 'utf8' }).trim(),
  git: git('--version'),
  scope: localOnly ? 'local browser and static output' : slice ? 'slice acceptance' : 'ticket',
  ...(localOnly ? {deferred:['Hosted Cloudflare responses','Human accessibility and preview decision']} : {}),
  cases: [], pending: [], status: 'pass',
};
try {
  for (const id of tickets) {
    const run = suites.get(id);
    if (!run) { report.pending.push(id); continue; }
    const start = report.cases.length;
    const remaining = await run({ root, evidence, localOnly, record: (check, expected, actual) => report.cases.push({ ticket: id, check, expected, actual }) });
    if (remaining) report.pending.push(...remaining);
    if (report.cases.length === start) throw new Error(id + ' ran zero cases');
  }
  if (slice>1) report.pending.push('hosted preview and human release acceptance for slice ' + slice);
  if (report.pending.length) report.status = 'pending';
} catch (error) {
  report.status = 'fail';
  report.error = String(error.message);
}
const output = JSON.stringify(report, null, 2) + '\n';
writeFileSync(join(evidence, 'report.json'), output);
console.log(output);
if (report.status !== 'pass') process.exitCode = 1;
