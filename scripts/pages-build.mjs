import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

const node=readFileSync('.node-version','utf8').trim();
const {packageManager}=JSON.parse(readFileSync('package.json','utf8'));
if(process.versions.node!==node || 'pnpm@'+execFileSync('pnpm',['--version'],{encoding:'utf8'}).trim()!==packageManager)
  throw new Error('Pages requires Node '+node+' and '+packageManager);
function run(command,args){execFileSync(command,args,{stdio:'inherit'});}
run('git',['submodule','update','--init','--','content/lab']);
run('pnpm',['install','--frozen-lockfile']);
run(process.execPath,['scripts/prepare-fonts.mjs']);
run('pnpm',['build']);
