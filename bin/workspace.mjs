import { execFileSync } from 'node:child_process';
import { join,dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { scratch } from '../src/process.mjs';
import { invariant,root } from '../src/paths.mjs';
import { digest } from '../src/evidence.mjs';
import { repositories,gitConfig,indexTree,treeId,chunkLimit } from '../src/checkouts.mjs';
import { config,identity } from '../src/link.mjs';
import { pairedSender } from '../src/routes.mjs';
import { officeSource } from './edition.mjs';

// Export committed Git objects into a new single-branch repo. Never copy
// the owner's .git directory, remote URLs, hooks, credentials or local edits.
export async function packageRepo(repo,source=repo==='agent-office'?officeSource:root,revision){
  invariant(Object.hasOwn(repositories,repo),'Choose agent-office or orchestrator.');
  return scratch(dir=>{
    const env={HOME:dir,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',LC_ALL:'C'};
    const git=(cwd,...args)=>execFileSync('/usr/bin/git',['-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false',...args],
      {cwd,env,timeout:30000,encoding:'utf8',maxBuffer:4*1024*1024}).trim();
    const ref='refs/heads/'+repositories[repo];
    invariant(git(source,'for-each-ref','--format=%(refname)')===ref&&git(source,'symbolic-ref','HEAD')===ref&&
      git(source,'rev-parse','--is-shallow-repository')==='false','Expected the original single-branch history. Resolve additional refs before exporting.');
    invariant(revision===undefined||/^[a-f0-9]{40}$/.test(revision),'Use a full commit ID.');
    const head=git(source,'rev-parse','HEAD'),commit=revision||head;
    if(revision)git(source,'merge-base','--is-ancestor',commit,head);
    const commits=Number(git(source,'rev-list','--count',commit));
    const tracked=git(source,'ls-tree','-r',commit).split('\n');
    invariant(tracked.every(s=>/^100(644|755) blob [0-9a-f]{40}\t/.test(s)),'Submodules and symlinks are outside this workflow.');
    const checkout=join(dir,'snapshot');
    for(const [name,text] of [['config',gitConfig],['HEAD','ref: '+ref+'\n'],[ref,commit+'\n']]){
      const file=join(checkout,'.git',name);
      mkdirSync(dirname(file),{recursive:true,mode:0o700});writeFileSync(file,text,{flag:'wx',mode:0o600});
    }
    const pack=join(checkout,'.git','objects','pack');
    mkdirSync(pack,{recursive:true,mode:0o700});
    execFileSync('/usr/bin/git',['pack-objects','--threads=1','--revs',join(pack,'pack')],
      {cwd:source,input:commit+'\n',env,timeout:30000});
    git(checkout,'fsck','--strict','--full','--no-progress');
    git(checkout,'read-tree',commit);
    git(checkout,'checkout-index','--all');
    invariant(git(checkout,'diff-index','--cached','--name-only',commit)===''&&git(checkout,'rev-parse','HEAD')===commit&&
      git(checkout,'rev-list','--count','HEAD')===String(commits)&&git(source,'rev-parse','HEAD')===head,'Git snapshot changed.');
    const files=indexTree(checkout);
    invariant(files.length===tracked.length+6,'Unexpected files in the clean copy.');
    const id=digest(JSON.stringify(files)),tree=treeId(files);
    const entries=files.map(({path,executable})=>({path,executable,bytes:readFileSync(join(checkout,path)).toString('base64')}));
    const bytes=gzipSync(JSON.stringify({repo,commit,commits,entries}));
    invariant(bytes.length<=24*chunkLimit,'Project exceeds the private transfer limit.');
    return {repo,commit,commits,id,tree,count:tracked.length,bytes};
  });
}
export async function syncRepo(snapshot,send){
  const {bytes,id,repo,commit,commits,tree,count}=snapshot;
  const total=Math.ceil(bytes.length/chunkLimit);
  for(let part=0;part<total;part++){
    const data=bytes.subarray(part*chunkLimit,(part+1)*chunkLimit).toString('base64');
    const ack=await send({op:'checkoutPart',id,part,total,data});
    invariant(ack.part===part,'Transfer interrupted.');
  }
  await send({op:'checkoutCommit',id});
  const record=await send({op:'checkoutRead',id});
  invariant(record.id===id&&record.repo===repo&&record.commit===commit&&record.commits===commits&&record.tree===tree&&record.count===count,
    'The M4 readback differs from the source.');
  return record;
}
export async function paired(){
  const cfg=config();invariant(cfg.role==='air','Use the paired Air.');
  const send=pairedSender(cfg,await identity('air'));
  return input=>send(input,60000);
}
if(import.meta.main){
  process.umask(0o077);
  const [repo,preview]=process.argv.slice(2);
  const {bytes,...summary}=await packageRepo(repo);
  if(!preview)console.log(JSON.stringify({...summary,bytes:bytes.length},null,2));
  else{
    invariant(preview===summary.id,'The preview changed. Recheck the files and revision.');
    console.log(JSON.stringify(await syncRepo({...summary,bytes},await paired()),null,2));
  }
}
