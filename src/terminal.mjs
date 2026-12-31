import { existsSync, writeFileSync, unlinkSync, readFileSync } from 'node:fs';
import { writePrivate } from './link.mjs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { cmux, root, privateDir, home, node, invariant, mac, port } from './paths.mjs';
import { run, environment } from './process.mjs';

const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
export const installed=()=>mac&&cmux.startsWith('/')&&existsSync(cmux);

export function terminalView() {
  const pending=new Map();
  let last=0;
  return {
    get status(){return installed()?(last?'verified':'installed'):'unavailable'},
    notify({id,receipt}){
      const waiting=pending.get(receipt);
      invariant(waiting&&id===waiting.id,'No pending cmux request.');
      last=Date.now();
      waiting.done({opened:true,id,time:last});
    },
    async open(id){
      invariant(installed(),'cmux is not installed on this Mac.');
      invariant(typeof id==='string'&&/^[a-z0-9-]{1,48}$/.test(id),'Invalid task ID.');
      invariant(![...pending.values()].some(r=>r.id===id),'This terminal is already opening.');
      const folder=privateDir(join(home,'views'));
      const receipt=randomUUID();
      const cmd=join(folder,'Office-'+id+'-'+receipt.slice(0,8)+'.command');
      const view=join(folder,'view.mjs');
      writePrivate(view,readFileSync(join(root,'bin/view.mjs')));
      const source='#!/bin/zsh\nexec '+[node,view,id,receipt,String(port)].map(quote).join(' ')+'\n';
      writeFileSync(cmd,source,{mode:0o700,flag:'wx'});
      let timer;
      try {
        const seen=new Promise(resolve=>{
          pending.set(receipt,{id,done:resolve});
          timer=setTimeout(()=>resolve({opened:false,id,reason:'cmux did not acknowledge this task. Check for a confirmation in cmux.'}),16000);
        });
        const result=await run('/usr/bin/open',['-b','com.cmuxterm.app',cmd],{env:environment(),timeout:5500});
        invariant(result.code===0,'Could not open cmux.');
        return await seen;
      }finally{
        clearTimeout(timer);
        pending.delete(receipt);
        try{unlinkSync(cmd)}catch{}
      }
    }
  };
}
