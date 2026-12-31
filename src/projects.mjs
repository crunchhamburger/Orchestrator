import { join,dirname } from 'node:path';
import { constants,openSync,closeSync,fstatSync,readFileSync,writeFileSync,realpathSync,lstatSync,
  mkdtempSync,mkdirSync,renameSync,rmSync } from 'node:fs';
import { isUtf8 } from 'node:buffer';
import { isDeepStrictEqual } from 'node:util';
import { digest } from './evidence.mjs';
import { invariant,text } from './paths.mjs';
import { compareFiles } from './compareFiles.mjs';
import { summarizeFiles } from './summarizeFiles.mjs';
import { stageDecision } from './stageDecision.mjs';
import { createGoal } from './goals.mjs';

// This store has no checkout or executable entry point. Source and prepared
// task records have different lifetimes. Only the latter go into task backups.
const maxBytes=512*1024,perFile=64*1024;
export const maxFiles=64;
const hashes=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const folderName=(project,revision)=>project+'-'+revision.slice(0,16);
const byPath=(a,b)=>a.path<b.path?-1:a.path>b.path?1:0;
const checksum=(project,source,files)=>digest(JSON.stringify({project,source,files}));
export function projectLabel(value){
  invariant(typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9 _-]{0,69}$/.test(value)&&value.trim()===value,
    'Choose a project name with letters, digits, spaces, hyphens or underscores.');
  return value;
}
export function sourceName(path){
  invariant(typeof path==='string'&&path.length<=220&&path.split('/').every(p=>/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,94}$/.test(p)&&!p.endsWith('.'))
    &&/\.(?:[cm]?[jt]sx?|css|scss|html|py|swift|go|rs|vue|svelte|java|kt|rb|c|cpp|h)$/i.test(path)
    &&!/(^|\/)(node_modules|vendor|dist|build|coverage|venv|target|__pycache__)(\/|$)/i.test(path)
    &&!/(^|[-_./])(credentials?|secrets?|passwords?|private[_-]?key|id_rsa|tokens?|api[_-]?keys?|env)([-_./]|$)/i.test(path),
    'Select relative source files only. Omit credentials, hidden paths, build output and dependencies.');
  return path;
}
export function allowedNames(paths){
  invariant(Array.isArray(paths)&&paths.length&&paths.length<=maxFiles,'Choose 1–64 source files.');
  const names=paths.map(sourceName);
  const seen=new Set(),dirs=new Map();
  for(const name of names){
    const parts=name.split('/');
    let p='';
    for(const part of parts.slice(0,-1)){
      p=p?p+'/'+part:part;
      const key=p.toLowerCase();
      invariant(!seen.has(key)&&(!dirs.has(key)||dirs.get(key)===p),'Two paths disagree about a folder.');
      dirs.set(key,p);
    }
    const key=name.toLowerCase();
    invariant(!seen.has(key)&&!dirs.has(key),'Choose distinct files, including on case-insensitive volumes.');
    seen.add(key);
  }
  return names.sort();
}
function inspectContent(bytes,path){
  invariant(bytes.length<=perFile&&isUtf8(bytes)&&!bytes.includes(0),'Choose UTF-8 source files of at most 64 KiB.');
  const content=bytes.toString('utf8');
  invariant(!/-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:sk|gh[pousr])[-_][\w-]{20,}|(?:password|secret|token|api[_-]?key|authorization)\s*["']?\s*[:=]\s*["'\x60][^"'\x60\n]{8,}|AKIA[0-9A-Z]{16}/i.test(content),
    'Possible credential in '+path+'. Leave that file out and check it locally.');
  return {path,sha:digest(bytes),bytes:bytes.length};
}
// Both ends independently reject aliases and non-regular files. The exact
// bytes inspected here are the ones hashed and sent or used in a task.
export function readSource(root,name){
  const path=join(root,sourceName(name));
  invariant(realpathSync(path)===path,'A selected path is linked or its case changed.');
  const info=lstatSync(path);
  invariant(info.isFile()&&info.nlink===1&&info.size<=perFile,'Choose a single regular file of at most 64 KiB.');
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const after=fstatSync(fd);
    invariant(after.isFile()&&after.dev===info.dev&&after.ino===info.ino&&after.nlink===1&&after.size===info.size&&realpathSync(path)===path,
      'A selected file changed while opening it.');
    const bytes=readFileSync(fd);
    invariant(bytes.length===after.size,'A selected file changed while reading it.');
    return {entry:inspectContent(bytes,name),bytes};
  }finally{closeSync(fd)}
}
export function checkFiles(files){
  invariant(Array.isArray(files),'Invalid source manifest.');
  const paths=allowedNames(files.map(f=>f?.path));
  invariant(files.every((f,i)=>f.path===paths[i]&&hashes(f.sha)&&Number.isSafeInteger(f.bytes)&&f.bytes>=0&&f.bytes<=perFile
    &&Object.keys(f).length===3),'Invalid source manifest.');
  invariant(files.reduce((sum,f)=>sum+f.bytes,0)<=maxBytes,'Choose a smaller set of files. One staging area holds 512 KiB.');
  return files;
}
export function changes(files,previous=[]){
  const map=list=>Object.fromEntries(list.map(f=>[f.path,f.sha]));
  const rows=compareFiles(map(checkFiles(files)),map(previous.length?checkFiles(previous):[]));
  const summary=summarizeFiles(rows),action=stageDecision(summary);
  const add=new Set(summary.copyCandidates);
  const merged=[...previous,...files.filter(f=>add.has(f.path))].sort(byPath);
  checkFiles(merged);
  return {action,rows,summary,merged};
}
export function projectSummaries(db){
  return (db.get('projectHeads')||[]).map(({project,revision,at,files})=>({
    project,revision,at,count:files.length,bytes:files.reduce((n,f)=>n+f.bytes,0)
  })).sort((a,b)=>b.at-a.at);
}
function loadHead(db,label){
  const project=projectLabel(label);
  const head=(db.get('projectHeads')||[]).find(p=>p.project.toLowerCase()===project.toLowerCase());
  if(!head)return {project,files:[],revision:null,data:new Map()};
  invariant(head.project===project,'Use the existing spelling of this project.');
  const {source,files,revision}=head;
  invariant(hashes(source)&&checksum(project,source,checkFiles(files))===revision,'Staged manifest changed. Check the M4.');
  const root=join(realpathSync(db.base),'projects',folderName(project,revision));
  const data=new Map();
  for(const f of files){
    const copy=readSource(root,f.path);
    invariant(isDeepStrictEqual(f,copy.entry),'Staged file changed. Check the M4 before continuing.');
    data.set(f.path,copy.bytes);
  }
  return {...head,data};
}
export function projectIndex(db,{project,source}){
  const head=loadHead(db,project);
  invariant(hashes(source)&&(!head.source||head.source===source),'This name already belongs to another source folder. Choose a different name.');
  return {project,revision:head.revision,files:head.files};
}
export function receiveProject(db,{project,source,base,files,additions}){
  const head=loadHead(db,project);
  invariant(hashes(source)&&(!head.source||head.source===source)&&base===head.revision,'The staged project changed. Preview again.');
  const {action,summary,merged}=changes(files,head.files);
  invariant(action==='stage'&&Array.isArray(additions)&&additions.length===summary.copyCandidates.length,
    'Only new files from a conflict-free preview may be staged.');
  const expected=new Map(files.map(f=>[f.path,f]));
  for(const [i,item] of additions.entries()){
    const path=summary.copyCandidates[i];
    invariant(item?.path===path&&typeof item.body==='string','A staged file differs from the preview.');
    const bytes=Buffer.from(item.body,'base64');
    invariant(bytes.toString('base64')===item.body&&isDeepStrictEqual(inspectContent(bytes,path),expected.get(path)),
      'Staged file does not match the preview.');
    head.data.set(path,bytes);
  }
  const revision=checksum(project,source,merged);
  const heads=(db.get('projectHeads')||[]).filter(h=>h.project!==project);
  const dest=join(realpathSync(db.base),'projects');
  mkdirSync(dest,{recursive:true,mode:0o700});
  invariant(realpathSync(dest)===dest&&lstatSync(dest).isDirectory(),'Check the staging directory.');
  const temp=mkdtempSync(join(dest,'.incoming-'));
  const root=join(dest,folderName(project,revision));
  const at=Date.now(),record={project,source,revision,at,files:merged,added:summary.copyCandidates};
  try{
    for(const [path,bytes] of head.data){
      const target=join(temp,path);
      mkdirSync(dirname(target),{recursive:true,mode:0o700});
      writeFileSync(target,bytes,{mode:0o600,flag:'wx'});
    }
    // A complete immutable revision becomes visible in a single ledger commit.
    // If interrupted after rename, a repeat still has to recheck every byte.
    if(!lstatSync(root,{throwIfNoEntry:false}))renameSync(temp,root);
    invariant(lstatSync(root).isDirectory()&&realpathSync(root)===root,'Check the staging directory.');
    db.atomic(()=>{
      db.put('projectHeads',[record,...heads]);
      invariant(loadHead(db,project).revision===revision,'Could not verify the staged project.');
      db.event(null,'File transfer','Staged '+additions.length+' new files for '+project+' · '+revision.slice(0,12)+'. No files replaced.');
    });
  }finally{rmSync(temp,{recursive:true,force:true})}
  return {project,revision,at,files:merged,added:summary.copyCandidates};
}
export function verifyHandoff(db,project,revision,reference){
  const head=loadHead(db,project);
  invariant(hashes(revision)&&head.revision===revision&&head.added?.length,'Choose the current staged revision.');
  // Task references are text fields trimmed at intake. Validate their rendered
  // text against the rehashed original, including the full untrimmed file SHA.
  if(reference!==undefined)invariant(head.files.some(({path,sha})=>
    reference===(sourceNote(path,sha,revision)+'\n'+head.data.get(path).toString('utf8')).trim()),
    'The staged reference differs from the approved step.');
  const before=head.files.filter(f=>!head.added.includes(f.path));
  const first=changes(head.files,before),again=changes(head.files,head.files);
  invariant(first.action==='stage'&&isDeepStrictEqual(first.summary.copyCandidates,head.added)&&again.action==='unchanged',
    'The host could not reproduce this transfer.');
  return {added:head.added,files:head.files,again:again.summary,at:head.at};
}
export const sourceNote=(path,sha,revision)=>'Staged project file '+path+' · '+sha+' · revision '+revision;
export function draftFromProject(engine,input){
  const {project,revision,path,goalId,nonce,title,goal,acceptance,cases,constraint,mode}=input;
  const head=loadHead(engine.db,project);
  invariant(hashes(revision)&&head.revision===revision,'Choose the current staged revision.');
  invariant(['reference','repair'].includes(mode)&&head.data.has(sourceName(path)),'Choose one staged file and a reference or repair task.');
  const content=head.data.get(path).toString('utf8');
  const source=head.files.find(f=>f.path===path);
  const note=sourceNote(path,source.sha,revision);
  if(mode==='repair')invariant(/\.(?:m?js)$/i.test(path)&&content.length<=16000,'For repair choose a standalone JS module up to 16,000 characters.');
  if(goalId)invariant((engine.db.get('goals')||[]).some(g=>g.id===goalId&&g.project===project),'Choose a goal in this project.');
  const criteria=text(acceptance,'Acceptance criteria',1700);
  const step={title,goal,acceptance:criteria,cases,kind:'module',author:'claude',phase:mode,constraint,
    ...(mode==='repair'?{reference:note,baseline:content}:{reference:note+'\n'+content})};
  return createGoal(engine,{nonce,...(goalId?{goalId}:{project,title,objective:goal,success:criteria}),steps:[step]});
}

// Only the paired owner connection has these operations. The UI has summaries.
export const projectOps=['projectIndex','projectSend','projectDraft'];
export function onProject(engine,input){
  if(input.op==='projectIndex'&&input.source===undefined){
    const {project,revision,files}=loadHead(engine.db,input.project);
    return {project,revision,files};
  }
  if(input.op==='projectIndex')return projectIndex(engine.db,input);
  if(input.op==='projectSend')return receiveProject(engine.db,input);
  if(input.op==='projectDraft')return draftFromProject(engine,input);
  throw Error('Unsupported project operation.');
}
