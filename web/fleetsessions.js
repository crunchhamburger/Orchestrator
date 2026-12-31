// Session records come from this Mac's reader. Never send them to a worker.
const list=value=>Array.isArray(value)?value:[];
const valid=id=>typeof id==='string'&&/^[a-f0-9]{12}$/.test(id);
const time=t=>Number.isSafeInteger(t)&&t>0&&t<8640000000000000?t:0;
const text=s=>typeof s==='string'?s.trim():'';
const providers={codex:'Codex',claude:'Claude Code',other:'Inbox'};

function session(row,root,parent){
  const kind=Object.hasOwn(providers,root.kind)?root.kind:'other';
  const own=row===root?row.self||row:row;
  const status=own.status||row.status||'quiet';
  const role=text(row.job)||'helper';
  const name=parent?role[0].toUpperCase()+role.slice(1):text(root.name)||providers[kind];
  // The reader sends newest first. Keep the original order for simultaneous events.
  const events=list(row.log).filter(e=>time(e?.t)).reverse().map(e=>{
    const outcome=text(e.result)||(e.ok===false?'failed':'');
    return {at:e.t,actor:text(e.kind)||'event',note:[text(e.text),outcome].filter(Boolean).join(' · ')};
  }).sort((a,b)=>a.at-b.at);
  const {says,does}=row.doing||{};
  const why=status===row.status?text(row.why):'';
  const reason=(status==='needs'&&why)||(does?.running&&text(does.text))||text(says?.text)||
    why||events.at(-1)?.note||text(does?.text);
  return {id:row.id,parent,project:text(root.project)||'No folder',title:text(row.task)||name,
    provider:providers[kind],name,status,updated:time(own.last)||events.at(-1)?.at||time(row.last),
    started:time(own.first)||time(row.first),reason,events,kind};
}

export function sessionNodes(state,jobs=[]){
  // Reserve root IDs first so a malformed helper can't displace another team.
  const used=new Set(list(jobs).map(job=>job?.inbox));
  const take=row=>{
    if(!valid(row?.id)||used.has(row.id))return false;
    used.add(row.id);
    return true;
  };
  return list(state?.agents).filter(take).flatMap(root=>{
    const helpers=list(root.helpers).filter(take);
    const parents=new Map(helpers.map(h=>[h.id,h.up]));
    // Resolve forward references within this team. Break a loop or missing link
    // at its last edge, keeping the rest of the helper chain intact.
    const done=new Set();
    for(const helper of helpers){
      const path=new Set();
      let id=helper.id;
      while(!done.has(id)){
        path.add(id);
        const up=parents.get(id);
        if(!parents.has(up)||path.has(up)){parents.set(id,root.id);break}
        id=up;
      }
      for(const key of path)done.add(key);
    }
    return [session(root,root,null),...helpers.map(h=>session(h,root,parents.get(h.id)))];
  });
}
