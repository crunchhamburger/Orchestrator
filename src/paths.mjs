import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { existsSync, mkdirSync, globSync } from 'node:fs';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const home = resolve(process.env.OFFICE_HOME || join(homedir(),process.platform==='darwin'?'Library/Application Support/Orchestrator':'.local/share/orchestrator'));
export const port = Number(process.env.OFFICE_PORT || 49321);
export const origin = 'http://127.0.0.1:' + port;
export const socket = join(home, 'control.sock');
export const pilot = process.env.OFFICE_TEST === '1';
export const mac = process.platform === 'darwin';
export const node = process.execPath;
export const choose = (...paths) => paths.find(p=>p && existsSync(p)) || paths.at(-1);
function desktopClaude(){
  try{return globSync(join(homedir(),'Library/Application Support/Claude/claude-code/*/*/claude.app/Contents/MacOS/claude'))
    .sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}))[0]}catch{return undefined}
}
export const claude = choose(join(homedir(),'.local/bin/claude'),'/opt/homebrew/bin/claude',desktopClaude(),'claude');
export const codex = choose(join(node,'../codex'),join(homedir(),'.local/bin/codex'),'/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex','codex');
export const cmux = choose('/Applications/cmux.app/Contents/Resources/bin/cmux','cmux');
export function privateDir(dir) {
  mkdirSync(dir,{recursive:true,mode:0o700});
  return dir;
}
export function invariant(ok, message) {
  if (!ok) throw new Error(message);
}
export const clean = (v,max=400) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').slice(0,max);
export function text(value, field, limit) {
  invariant(typeof value==='string' && value.trim() && value.length<=limit, field+' must have 1–'+limit+' characters.');
  return value.trim();
}
