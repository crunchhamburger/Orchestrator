import { clean,invariant } from './paths.mjs';

export function pullWorker(send,info,adapters,onState=()=>{}) {
  let task=null,busy=false,offlineSince=0,closed=false,online=false;
  async function work(packet) {
    invariant(packet&&Object.hasOwn(adapters,packet.who)&&typeof packet.input==='string'&&packet.input.length<=100000,'Invalid task envelope.');
    const ctrl=new AbortController();
    task={id:packet.id,ctrl};
    const output={op:'workerReply',id:packet.id};
    try{output.result=await adapters[packet.who](packet.input,ctrl.signal)}
    catch(e){output.error=clean(e.message,400)}
    try{if(!closed)await send(output,10000)}finally{task=null}
  }
  async function poll() {
    if(busy||closed)return;
    busy=true;
    try {
      const r=await send({op:'workerPoll',info:info(),active:task?.id},4800);
      if(closed)return;
      if(offlineSince!==0||!online)onState(true);
      online=true;offlineSince=0;
      if(r.abort)task?.ctrl.abort();
      if(r.packet&&!task)work(r.packet).catch(()=>{});
    }catch{
      if(online||!offlineSince)onState(false);
      online=false;offlineSince ||= Date.now();
      if(Date.now()-offlineSince>10000)task?.ctrl.abort();
    }finally{busy=false}
  }
  const timer=setInterval(poll,2600);
  poll();
  return ()=>{closed=true;clearInterval(timer);task?.ctrl.abort()};
}
