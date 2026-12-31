// Shared by the local server, the ChatGPT connector and the original Office.
// Only saved records and inspection panels can be addressed. Never include a
// prompt, approval, source path, credential or action in a link.
const records=new Set(['task','activity','evidence','ideas','circuit','atlas']);
const views=new Set(['goals','room','team','settings','claude','gemini','review','qwen','sandbox','circuit','atlas','space']);
const key=/^[a-f0-9]{12}$/;
export function officePath(type,value){
  if(typeof value!=='string')return;
  const task=key.test(value)||value==='bootstrap-scope'||value==='bootstrap-pacing';
  const allowed=type==='view'&&views.has(value)||
    (type==='goal'||type==='usage')&&key.test(value)||records.has(type)&&task;
  if(allowed)return '/office?'+type+'='+value;
}
export function officeTarget(path){
  if(typeof path!=='string'||!path.startsWith('/office?'))return;
  const [type,value]=path.slice(8).split('=');
  if(officePath(type,value)===path)return {type,value};
}
export const isOfficePage=path=>path==='/'||path==='/office'||!!officeTarget(path);
