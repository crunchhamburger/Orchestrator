import { createServer, request } from 'node:http';
import { request as secureRequest } from 'node:https';
import { lstatSync, chmodSync, unlinkSync, existsSync } from 'node:fs';
import { clean, invariant, socket } from './paths.mjs';

export async function body(req,maxBytes=100000) {
  invariant(/^application\/json(\s*;|$)/i.test(req.headers['content-type']||''),'Expected JSON.');
  let len=0;
  const items=[];
  for await (const bytes of req){
    len+=bytes.length;
    invariant(len<=maxBytes,'Request is too large.');
    items.push(bytes);
  }
  const data=JSON.parse(Buffer.concat(items).toString());
  invariant(data&&typeof data==='object'&&!Array.isArray(data),'Invalid request.');
  return data;
}
export function json(res,code,result) {
  if(res.destroyed||res.writableEnded)return;
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(result));
}
export const errorText = e => e?.code?.startsWith?.('E') ? 'A local resource is unavailable ('+e.code+').' :
  e instanceof SyntaxError?'Invalid JSON.':clean(e.message,500);
export const responder=(dispatch,maxBytes)=>async(req,res)=>{
  try{
    if(req.url!=='/rpc'||req.method!=='POST'||req.headers.origin)return json(res,403,{error:'Private service.'});
    const payload=await body(req,maxBytes);
    json(res,200,{ok:true,value:await dispatch(payload)??null});
  }catch(e){json(res,400,{error:errorText(e)})}
};
export function call(input,options={socketPath:socket},timeout=12000) {
  return new Promise((resolve,reject)=>{
    invariant(options&&typeof options==='object'&&(options.socketPath||
      options.host&&options.port&&options.ca&&options.rejectUnauthorized===true),'A local socket or configured peer is required.');
    const data=Buffer.from(JSON.stringify(input));
    const send=options.socketPath?request:secureRequest;
    const req=send({...options,path:'/rpc',method:'POST',headers:{'Content-Type':'application/json','Content-Length':data.length},
      signal:AbortSignal.timeout(timeout)},res=>{
      let size=0;
      const payload=[];
      res.on('data',bytes=>{
        size+=bytes.length;
        if(size>4*1024*1024)return req.destroy(new Error('Response too large.'));
        payload.push(bytes);
      });
      res.on('error',reject);
      res.on('end',()=>{
        try {
          const result=JSON.parse(Buffer.concat(payload));
          if(res.statusCode!==200||!result.ok)throw new Error(result.error||'Invalid host response.');
          resolve(result.value);
        } catch(e){reject(e)}
      });
    });
    req.on('error',reject);
    req.end(data);
  });
}
export function listen(server,...args) {
  return new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(...args,()=>{server.off('error',reject);resolve(server)});
  });
}
export async function localServer(dispatch,path=socket) {
  invariant(Buffer.byteLength(path)<103,'The private socket path is too long.');
  if(existsSync(path)) {
    const stat=lstatSync(path);
    invariant(stat.isSocket()&&stat.uid===process.getuid(),'Unexpected file at the control socket path.');
    try {
      await call({op:'ping'},{socketPath:path},1500);
      throw new Error('Orchestrator is already running.');
    }catch(e) {
      invariant(e.code==='ECONNREFUSED','A service is already using the control socket.');
      unlinkSync(path);
    }
  }
  const server=await listen(createServer(responder(dispatch)),path);
  chmodSync(path,0o600);
  return server;
}
