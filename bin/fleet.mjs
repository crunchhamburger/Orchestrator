// Run the viewer against an existing Office without switching either paired build.
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { home, origin, invariant } from '../src/paths.mjs';
import { run } from '../src/process.mjs';
import { call } from '../src/rpc.mjs';
import { browserServer } from '../src/web.mjs';

export async function fleetViewer({officeDir=join(home,'active','space'),dispatch=call,env}={}){
  const key=randomBytes(32).toString('base64url');
  let idle;
  const sessions={
    authenticated(req){
      if(req.headers['x-fleet-key']!==key)return false;
      idle.refresh();
      return true;
    }
  };
  const server=await browserServer(q=>dispatch(q,undefined,q.op==='cmux'?30000:16000),
    sessions,0,{officeDir,env,fleetOnly:origin});
  idle=setTimeout(()=>server.close(),15*60000);
  server.once('close',()=>clearTimeout(idle));
  return {server,url:'http://127.0.0.1:'+server.address().port+'/fleet#viewer='+key};
}

if(import.meta.main){
  process.umask(0o077);
  const {server,url}=await fleetViewer();
  try{
    const result=await run('/usr/bin/open',[url],{timeout:6500});
    invariant(result.code===0,'Could not open the Fleet viewer.');
    console.log('Fleet is open. Close this window to stop the viewer. Agent Office will keep running.');
    for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.once(signal,()=>server.close());
  }catch(e){server.close();throw e}
}
