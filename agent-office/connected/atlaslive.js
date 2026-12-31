import { validCircuitId } from './circuitdata.js';
import { atlasProjects, selectedTask, workspace } from './atlasmodel.js';

export async function api(op,params={},signal){
  const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({op,...params}),credentials:'same-origin',cache:'no-store',
    signal:signal||AbortSignal.timeout(19000)});
  if(response.status===401)throw Error('pair');
  if(!response.ok)throw Error('unavailable');
  const data=await response.json();
  if(!Object.hasOwn(data,'value'))throw Error('unavailable');
  return data.value;
}
// A successful HTTP response only means the launcher answered. cmux must
// acknowledge this exact task from inside the newly opened workspace.
export function confirmedHandoff(op,id,result){
  if(!validCircuitId(id)||result?.opened!==true)return false;
  return op==='chat'||(op==='cmux'&&result.id===id);
}
const watch=new Set(['writing','reviewing','checking','queued','researching','discussing']);
const panelKinds=new Set(['room','video','research','handoff','replay','advice']);
export function choices(info){
  const menu=atlasProjects(info);
  const pending=new Set((info.goals||[]).filter(g=>g.devicePending).map(g=>g.taskIds.at(-1)));
  for(const p of menu)for(const t of p.tasks)if(pending.has(t.id))t.status='device pending';
  for(const j of info.jobs){
    if(!panelKinds.has(j.kind)||!validCircuitId(j.id))continue;
    let project=menu.find(p=>p.name===j.project);
    if(!project){project={name:j.project,tasks:[]};menu.push(project)}
    project.tasks.push({id:j.id,name:j.title,status:j.status,active:watch.has(j.status),updated:j.updated,
      href:'/office?'+(j.kind==='room'?'ideas':'evidence')+'='+j.id});
  }
  return menu;
}
async function readDiscussion(room,read){
  if(!room||room.integrity===false||room.status!=='reported')return [];
  return Promise.all(['idea','counterpoint','discussion'].map(async suffix=>{
    const name=room.attempt+'-'+suffix+'.txt';
    const record=room.files?.find(f=>f.name===name&&f.intact);
    if(!record)return;
    // No prompts, raw source, terminal transcripts, or unrelated attachments.
    const part=await read('file',{id:room.id,name}).catch(()=>null);
    if(!part||part.name!==name||part.sha!==record.sha||typeof part.text!=='string')return;
    return {revision:part.sha.slice(0,8),text:part.text.trim().slice(0,1600)};
  }));
}
export function liveWorkspace({render,fail,busy,request=api}){
  let selected=new URL(location.href).searchParams.get('atlas');
  let timer,controller,lastKey,record,roomCache,stale=true,paused=false;
  const later=ms=>{
    clearTimeout(timer);
    if(!document.hidden&&!paused)timer=setTimeout(()=>refresh(),ms);
  };
  async function refresh(force=false){
    clearTimeout(timer);
    if(paused||!force&&document.hidden)return;
    if(controller&&!force)return;
    controller?.abort();
    const current=controller=new AbortController();
    const timeout=setTimeout(()=>current.abort(),19000);
    const get=(op,params)=>request(op,params,current.signal);
    let delay=8500;
    try{
      const info=await get('status');
      if(controller!==current)return;
      if(!Array.isArray(info?.jobs)||!info.devices||!Number.isSafeInteger(info.at))throw Error('unavailable');
      const menu=choices(info),ongoing=info.jobs.some(j=>watch.has(j.status));
      if(ongoing)delay=1650;
      const selection=selectedTask(info,selected);
      const {job,goal,room}=selection;
      if(!job){
        stale=false;record=lastKey=undefined;
        render({menu,info,missing:selected||null});return;
      }
      const key=JSON.stringify([job,room,goal?.status,goal?.id,goal?.requiresDevice,goal?.accounting,info.devices.providers,
        info.devices.host?.build,info.devices.air?.build,info.sandbox?.pass,info.client?.cmux,info.client?.role,
        menu.map(p=>p.tasks.map(t=>[t.id,t.updated,t.status]))]);
      if(!force&&lastKey===key&&!stale&&record){
        render({menu,info,model:record,unchanged:true});return;
      }
      const roomKey=room&&JSON.stringify([room.id,room.updated,room.integrity,room.gates]);
      async function getRoom(){
        if(!room)return {};
        if(!force&&roomCache?.key===roomKey)return roomCache;
        const detail=await get('task',{id:room.id});
        const texts=await readDiscussion(detail,get);
        return {key:roomKey,detail,texts};
      }
      const [detail,talk]=await Promise.all([get('task',{id:job.id}),getRoom()]);
      if(controller!==current)return;
      const model=workspace(info,detail,talk.detail,talk.texts);
      if(model.m.id!==job.id)throw Error('mismatch');
      // Do not interrupt a pointer gesture. A receipt invalidation still wins.
      if(!model.changed&&busy()&&record){delay=240;return}
      render({menu,info,model});
      lastKey=key;roomCache=talk;record=model;stale=false;
    }catch(e){
      if(controller!==current)return;
      if(e.message==='This run changed while loading.'){delay=160;return}
      stale=true;
      fail(e.message==='pair',!!record);
      delay=4600;
    }finally{
      clearTimeout(timeout);
      if(controller===current){controller=null;later(delay)}
    }
  }
  function select(id,fromHistory=false){
    if(id!==null&&!validCircuitId(id))return;
    selected=id;
    if(!fromHistory){
      const path=id?'/office?atlas='+id:'/office?view=atlas';
      if(location.pathname+location.search!==path)window.history.pushState(null,'',path);
    }
    refresh(true);
  }
  function pause(value){
    paused=value;clearTimeout(timer);controller?.abort();controller=null;
    if(!value)refresh(true);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(timer);else refresh(true)});
  window.addEventListener('pageshow',event=>{if(event.persisted)refresh(true)});
  return {refresh,select,pause};
}
