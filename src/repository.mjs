import { dirname,join } from 'node:path';
import { readFileSync,writeFileSync,copyFileSync,mkdirSync,realpathSync,existsSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { mac,node,root,invariant,clean } from './paths.mjs';
import { scratch,run } from './process.mjs';
import { digest } from './evidence.mjs';
import { readCheckout } from './checkouts.mjs';
import { fingerprint,sourcePath,testPath,originalTests,splitCandidate } from './repoProof.mjs';

export function repositoryTask(db,input){
  const {dir,record}=readCheckout(db,input.checkout);
  invariant(record.repo==='agent-office'&&record.tree===fingerprint&&input.project==='Agent Office'&&
    (!input.author||input.author==='claude')&&!input.reference,'Choose the verified Agent Office base and Claude Code.');
  for(const path of [sourcePath,testPath])invariant(!existsSync(join(dir,path)),'This file already exists. Preserve it and prepare a new change.');
  const decision=readFileSync(join(dir,'connected/decision.js'),'utf8');
  const {id,commit,tree,count}=record;
  return {...input,author:'claude',repository:{id,commit,tree,count,paths:[sourcePath,testPath]},
    reference:'Existing connected/decision.js in the checked-out repository:\n'+decision};
}
const cases=[
  ['draft',{},false,'Review assignment','waiting waiting waiting skipped'],
  ['queued',{},true,'Queued','waiting waiting waiting waiting'],
  ['writing',{},true,'Writing code','active waiting waiting waiting'],
  ['reviewing',{source:true},true,'Checking the change','passed active waiting waiting'],
  ['blocked',{source:true,review:'changes'},true,'Review feedback','passed blocked waiting waiting'],
  ['checking',{source:true,review:'accepted'},false,'Running tests','passed passed active skipped'],
  ['blocked',{source:true,review:'accepted',sandbox:'failed'},true,'Review feedback','passed passed blocked waiting'],
  ['awaiting_test',{source:true,review:'accepted'},true,'Test saved code','passed passed waiting waiting'],
  ['verified',{source:true,review:'accepted',sandbox:'passed'},true,'Check on device','passed passed passed waiting'],
  ['verified',{source:true,review:'accepted',sandbox:'passed'},true,'View evidence','passed passed passed passed',{deviceTest:true}],
  ['verified',{source:true,review:'accepted',sandbox:'passed'},false,'View evidence','passed passed passed skipped'],
  ['verified',{source:true,review:'accepted',sandbox:'passed'},true,'Inspect changed evidence','blocked waiting waiting waiting',{deviceTest:true,integrity:false}],
  ['verified',{source:true,sandbox:'passed'},true,'View evidence','passed waiting waiting waiting',{deviceTest:true}],
  ['blocked',{},true,'Revise goal','blocked waiting waiting waiting',{attempt:2}]
];
const inputs=cases.map(([status,gates,required,,,extra])=>[{status,gates,kind:'repository',attempt:1,...extra},required]);
const expected=cases.map(([,,,next,states])=>({next,stages:states.split(' ').map((state,i)=>({id:['code','review','sandbox','device'][i],state}))}));
function summary(r,min){
  const n=key=>Number(new RegExp('^# '+key+' (\\d+)$','m').exec(r.output)?.[1]??-1);
  const pass=n('pass'),total=n('tests');
  const problem=r.output.split('\n').find(s=>s.startsWith('not ok'))||r.errors||r.output.slice(-240);
  invariant(r.code===0&&pass>=min&&total===pass&&['fail','cancelled','skipped','todo'].every(k=>n(k)===0)&&
    (r.output.match(/^# tests /gm)||[]).length===1,'Test suite incomplete. '+clean(problem,260));
  return {exit:r.code,pass,total,log:digest(r.output)};
}
function isolatedRun(cwd,args,signal,input=''){
  const profile='(version 1)(allow default)(deny network*)(deny file-write*)(deny process-fork)(deny file-read-data (subpath "/Users") (subpath "/private/tmp") (subpath "/private/var"))(allow file-read-data (literal '+JSON.stringify(realpathSync(node))+') (subpath '+JSON.stringify(cwd)+'))';
  return run('/usr/bin/sandbox-exec',['-p',profile,node,'--permission','--allow-fs-read='+cwd,'--no-addons','--experimental-vm-modules','--no-warnings',
    '--disable-proto=throw','--disallow-code-generation-from-strings','--max-old-space-size=96',...args],
    {cwd,signal,input,timeout:10000,maxBytes:100000,env:{PATH:'/usr/bin:/bin',HOME:cwd,TMPDIR:cwd}});
}
async function originals(cwd,tmp,tests,signal){
  // Only the pinned original tests run here. They start fixture HTTP servers
  // and syntax-check their launchers. No generated code enters this process.
  const exe=realpathSync(node);
  const profile='(version 1)(allow default)(deny network*)(allow network-bind network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))'+
    '(deny file-write*)(allow file-write* (subpath '+JSON.stringify(tmp)+'))(deny file-read-data (subpath "/Users") (subpath "/private/var") (subpath "/private/tmp"))'+
    '(allow file-read-data (subpath '+JSON.stringify(cwd)+') (subpath '+JSON.stringify(tmp)+') (literal '+JSON.stringify(exe)+')) (deny process-exec)(allow process-exec (literal '+JSON.stringify(exe)+') (literal "/bin/zsh"))';
  return run('/usr/bin/sandbox-exec',['-p',profile,exe,'--test','--test-reporter=tap',...tests],
    {cwd,signal,timeout:120000,maxBytes:1600000,env:{PATH:'/usr/bin:/bin',HOME:tmp,TMPDIR:tmp}});
}
function copyVerified(record,source,files,cwd){
  invariant(record.repo==='agent-office'&&record.tree===fingerprint,'The pinned test suite changed.');
  for(const f of files){
    if(f.path.startsWith('.git/'))continue;
    const file=join(cwd,f.path);
    mkdirSync(dirname(file),{recursive:true,mode:0o700});
    const content=readFileSync(join(source,f.path));
    invariant(digest(content)===f.sha,'Source changed while preparing the sandbox.');
    writeFileSync(file,content,{flag:'wx',mode:f.executable?0o500:0o400});
  }
}
export function confirmBase(db,job){
  const {dir,files,record}=readCheckout(db,job.repository.id);
  invariant(record.commit===job.repository.commit&&record.tree===job.repository.tree&&record.tree===fingerprint,
    'The task does not match the checked-out commit.');
  return {dir,files,record};
}
export async function verifyRepository(db,job,candidate,signal,save=()=>{},notify=()=>{}){
  invariant(mac,'Use the M4 Mac runner for repository checks.');
  const {dir,files,record}=confirmBase(db,job);
  const code=splitCandidate(candidate);
  const receipt={sha:digest(candidate),pass:false,checkout:record.id,tree:record.tree,commit:record.commit,
    files:Object.fromEntries(Object.entries(code).map(([p,t])=>[p,digest(t)]))};
  return scratch(async raw=>{
    const base=realpathSync(raw),cwd=join(base,'checkout'),tmp=join(base,'tmp');
    mkdirSync(tmp,{mode:0o700});
    copyVerified(record,dir,files,cwd);
    const testFiles=files.filter(f=>/^test\/[\w-]+\.test\.mjs$/.test(f.path)).map(f=>f.path);
    try{
      // The feature runs in a second tree with no shell, network, subprocesses
      // or writes. Original tests never see the contributed JS or its test.
      const patch=join(base,'feature');
      copyVerified(record,dir,files,patch);
      for(const [p,content] of Object.entries(code))writeFileSync(join(patch,p),content,{flag:'wx',mode:0o400});
      for(const f of ['workflow.check.mjs','capability.check.mjs'])copyFileSync(join(root,'harness',f),join(patch,f));
      const probe=await isolatedRun(patch,['capability.check.mjs'],signal);
      invariant(probe.code===0&&probe.output.trim()==='Filesystem, process creation and network checks passed','Repository containment check failed.');
      receipt.isolation=true;
      const out=await isolatedRun(patch,['workflow.check.mjs'],signal,JSON.stringify(inputs));
      invariant(out.code===0,'Workflow import failed. '+clean(out.errors,200));
      const actual=JSON.parse(out.output);
      save('contract.json',{inputs,expected,actual});
      receipt.contract=expected.map((v,i)=>isDeepStrictEqual(actual?.[i],v));
      const first=receipt.contract.indexOf(false);
      invariant(Array.isArray(actual)&&actual.length===expected.length&&first===-1,'Independent workflow example '+(first+1)+' failed. '+JSON.stringify(inputs[first])+' produced '+clean(JSON.stringify(actual?.[first]),220));
      notify('Independent workflow cases matched. Checking the new tests.');
      const added=await isolatedRun(patch,['--test','--test-isolation=none','--test-reporter=tap',testPath],signal);
      save('contributed.tap',added.output);
      receipt.contributed=summary(added,4);
      notify('Running the original Office suite in a clean copy.');
      const regression=await originals(cwd,tmp,testFiles,signal);
      save('regression.tap',regression.output);
      receipt.regression=summary(regression,originalTests);
      for(const [path,sha] of Object.entries(receipt.files))invariant(digest(readFileSync(join(patch,path)))===sha,'The tested files changed.');
      confirmBase(db,job);
      receipt.pass=true;
      receipt.note=receipt.contract.length+' independent scenarios, '+receipt.contributed.pass+' new tests and '+receipt.regression.pass+' original tests passed.';
    }catch(e){
      signal.throwIfAborted();
      receipt.note=clean(e.message,470);
    }
    return receipt;
  });
}
