// A private, receive-only channel for the two owner repositories. No remote
// commands, archive extraction, deletion or destination paths from the peer.
import { join, dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, readdirSync, lstatSync, renameSync, rmSync, existsSync } from 'node:fs';
import { invariant, privateDir } from './paths.mjs';
import { digest } from './evidence.mjs';

export const repositories={'agent-office':'master',orchestrator:'main'};
export const checkoutOps=['checkoutPart','checkoutCommit','checkoutRead'];
export const chunkLimit=768*1024;
const transfers=new WeakMap();
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const safePath=p=>typeof p==='string'&&p.length<240&&p.split('/').every(part=>
  /^[\w.-][\w. -]*$/.test(part)&&!/[. ]$/.test(part)&&!/^(\.git|\.env.*|\.codex|\.claude|node_modules|\.ssh|.*\.(key|pem|pfx|sqlite))$/i.test(part));
const gitFile=p=>/^\.git\/(HEAD|config|index|refs\/heads\/(master|main)|objects\/pack\/pack-[0-9a-f]{40}\.(idx|pack))$/.test(p);
export const gitConfig='[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = false\n\tlogallrefupdates = true\n';
const readRoot=db=>{
  const root=privateDir(join(db.base,'workspaces'));
  invariant(lstatSync(root).isDirectory(),'The workspace root changed.');
  return root;
};
export function indexTree(dir,prefix='',list=[]){
  for(const part of readdirSync(dir).sort()){
    const path=prefix+part,file=join(dir,part),st=lstatSync(file);
    if(st.isDirectory())indexTree(file,path+'/',list);
    else {
      invariant(st.isFile()&&st.nlink===1&&st.size<16*1024*1024,'The checkout must contain only ordinary files.');
      list.push({path,executable:!!(st.mode&0o100),sha:digest(readFileSync(file))});
    }
  }
  return list;
}
export const treeId=files=>digest(JSON.stringify(files.filter(f=>!f.path.startsWith('.git/'))));
export function checkouts(db){return db.get('checkouts')||[]}
export function readCheckout(db,id){
  const record=checkouts(db).find(r=>r.id===id);
  invariant(record&&hex(id)&&Object.hasOwn(repositories,record.repo)&&sha(record.commit),'No matching repository receipt.');
  const dir=join(readRoot(db),record.repo+'-'+id.slice(0,12));
  invariant(lstatSync(dir).isDirectory(),'Workspace was replaced.');
  const files=indexTree(dir);
  invariant(treeId(files)===record.tree&&digest(JSON.stringify(files))===record.id,
    'The repository changed on the M4. Preserve the edits and use a new copy.');
  return {dir,files,record};
}
function install(db,payload,id){
  const {repo,commit,commits,entries}=payload;
  invariant(typeof repo==='string'&&Object.hasOwn(repositories,repo)&&sha(commit)&&Number.isSafeInteger(commits)&&commits>0&&
    Array.isArray(entries)&&entries.length>6&&entries.length<=1500,'Invalid repository package.');
  const prior=checkouts(db).find(r=>r.id===id);
  if(prior)return readCheckout(db,id).record;
  const root=readRoot(db),folder=repo+'-'+id.slice(0,12);
  const target=join(root,folder);
  invariant(!existsSync(target),'This folder already exists. Nothing was replaced.');
  const scratch=mkdtempSync(join(root,'.incoming-'));
  try {
    const git=new Map();
    for(const {path,executable,bytes} of entries){
      invariant((safePath(path)||gitFile(path))&&typeof executable==='boolean'&&typeof bytes==='string','Unsafe repository entry.');
      const data=Buffer.from(bytes,'base64');
      if(gitFile(path)){invariant(!executable,'Executable Git metadata.');git.set(path,data)}
      const file=join(scratch,path);
      mkdirSync(dirname(file),{recursive:true,mode:0o700});
      writeFileSync(file,data,{flag:'wx',mode:executable?0o700:0o600});
    }
    const ref='refs/heads/'+repositories[repo];
    const pack=[...git.keys()].find(k=>k.endsWith('.pack'));
    invariant(git.size===6&&pack&&git.has(pack.slice(0,-4)+'idx')&&git.get('.git/index')?.subarray(0,4).toString()==='DIRC'&&
      git.get('.git/config')?.toString()===gitConfig&&git.get('.git/HEAD')?.toString()==='ref: '+ref+'\n'&&
      git.get('.git/'+ref)?.toString()===commit+'\n','Only a standalone Git checkout is accepted.');
    const files=indexTree(scratch);
    invariant(digest(JSON.stringify(files))===id,'Repository readback mismatch.');
    const record={repo,commit,commits,id,tree:treeId(files),folder,at:Date.now(),count:files.length-git.size};
    renameSync(scratch,target);
    db.put('checkouts',[record,...checkouts(db)]);
    db.event(null,'M4',repo+' · verified '+record.count+' tracked files and Git history · '+commit.slice(0,8));
    return record;
  }finally{rmSync(scratch,{recursive:true,force:true})}
}
export function checkoutRequest(db,input){
  const {op,id,part,total,data}=input;
  invariant(hex(id),'Invalid checkout ID.');
  if(op==='checkoutRead')return readCheckout(db,id).record;
  const now=Date.now();
  let current=transfers.get(db);
  if(op==='checkoutPart'){
    invariant(Number.isSafeInteger(total)&&total>=1&&total<=24&&Number.isSafeInteger(part)&&part>=0&&part<total&&
      typeof data==='string'&&data.length<=chunkLimit*4/3,'Invalid transfer chunk.');
    if(part===0){current={id,total,at:now,parts:[]};transfers.set(db,current)}
    invariant(current&&current.id===id&&total===current.total&&part===current.parts.length&&now-current.at<180000,
      'Transfer interrupted. Send a fresh preview.');
    const bytes=Buffer.from(data,'base64');
    invariant(bytes.toString('base64')===data,'Malformed transfer.');
    current.parts.push(bytes);
    return {part};
  }
  invariant(op==='checkoutCommit'&&current&&current.id===id&&current.parts.length===current.total&&now-current.at<180000,'Incomplete transfer.');
  transfers.delete(db);
  const raw=gunzipSync(Buffer.concat(current.parts),{maxOutputLength:40*1024*1024});
  return install(db,JSON.parse(raw),id);
}
