import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync,lstatSync,readFileSync,realpathSync,symlinkSync,renameSync,writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { invariant,home,privateDir,node,codex } from '../src/paths.mjs';
import { run } from '../src/process.mjs';

const active=join(home,'active');
export function activate(folder){
  const builds=join(home,'builds')+'/';
  invariant(realpathSync(folder).startsWith(builds)&&existsSync(join(folder,'bin/launcher.mjs')),'Incomplete release folder.');
  if(existsSync(active))invariant(lstatSync(active).isSymbolicLink()&&realpathSync(active).startsWith(builds),'Unexpected active path.');
  const staging=active+'.'+randomUUID();
  symlinkSync(folder,staging,'dir');
  renameSync(staging,active);
}
export function launcher(connect=false){
  const file=join(privateDir(join(homedir(),'Applications')),connect?'Connect Office Workers.command':'Agent Office.command');
  const script=[
    '#!/bin/zsh','set -eu',
    'cd "$HOME/Library/Application Support/Orchestrator/active"',
    'for runtime in "/Applications/ChatGPT.app/Contents/Resources/node" "/Applications/Codex.app/Contents/Resources/node" /opt/homebrew/bin/node /usr/local/bin/node; do',
    '  if [[ -x "$runtime" ]]; then exec "$runtime" bin/'+(connect?'connect':'launcher')+'.mjs; fi',
    'done','echo "Node 24 or later is required."','exit 1',''
  ].join('\n');
  if(existsSync(file)){
    if(!lstatSync(file).isFile()||readFileSync(file,'utf8')!==script)return false;
  }else writeFileSync(file,script,{flag:'wx',mode:0o700});
  return true;
}
export async function register(){
  const cwd=active;
  const cli=join(active,'bin/mcp.mjs');
  try{
    const result=await run(codex,['mcp','list','--json'],{cwd,timeout:8000});
    if(result.code!==0)return false;
    const installed=JSON.parse(result.output).find(r=>r.name==='agent_office');
    if(installed)return installed.enabled&&installed.transport?.args?.includes(cli);
    return (await run(codex,['mcp','add','agent_office','--',node,cli],{cwd,timeout:8000})).code===0;
  }catch{return false}
}
