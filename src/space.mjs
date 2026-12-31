import { createHash } from 'node:crypto';
import { join, extname } from 'node:path';
import { homedir } from 'node:os';
import { existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { node, root, invariant } from './paths.mjs';
import { environment } from './process.mjs';
import { json } from './rpc.mjs';
import { atlasFiles } from './atlas.mjs';
import { circuitFiles } from './circuit.mjs';
import { isOfficePage,officeTarget } from './officeLinks.mjs';

const connectedAssets=new Set(['desk.css','desk.js','assignments.js',...[...atlasFiles,...circuitFiles].filter(name=>!name.endsWith('.html'))]);

const apiPaths=new Set(['/api/state','/api/health']);
const writes=new Set(['/api/review']);
const shot=/^\/api\/shot\?id=[a-f0-9]{12}(?:&t=\d{1,16})?$/;
const allowedTypes=new Set(['application/json','application/json; charset=utf-8','text/plain','text/plain; charset=utf-8','image/jpeg','image/png','image/webp']);
const empty=()=>({now:Date.now(),readAt:Date.now(),readTo:Date.now(),sources:[],agents:[],series:[],places:[],shared:[],goals:[],hidden:0,queueOnly:true});
const type={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const indexOf=file=>{
  const source=readFileSync(file,'utf8');
  const styles=source.match(/<style>([\s\S]*?)<\/style>/);
  invariant(styles&&source.includes('src="live.js"'),'Original Office assets are incomplete.');
  const html=source.replace(styles[0],'<link rel="stylesheet" href="/space/original.css"><link rel="stylesheet" href="/space/desk.css"><link rel="icon" href="/mark.svg">')
    .replace('<script src="live.js" defer>', '<script src="desk.js" defer></script><script src="live.js" defer>')
    .replace(/<script src="([a-z]+\.js)"/g,'<script src="/space/$1"');
  return {html,styles:styles[1]};
};
export function inboxKey(id){
  return createHash('sha256').update(join(homedir(),'.agent-office','inbox','orchestrator-'+id+'.jsonl')).digest('hex').slice(0,12);
}

// Use the same local pipe as the original Mac app, never send session logs over the LAN.
export function localReader(folder,opts={}) {
  let processInfo,counter=0,sleepTimer;
  const pending=new Map();
  function retire(child){
    if(!child||child!==processInfo)return;
    processInfo=null;
    clearTimeout(sleepTimer);
    for(const {reject,timer} of pending.values()){clearTimeout(timer);reject(new Error('Session reader closed.'))}
    pending.clear();
    child.stdin.end();
    if(child.exitCode===null)child.kill('SIGTERM');
  }
  function launch(){
    const child=spawn(node,[join(folder,'server.mjs'),'--app'],{cwd:folder,env:opts.env||environment(),stdio:['pipe','pipe','ignore']});
    processInfo=child;
    const ended=()=>retire(child);
    child.on('error',ended);child.once('close',ended);child.stdin.on('error',ended);child.stdout.on('error',ended);
    const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
    lines.on('line',raw=>{
      if(child!==processInfo)return;
      try{
        const answer=JSON.parse(raw);
        const entry=pending.get(answer.id);
        if(!entry)return;
        const mime=answer.headers['content-type'];
        invariant(allowedTypes.has(mime)&&Number.isInteger(answer.status)&&answer.status>=200&&answer.status<600,'Invalid session response.');
        const bytes=Buffer.from(answer.body,'base64');
        clearTimeout(entry.timer);pending.delete(answer.id);
        entry.resolve({type:mime,status:answer.status,bytes});
      }catch{ended()}
    });
  }
  return {
    stop:()=>retire(processInfo),
    read(method,path,body=''){
      invariant(method==='GET'&&(apiPaths.has(path)||shot.test(path))||method==='POST'&&writes.has(path),'Unknown local reader operation.');
      invariant(typeof body==='string'&&body.length<=2000,'Invalid reader request.');
      invariant(pending.size<16,'The local session reader is busy.');
      if(!processInfo)launch();
      const id=++counter,child=processInfo;
      clearTimeout(sleepTimer);sleepTimer=setTimeout(()=>retire(child),180000);sleepTimer.unref();
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Reading local sessions timed out.'))},8500);
        pending.set(id,{resolve,reject,timer});
        child.stdin.write(JSON.stringify({id,method,path,body})+'\n');
      });
    }
  };
}

export function officeSpace(folder=join(root,'space'),opts={}){
  if(!existsSync(join(folder,'connected/desk.js')))return null;
  const dir=join(folder,'public');
  const {html,styles}=indexOf(join(dir,'index.html'));
  const reader=localReader(folder,opts);
  const serve=async(req,res,{authorized,temporary,origin})=>{
    const path=req.url;
    if(req.method==='GET'&&isOfficePage(path)){
      if(!authorized){res.setHeader('X-Office-View','space');return false}
      const target=officeTarget(path);
      const isMap=target?.type==='circuit'||target?.type==='view'&&target.value==='circuit';
      const atlas=target?.type==='atlas'||target?.type==='view'&&target.value==='atlas'||!target&&opts.atlasDefault;
      const content=atlas||isMap?readFileSync(join(folder,atlas?'connected/atlas.html':'connected/circuit.html')):html;
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      res.end(content);return true;
    }
    if(req.method==='GET'&&/^\/space\/[a-z]+\.(js|css)$/.test(path)){
      if(!authorized){json(res,401,{error:'Pair this browser.'});return true}
      const asset=path.slice(7);
      const source=connectedAssets.has(asset)?join(folder,'connected'):dir;
      if(asset!=='original.css'&&!existsSync(join(source,asset))){json(res,404,{error:'Missing asset.'});return true}
      res.writeHead(200,{'Content-Type':type[extname(path)]});
      res.end(asset==='original.css'?styles:readFileSync(join(source,asset)));return true;
    }
    const write=req.method==='POST'&&writes.has(path);
    if(!write&&!(req.method==='GET'&&(apiPaths.has(path)||shot.test(path))))return false;
    if(!authorized){json(res,401,{error:'Pair this browser.'});return true}
    if(temporary){
      if(path==='/api/state')json(res,200,empty());
      else json(res,403,{error:'Test sessions cannot access local records.'});
      return true;
    }
    if(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site'])||
        write&&(req.headers.origin!==origin||req.headers['x-office']!=='1')){
      json(res,403,{error:'Local Office only.'});return true;
    }
    let raw='';
    if(write){req.setEncoding('utf8');for await(const chunk of req){raw+=chunk;invariant(raw.length<=2000,'Request too large.')}}
    try{
      const r=await reader.read(req.method,path,raw);
      res.writeHead(r.status,{'Content-Type':r.type});res.end(r.bytes);
    }catch(e){
      if(path==='/api/state')json(res,200,{...empty(),trouble:'Local sessions are unavailable. The task queue is shown separately.'});
      else throw e;
    }
    return true;
  };
  return {serve,stop:reader.stop};
}
