import { homedir } from 'node:os';
import { existsSync, appendFileSync, readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { home, clean } from './paths.mjs';
import { writePrivate } from './link.mjs';

export function inbox(target=join(homedir(),'.agent-office/inbox'),base=home) {
  const seen=join(base,'agent-office-sync.json');
  const stamps=existsSync(seen)?JSON.parse(readFileSync(seen,'utf8')):{};
  return function publish(state) {
    if(!existsSync(target)||!lstatSync(target).isDirectory())return false;
    let dirty=false;
    for(const job of state.jobs) {
      if(!/^[0-9a-z-]{1,48}$/.test(job.id))continue;
      const file=join(target,'orchestrator-'+job.id+'.jsonl');
      if(existsSync(file)&&!lstatSync(file).isFile())continue;
      const key=job.updated+'-'+job.status;
      if(stamps[job.id]===key&&existsSync(file))continue;
      const records=[];
      const line=(kind,text,at=job.updated)=>records.push({kind,t:new Date(at).toISOString(),project:clean(job.project,60),
        name:clean(job.title,24),text:clean(text,150)});
      if(!existsSync(file))line('ask',job.title,job.created);
      const stage=job.status==='verified'?'check':job.status==='draft'?'say':'run';
      line(stage,(state.labels[job.author]||job.author)+' · '+job.status+(job.sha?' · '+job.sha.slice(0,12):''));
      if(['verified','reported','stopped','blocked','superseded','needs_brief','paused','awaiting_test'].includes(job.status))line('end','');
      appendFileSync(file,records.map(r=>JSON.stringify(r)+'\n').join(''),{mode:0o600});
      stamps[job.id]=key;dirty=true;
    }
    if(dirty)writePrivate(seen,JSON.stringify(stamps));
    return true;
  };
}
