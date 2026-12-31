import { spawn } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { clean, invariant } from './paths.mjs';

export function environment() {
  const keys=['USER','LOGNAME','LANG','LC_ALL','TMPDIR','SHELL','TERM','SystemRoot','TEMP','USERPROFILE','LOCALAPPDATA'];
  return { ...Object.fromEntries(keys.filter(k=>process.env[k]).map(k=>[k,process.env[k]])),
    HOME:homedir(), PATH:[dirname(process.execPath),join(homedir(),'.local/bin'),'/opt/homebrew/bin','/usr/local/bin','/usr/bin','/bin','/usr/sbin','/sbin'].join(':'),
    NO_COLOR:'1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1' };
}
export async function scratch(fn) {
  const dir=mkdtempSync(join(tmpdir(),'agent-office-'));
  try{return await fn(dir)}finally{rmSync(dir,{force:true,recursive:true})}
}
export async function run(command,args,opts={}) {
  const {input='',timeout=90000,signal,maxBytes=1000000,onRecord,cwd,env=environment()}=opts;
  signal?.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const detached=process.platform!=='win32';
    const child=spawn(command,args,{env,cwd,detached,stdio:['pipe','pipe','pipe'],windowsHide:true});
    let output='',errors='',stopReason,force,buffer='',size=0;
    const kill=sig=>{try{if(detached&&child.pid)process.kill(-child.pid,sig);else child.kill(sig)}catch{}};
    function stop(reason) {
      if(stopReason)return;
      stopReason=reason;kill('SIGTERM');
      force=setTimeout(()=>kill('SIGKILL'),1600);
    }
    const abort=()=>stop('Stopped by operator.');
    const timer=setTimeout(()=>stop('Time limit reached. No automatic retry.'),timeout);
    signal?.addEventListener('abort',abort,{once:true});
    child.stdin.on('error',()=>{});
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stderr.on('data',chunk=>{errors=(errors+chunk).slice(-4000)});
    child.stdout.on('data',chunk=>{
      size+=Buffer.byteLength(chunk);
      if(size>maxBytes)return stop('Worker exceeded its output limit.');
      output+=chunk;
      if (!onRecord) return;
      buffer+=chunk;
      const lines=buffer.split('\n');buffer=lines.pop();
      for(const line of lines) if(line.trim()) {
        try {onRecord(JSON.parse(line))}catch(e){stop('Unexpected stream from worker. '+clean(e.message,140))}
      }
    });
    child.on('error',e=>{stopReason=e.code==='ENOENT'?'Required program is missing.':e.message});
    child.on('close',(code,sig)=>{
      clearTimeout(timer);clearTimeout(force);signal?.removeEventListener('abort',abort);
      if(stopReason)return reject(new Error(stopReason));
      resolve({output,errors,code,sig});
    });
    child.stdin.end(input);
  });
}
export async function cliStatus(binary,args,check){
  try {const r=await run(binary,args,{timeout:7000});return r.code===0 && check(r.output+r.errors)}catch{return false}
}
