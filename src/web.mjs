import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { listen, json, body, errorText } from './rpc.mjs';
import { root, home, port, invariant } from './paths.mjs';
import { writePrivate } from './link.mjs';
import { officeSpace, inboxKey } from './space.mjs';
import { isOfficePage, officePath } from './officeLinks.mjs';
import { readFleet } from './fleet.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('base64url');
const cookie=(req,key)=>(req.headers.cookie||'').split('; ').find(s=>s.startsWith(key+'='))?.slice(key.length+1);
const make=(k,v,age)=>k+'='+v+'; Max-Age='+age+'; Path=/; HttpOnly; SameSite=Strict';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};

export class Sessions {
  constructor(base=home) {
    this.path=join(base,'browser-sessions.json');
    this.clients=existsSync(this.path)?JSON.parse(readFileSync(this.path,'utf8')):[];
    this.nonces=new Map();
    this.waiting=new Map();
    this.short=new Map();
  }
  sweep(){
    const now=Date.now();
    this.clients=this.clients.filter(s=>s.expires>now);
    for(const map of [this.nonces,this.waiting,this.short])for(const [k,v] of map)if(v.expires<=now)map.delete(k);
  }
  permit(op,id) {
    this.sweep();
    if(op==='ticket') {
      const code=token();
      this.nonces.set(hash(code),{expires:Date.now()+60000,short:id==='check'});
      return {ticket:code};
    }
    if(op==='pair'){
      const entry=this.waiting.get(id);
      invariant(entry,'Open the dashboard first and check the pairing code.');
      entry.allowed=true;
      return {paired:id};
    }
    if(op==='signout'){
      this.clients=[];this.waiting.clear();this.nonces.clear();this.short.clear();writePrivate(this.path,'[]');
      return {closed:true};
    }
    throw new Error('Unknown session operation.');
  }
  authenticated(req){
    const v=cookie(req,'office');
    return v&&(this.short.get(hash(v))?.expires>Date.now()||this.clients.some(s=>s.expires>Date.now()&&s.hash===hash(v)));
  }
  login(input,req,res){
    this.sweep();
    if(this.authenticated(req)&&!input.ticket)return json(res,200,{ready:true});
    if(input.ticket) {
      const key=typeof input.ticket==='string'&&hash(input.ticket);
      const item=this.nonces.get(key);
      invariant(item&&this.nonces.delete(key),'The link expired. Open Orchestrator again.');
      if(item.short){
        const proof=token();
        this.short.set(hash(proof),{expires:Date.now()+180000});
        res.setHeader('Set-Cookie',make('office',proof,180));
        return json(res,200,{ready:true});
      }
    }else{
      const session=cookie(req,'pending');
      const found=session&&[...this.waiting.entries()].find(([_,v])=>v.hash===hash(session));
      if(!found){
        invariant(this.waiting.size<20,'Close unused windows and try again in a few minutes.');
        const cookieKey=token(),code=randomBytes(5).toString('hex');
        this.waiting.set(code,{hash:hash(cookieKey),expires:Date.now()+300000});
        res.setHeader('Set-Cookie',make('pending',cookieKey,300));
        return json(res,200,{ready:false,code});
      }
      if(!found[1].allowed)return json(res,200,{ready:false,code:found[0]});
      this.waiting.delete(found[0]);
    }
    const proof=token();
    this.clients.push({hash:hash(proof),expires:Date.now()+30*86400000});
    this.clients=this.clients.slice(-8);
    writePrivate(this.path,JSON.stringify(this.clients));
    res.setHeader('Set-Cookie',[make('office',proof,30*86400),make('pending','',0)]);
    return json(res,200,{ready:true});
  }
}
export async function browserServer(dispatch,sessions,bind=port,options={}) {
  const space=officeSpace(options.officeDir,options);
  // The standalone Fleet launcher shares these handlers, never the full console
  // or its pairing, file, review, approval and dispatch endpoints.
  const viewer=options.fleetOnly;
  const viewerAssets=new Set(['/fleet','/mark.svg','/ui.js','/src/usage.mjs','/src/officeLinks.mjs',
    '/funnel-display.woff2','/funnel-sans.woff2','/dm-mono.woff2']);
  const server=createServer({requestTimeout:12000,headersTimeout:6000},async(req,res)=>{
    res.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'");
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cache-Control','no-store');
    const host='127.0.0.1:'+server.address().port;
    if(req.headers.host!==host)return json(res,403,{error:'Unexpected host.'});
    try {
      if(viewer&&!(req.method==='GET'&&(viewerAssets.has(req.url)||/^\/fleet[a-z]*\.(css|js|svg)$/.test(req.url)||req.url==='/api/state')||
        req.method==='POST'&&req.url==='/api'))return json(res,404,{error:'Unavailable.'});
      if(req.method==='POST'&&['/api','/connect'].includes(req.url)){
        if(req.headers.origin!=='http://'+host)return json(res,403,{error:'Unexpected origin.'});
        const q=await body(req);
        if(req.url==='/connect'){
          if(space)res.setHeader('X-Office-View','space');
          return sessions.login(q,req,res);
        }
        if(!sessions.authenticated(req))return json(res,401,{error:'Please pair this browser.'});
        const temporary=!viewer&&sessions.short.has(hash(cookie(req,'office')));
        if(q.op==='fleet'){
          const value=await readFleet(dispatch,q.id);
          if(q.id===undefined)Object.assign(value,{cmux:!temporary&&value.cmux,local:!!space&&!temporary,office:viewer||''});
          return json(res,200,{value});
        }
        if(viewer){
          if(q.op!=='cmux'||!officePath('task',q.id))return json(res,403,{error:'Fleet is read only.'});
          return json(res,200,{value:await dispatch({op:'cmux',id:q.id})});
        }
        if(q.op==='goal')return json(res,403,{error:'Set the goal in your conversation with ChatGPT.'});
        if(['runPreview','runOnce'].includes(q.op))return json(res,403,{error:'Approve a group through ChatGPT.'});
        if(typeof q.op==='string'&&q.op.startsWith('project'))return json(res,403,{error:'Handle file transfers in your conversation with ChatGPT.'});
        if(temporary&&!['status','task','history','file','find','plan','ping','checkStaged'].includes(q.op))
          return json(res,403,{error:'This test session is read only.'});
        const value=await dispatch(q);
        if(space&&q.op==='status')return json(res,200,{value:{...value,jobs:value.jobs.map(j=>({...j,inbox:inboxKey(j.id)}))}});
        return json(res,200,{value:value??null});
      }
      if(req.method==='GET'&&req.url==='/healthz')return json(res,200,{ok:true});
      if(req.method==='GET'&&['/src/usage.mjs','/src/officeLinks.mjs'].includes(req.url)){
        res.writeHead(200,{'Content-Type':types['.js']});
        return res.end(readFileSync(join(root,req.url.slice(1))));
      }
      if(space){
        const authorized=!!sessions.authenticated(req);
        const temporary=authorized&&!viewer&&sessions.short.has(hash(cookie(req,'office')));
        if(await space.serve(req,res,{authorized,temporary,origin:'http://'+host}))return;
      }
      const path=['/fleet','/fleet.html'].includes(req.url)?(viewer||sessions.authenticated(req)?'fleet.html':'index.html'):
        isOfficePage(req.url)||['/console','/console?view=devices'].includes(req.url)?'index.html':req.url.slice(1);
      if(req.method!=='GET'||!/^[a-zA-Z0-9_-]+\.(html|css|js|svg|woff2|png)$/.test(path))return json(res,404,{error:'Unavailable.'});
      const file=join(root,'web',path);
      if(!existsSync(file))return json(res,404,{error:'Unavailable.'});
      res.writeHead(200,{'Content-Type':types[extname(path)]});
      res.end(readFileSync(file));
    } catch(e){json(res,400,{error:errorText(e)})}
  });
  if(space)server.once('close',space.stop);
  return listen(server,bind,'127.0.0.1');
}
