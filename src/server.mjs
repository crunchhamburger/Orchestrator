import { installedGravity } from './gravity.mjs';
import { mkdirSync } from 'node:fs';
import { port, home, origin, pilot, invariant } from './paths.mjs';
import { config, identity, serverForPeer } from './link.mjs';
import { pairedSender, hostRoute } from './routes.mjs';
import { Ledger } from './ledger.mjs';
import { Control } from './control.mjs';
import { inspect, airWorker, identityInfo } from './workers.mjs';
import { localServer, responder } from './rpc.mjs';
import { Sessions, browserServer } from './web.mjs';
import { inbox } from './office.mjs';
import { exportState } from './snapshot.mjs';
import { exportModule } from './export.mjs';
import { terminalView } from './terminal.mjs';
import { environment, run } from './process.mjs';
import { selection } from './selection.mjs';
import { onProject,projectOps } from './projects.mjs';
import { groupOperation,runOps } from './runs.mjs';
import { sandboxHealth } from './verify.mjs';
import { discussionTarget } from './brief.mjs';
import { checkoutOps } from './checkouts.mjs';

export async function serve(cfg=config(),info=null,adapters={}) {
  process.umask(0o077);
  mkdirSync(home,{recursive:true,mode:0o700});
  const servers=[];
  const sessions=new Sessions();
  const terminal=terminalView();
  let dispatch,control,db,stopWorker,send,heartbeat,lan,deviceServer,ending=false;
  let publish=pilot?()=>false:inbox();
  const stop=async()=>{
    if(ending)return;
    ending=true;
    clearInterval(heartbeat);
    stopWorker?.();
    const closed=servers.filter(s=>s!==deviceServer).map(s=>new Promise(r=>{s.close(r);s.closeAllConnections?.()}));
    if(lan)closed.push(lan.stop());
    if(control)await control.stop();
    await Promise.all(closed);
    db?.close();
  };
  try {
    const localProjects=selection((input,timeout)=>send(input,timeout));
    const privateCall=input=>{
      if(input.op==='localHealth')return {ready:!!dispatch&&!ending,role:cfg.role,route:lan?.index()??send?.index?.()??null};
      if(input.op==='watchOpened')return terminal.notify(input);
      if(['ticket','pair','signout'].includes(input.op))return sessions.permit(input.op,input.id);
      if(input.op==='quit'){
        setTimeout(()=>stop().catch(()=>{}),120);
        return {ending:true};
      }
      if(input.op==='snapshot'){
        invariant(dispatch,'Service starting.');
        if(cfg.role==='air')return send({op:'snapshot'},25000);
        invariant(!control.engine.running&&!control.engine.probing,'Finish active work first.');
        return exportState(db);
      }
      if(input.op==='transfer'&&cfg.role==='air')return send({op:'bootstrap',data:input.data},20000);
      if(input.op==='fieldResult'&&cfg.role==='air')return send(input.application==='gravity'?installedGravity(input):input,12000);
      invariant(dispatch,'Service starting.');
      if(runOps.includes(input.op))return cfg.role==='air'?send(input):groupOperation(control,input);
      if(['projectPreview','projectStage','projectPatch'].includes(input.op)){
        invariant(cfg.role==='air','Select source files on the paired MacBook Air.');
        return localProjects(input);
      }
      if(['projectFiles','projectStep'].includes(input.op)){
        const q={...input,op:input.op==='projectFiles'?'projectIndex':'projectDraft'};
        return cfg.role==='air'?send(q):onProject(control.engine,q);
      }
      return dispatch(input);
    };
    servers.push(await localServer(privateCall));
    info=info||(pilot?identityInfo():await inspect());
    const linked=cfg.role!=='local';
    const cert=linked?await identity(cfg.role):null;
    let handle;
    if(cfg.role==='air'){
      send=pairedSender(cfg,cert);
      stopWorker=airWorker(send,()=>info,adapters.air);
      handle=async input=>{
        if(input.op==='connections')info=await inspect();
        invariant(!['workerPoll','workerReply','bootstrap','fieldResult','snapshot','runPreview','runOnce',...projectOps,...checkoutOps].includes(input.op),'Restricted device operation.');
        try{return await send(input,input.op==='refresh'?120000:12000)}
        catch(e){if(e.code)throw new Error('M4 host unreachable. Check its power and private network.');throw e}
      };
    }else{
      db=new Ledger();
      control=new Control(db,info,adapters,cfg.role);
      if(!pilot)control.sandbox=await sandboxHealth();
      handle=input=>control.dispatch(input);
      if(cfg.role==='host'){
        deviceServer=serverForPeer(cert,cfg.peer,responder(input=>control.dispatch(input,'peer'),1600000),
          responder(input=>control.dispatch(input,'windows'),110000));
        control.trustDesktop=deviceServer.trustDesktop;
        const paired=db.get('desktop');
        if(paired?.cert&&paired.expires>Date.now())deviceServer.trustDesktop(paired.cert);
        lan=hostRoute(deviceServer,cfg);
        await lan.refresh(true);
        servers.push(deviceServer);
      }
      control.start();
    }
    const extras={inbox:false,cmux:false};
    let syncBusy=false,selected;
    const sync=async()=>{
      if(syncBusy||ending||pilot)return;
      syncBusy=true;
      try{
        if(lan)await lan.refresh();
        if(!ending)extras.inbox=publish(await handle({op:'status'}));
      }catch{extras.inbox=false}
      finally{syncBusy=false}
    };
    dispatch=async input=>{
      if(input.op==='chat'){
        invariant(!pilot&&process.platform==='darwin','Open ChatGPT on this device.');
        const target=await discussionTarget(input,handle);
        const result=await run('/usr/bin/open',['-a','ChatGPT'],{env:environment(),timeout:5500});
        invariant(result.code===0,'Open ChatGPT on this device.');
        // A short-lived local pointer only. It grants no permission to run work,
        // never sends a prompt, and is never attached to a model's input.
        selected=target;
        return {opened:true};
      }
      if(input.op==='exportModule')return exportModule(handle,input.id,input.sha);
      if(input.op==='cmux'){
        invariant(!pilot,'The test server cannot launch native apps.');
        const task=await handle({op:'task',id:input.id});
        return terminal.open(task.id);
      }
      const result=await handle(input);
      if(input.op==='status'){
        if(selected&&(Date.now()-selected.at>30*60000||selected.project&&!result.projects?.some(
          p=>p.project===selected.project&&p.revision===selected.revision)))selected=undefined;
        const preview=cfg.role==='air'?localProjects.preview(result.projects||[]):undefined;
        return {...result,client:{...extras,cmux:terminal.status,role:cfg.role,name:info.name,selected,preview}};
      }
      return result;
    };
    servers.push(await browserServer(dispatch,sessions,port,{atlasDefault:cfg.role==='host'||cfg.role==='air'}));
    heartbeat=setInterval(sync,6500);sync();
    console.log('Orchestrator is running on '+info.name+' · '+info.cpu+' · '+info.ram+' GB');
    console.log('Local console  '+origin);
    console.log('Claude Max '+(info.claude?'connected':'unavailable')+'   ChatGPT '+(info.review?'connected':'unavailable')+'   Gemini '+(info.gemini?'connected':'unavailable'));
    if(cfg.role==='host'){
      console.log('Private host  '+deviceServer.address().address+'  port '+cfg.port);
      console.log('Public certificate fingerprint');
      console.log(cert.fingerprint.match(/.{8}/g).join(' '));
    }
    return {stop,control,servers};
  } catch(e){await stop();throw e}
}
if(import.meta.main){
  const app=await serve();
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.stop().catch(()=>{process.exitCode=1}));
}
