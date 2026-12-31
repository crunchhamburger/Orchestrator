const shapes={
  panel:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 4v16',
  inspector:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm10 0v16',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',search:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15 15l5.5 5.5',
  boxes:'m12 2 5 2.8v5.6l-5 2.8-5-2.8V4.8l5-2.8Zm-5 2.8 5 2.8 5-2.8M12 7.6v5.6M7 10.4 2 13.2v5.6l5 2.8 5-2.8v-5.6M2 13.2 7 16l5-2.8m-5 2.8v5.6m5-2.8 5 2.8 5-2.8v-5.6l-5-2.8m-5 2.8 5 2.8 5-2.8M17 16v5.6',
  layers:'M12 3 2 8l10 5 10-5-10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5',
  gauge:'M4 18a9 9 0 1 1 16 0H4Zm8-5 4-5M7 10 6 9m6-2V6m6 4 1-1',
  server:'M5 4h14a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 9h14a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Zm2-5.5h1m-1 9h1',
  right:'m9 6 6 6-6 6', up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',arrow:'M4 12h15m-6-6 6 6-6 6',
  pause:'M8 5v14M16 5v14',play:'m6 4 13 8-13 8V4Z',stop:'M5 5h14v14H5Z',close:'M5 5l14 14M5 19 19 5',
  theme:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 3v18m3-17v16m3-14v12',
  branch:'M9 3h6v5H9ZM3 16h6v5H3Zm12 0h6v5h-6ZM12 8v4m-6 4v-4h12v4',
  list:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
  fit:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M9 12h6m-3-3v6',
  check:'m5 12 4 4L19 6',verified:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12l3 3 5-6',
  blocked:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v6m0 3.5h.01',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  pending:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',
  report:'M6 3h8l4 4v14H6V3Zm8 0v5h4m-9 4h6m-6 4h5',
  code:'m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  file:'M6 3h8l5 5v13H6V3Zm8 0v6h5',
  terminal:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm2 5 3 3-3 3m6 0h4',
  message:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3v-3a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2Zm2 5h10m-10 4h7',
  route:'m12 3 9 5v9l-9 5-9-5V8l9-5ZM3 8l9 5 9-5m-9 5v9M7.5 5.5l9 5v5l-4.5 2.4-4.5-2.4v-5l9-5',
  review:'m12 2 8 3v6c0 5-3.2 8.6-8 11-4.8-2.4-8-6-8-11V5l8-3Zm-4 9 3 3 5-5',
  sandbox:'M9 3h6m-5 0v7L4 19a1.2 1.2 0 0 0 1.1 1.7h13.8A1.2 1.2 0 0 0 20 19l-6-9V3m-7 12h10',
  gemini:'M12 2q0 10 10 10-10 0-10 10 0-10-10-10 10 0 10-10Z',
  chip:'M6 6h12v12H6ZM9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3m-11-5h4v4h-4Z',
  pc:'M5 4h14a2 2 0 0 1 2 2v10H3V6a2 2 0 0 1 2-2Zm7 12v4m-4 0h8',
  laptop:'M4 6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v10H4ZM4 16l-2 3h20l-2-3',
  refresh:'M20 10a8 8 0 0 0-14.5-3L4 9m0-5v5h5m-5 5a8 8 0 0 0 14.5 3L20 15m0 5v-5h-5',
  copy:'M8 9a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1ZM4 15V5a1 1 0 0 1 1-1h10',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-1a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v1',
  folder:'M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z',
  archive:'M3 4h18v4H3Zm2 4v12h14V8m-10 4h6',
  external:'M14 4h6v6m0-6L10 14m0-9H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5'
};
export const el=id=>document.getElementById(id);
export const icon=(name,size=17)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+(shapes[name]||shapes.pending)+'"/></svg>';
export const esc=value=>String(value??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
export const labels={draft:'Draft',queued:'Queued',writing:'Writing',reviewing:'Reviewing',checking:'Testing',researching:'Researching',discussing:'Discussing',
  verified:'Verified',reported:'Reported',blocked:'Blocked',paused:'Paused',stopped:'Stopped',awaiting_test:'Needs testing',superseded:'Replaced',needs_brief:'Revise brief'};
export const kinds={code:'Code proposal',module:'Testable module',room:'Agent Room',advice:'Local advice',replay:'Regression test',research:'Research',video:'YouTube analysis',scope:'Module',pacing:'Module',handoff:'Source handoff'};
export const author={claude:'Claude Code',gpt:'GPT review',qwen:'Qwen4',gemini:'Gemini',local:'Sandbox',external:'Shared report'};
export const active=['writing','reviewing','researching','discussing','checking','queued'];
export const attention=['blocked','paused','awaiting_test','draft','needs_brief'];
export const count=n=>Number.isFinite(n)?n.toLocaleString('en-US'):'Unknown';
export const percent=n=>Number.isFinite(n)?Math.round(n*100)+'%':'Unknown';
export const time=t=>new Date(t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
export const stamp=t=>t?new Date(t).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Unknown';
export const ago=(ms,now=Date.now())=>{
  const s=Math.max(0,(now-ms)/1000);
  return s<60?'Just now':s<3600?Math.floor(s/60)+'m ago':s<86400?Math.floor(s/3600)+'h ago':Math.floor(s/86400)+'d ago';
};
export const duration=n=>n>60000?(n/60000).toFixed(1)+' min':Math.max(.1,n/1000).toFixed(1)+'s';
export { solve as tokens } from '../src/usage.mjs';
export const tone=s=>active.includes(s)?'active':s;
export const symbol=s=>({reported:'report',verified:'verified',awaiting_test:'clock',blocked:'blocked',stopped:'stop',paused:'pause',superseded:'archive',needs_brief:'blocked'})[s]||(active.includes(s)?'clock':'pending');
export const state=s=>'<span class="state '+tone(s)+'">'+icon(symbol(s),15)+esc(labels[s]||s)+'</span>';
export function button(action,label,glyph='',style='plain',data=''){
  return '<button class="'+style+'" type="button" data-action="'+action+'" '+data+'>'+(glyph?icon(glyph):'')+esc(label)+'</button>';
}
export const line=(label,value)=>'<div class="kv"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
export const note=s=>'<p class="note">'+esc(s)+'</p>';
export const block=(title,html)=>'<section class="block"><h3>'+esc(title)+'</h3>'+html+'</section>';
export function update(node,html) {
  if(node._html===html)return;
  const old=node.contains(document.activeElement)?document.activeElement:null;
  const key=old?.dataset.id||old?.dataset.action||old?.dataset.node;
  node.innerHTML=html;node._html=html;
  if(key)[...node.querySelectorAll('button')].find(b=>[b.dataset.id,b.dataset.node,b.dataset.action].includes(key))?.focus({preventScroll:true});
}
export const current=(r,at)=>!r.revoked&&(!r.expiresAt||r.expiresAt>at);
export function displayEvidence(name){
  const label=name.replace(/^\d+-/,'');
  if(/^device-[a-f0-9]+\.json$/.test(label))return 'Device check';
  const file=({'source.mjs':'Source code','brief.json':'Worker brief','review.json':'Independent review','sandbox.json':'Sandbox results',
    'proposal.txt':'Proposed change','findings.txt':'Findings','replay.json':'Regression tests','discussion.txt':'Discussion','source.txt':'Source report',
    'idea.txt':'First idea','counterpoint.txt':'Counterpoint','transcript-notes.txt':'Transcript notes','direct-check.txt':'Access check',
    'baseline-failure.txt':'Original failure','original.mjs':'Original module','baseline.json':'Reproduction','resume.json':'Retry scope'})[label]||label;
  return file;
}
