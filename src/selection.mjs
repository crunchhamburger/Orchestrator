import { isAbsolute } from 'node:path';
import { realpathSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { digest } from './evidence.mjs';
import { environment,run } from './process.mjs';
import { invariant } from './paths.mjs';
import { allowedNames,checkFiles,changes,projectLabel,readSource,sourceNote } from './projects.mjs';
import { verifiedModule,saveRepair } from './export.mjs';
import { explainPreview } from './explainPreview.mjs';

async function select(repo,files){
  invariant(typeof repo==='string'&&repo.length<=1600&&isAbsolute(repo)&&!repo.includes('\0'),'Choose an absolute local Git project folder.');
  const root=realpathSync(repo);
  const names=allowedNames(files);
  // No checkouts, attributes, filters, network operations or commands from
  // the project. Read the index only. Working changes are bound by their hash.
  const opts={cwd:root,timeout:3500,maxBytes:35000,env:{...environment(),
    GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
    GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:''}};
  const git=async args=>run('/usr/bin/git',['--literal-pathspecs','-c','core.fsmonitor=false',
    '-c','core.hooksPath=/dev/null',...args],opts);
  const top=await git(['rev-parse','--show-toplevel']);
  invariant(top.code===0&&top.output.trimEnd()===root,'Select the root folder of a local Git project.');
  const result=await git(['ls-files','-s','-z','--',...names]);
  const indexed=result.output.split('\0').filter(Boolean).map(row=>row.match(/^100(?:644|755) [a-f0-9]{40,64} 0\t(.*)$/)?.[1]);
  invariant(result.code===0&&isDeepStrictEqual(indexed,names),'Only explicitly selected, tracked, regular source files can be staged.');
  const data=new Map(names.map(path=>[path,readSource(root,path)]));
  return {root,source:digest(root),files:checkFiles([...data.values()].map(v=>v.entry)),data};
}
const verify=(manifest,project,revision,files)=>{
  invariant(manifest?.project===project&&manifest.revision===revision&&isDeepStrictEqual(manifest.files,files),
    'The M4 returned a different revision. Preview the project again.');
};

// A short-lived, one-use preview belongs to the owner process on the Air.
// Never place local paths, source, or usable tickets in status, logs or URLs.
export function selection(send,now=Date.now,exportBase){
  const pending=new Map();
  let latest,sequence=0;
  const handle=async input=>{
    for(const [ticket,item] of pending)if(now()>=item.expires)pending.delete(ticket);
    if(input.op==='projectPatch'){
      const {id,sha,repo,path,revision}=input,project=projectLabel(input.project);
      const {job,bytes}=await verifiedModule(send,id,sha);
      invariant(job.phase==='repair'&&job.project===project&&job.baseline&&
        job.reference===sourceNote(path,digest(job.baseline),revision),
        'Choose the exact staged file and revision used for this repair.');
      const local=await select(repo,[path]);
      const remote=await send({op:'projectIndex',project,source:local.source});
      invariant(remote.revision===revision&&remote.project===project&&
        isDeepStrictEqual(remote.files.find(f=>f.path===path),local.files[0])&&
        local.data.get(path).bytes.toString('utf8')===job.baseline,
        'The original changed on one of the Macs. Preview the project again.');
      return saveRepair(job,path,bytes,exportBase);
    }
    if(input.op==='projectPreview'){
      const request=++sequence;
      latest=undefined;
      const project=projectLabel(input.project);
      const {root,source,files}=await select(input.repo,input.files);
      const remote=await send({op:'projectIndex',project,source});
      const {action,rows,summary,merged}=changes(files,remote.files);
      const base=remote.revision,at=now(),expires=at+15*60000;
      const message=explainPreview(action,summary.counts);
      const result={project,base,action,message,rows,summary,files,bytes:files.reduce((n,f)=>n+f.bytes,0)};
      // The Office sees a short-lived observation only. Keep the source root,
      // ticket, revisions and all source bytes off this read-only surface.
      if(request===sequence)latest={base,view:structuredClone({project,at,expires,action,message,rows,counts:summary.counts})};
      if(action==='stage'){
        const ticket=randomBytes(32).toString('hex');
        if(pending.size>=12)pending.delete(pending.keys().next().value);
        pending.set(ticket,{expires,project,root,source,files,base,merged,summary});
        Object.assign(result,{ticket,expires});
      }
      return result;
    }
    invariant(input.op==='projectStage','Unknown local selection operation.');
    const prev=pending.get(input.ticket);
    invariant(prev,'Preview these files first. Each preview can be used once within 15 minutes.');
    pending.delete(input.ticket);
    sequence++;
    latest=undefined;
    const {project,root,base,merged,summary}=prev;
    const {source,files,data}=await select(root,prev.files.map(f=>f.path));
    invariant(source===prev.source&&isDeepStrictEqual(files,prev.files),'The source changed. Preview the current files again.');
    const remote=await send({op:'projectIndex',project,source});
    const check=changes(files,remote.files);
    invariant(now()<prev.expires&&remote.revision===base&&check.action==='stage'&&
      isDeepStrictEqual(check.merged,merged)&&isDeepStrictEqual(check.summary,summary),'The staged project changed or your preview expired. Preview again.');
    const additions=summary.copyCandidates.map(path=>({path,body:data.get(path).bytes.toString('base64')}));
    const receipt=await send({op:'projectSend',project,source,base,files,additions},25000);
    const revision=digest(JSON.stringify({project,source,files:merged}));
    verify(receipt,project,revision,merged);
    invariant(isDeepStrictEqual(receipt.added,summary.copyCandidates),'The transferred files differ from the preview.');
    verify(await send({op:'projectIndex',project,source}),project,revision,merged);
    return {...receipt,verified:true,executed:false};
  };
  handle.preview=projects=>{
    if(!latest)return;
    const {base,view}=latest;
    const current=projects.find(p=>p.project===view.project)?.revision??null;
    if(now()>=view.expires||base!==current){latest=undefined;return}
    return structuredClone(view);
  };
  return handle;
}
