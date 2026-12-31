import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { home, root, privateDir, invariant } from './paths.mjs';
import { activeRules } from './scope.mjs';
import { solve as tokens } from './usage.mjs';
import { digest, validateProof } from './evidence.mjs';

export { digest };
export const id = () => randomUUID().slice(0,13).replace('-','');
const parse = row => row ? JSON.parse(row.payload) : undefined;
export const active = ['writing','reviewing','checking','researching','discussing'];
export class Ledger {
  constructor(base=home) {
    this.base=privateDir(base);
    this.db=new DatabaseSync(join(base,'office.sqlite'),{timeout:3000});
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY, created INTEGER NOT NULL, status TEXT NOT NULL,
        nonce TEXT UNIQUE, payload TEXT NOT NULL CHECK (json_valid(payload))
      );
      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY, job TEXT, at INTEGER NOT NULL, actor TEXT NOT NULL, note TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS stream ON events(job,seq);
      CREATE TRIGGER IF NOT EXISTS keep_log BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'Events are append only'); END;
      CREATE TRIGGER IF NOT EXISTS keep_events BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'Events are append only'); END;
      CREATE TABLE IF NOT EXISTS facts (key TEXT PRIMARY KEY, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS rules (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS calls (
        id TEXT PRIMARY KEY, job TEXT, at INTEGER NOT NULL, provider TEXT NOT NULL, payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS files (
        job TEXT NOT NULL, name TEXT NOT NULL, sha TEXT NOT NULL, bytes INTEGER NOT NULL,
        PRIMARY KEY (job,name)
      );
      CREATE TABLE IF NOT EXISTS report_text (
        job TEXT PRIMARY KEY, content TEXT NOT NULL
      );
    `);
  }
  close(){this.db.close()}
  atomic(fn) {
    if(this.db.isTransaction)return fn();
    this.db.exec('BEGIN IMMEDIATE');
    try { const value=fn();this.db.exec('COMMIT');return value }
    catch(e){ this.db.exec('ROLLBACK');throw e }
  }
  put(key,value) {
    this.db.prepare('INSERT OR REPLACE INTO facts VALUES(?,?)').run(key,JSON.stringify(value));
    return value;
  }
  get(key){return parse(this.db.prepare('SELECT payload FROM facts WHERE key=?').get(key))}
  event(job,actor,note,at=Date.now()){
    this.db.prepare('INSERT INTO events(job,at,actor,note) VALUES(?,?,?,?)').run(job||null,at,actor,note);
  }
  events(job,limit=80,after=0){
    const sql=job?'SELECT * FROM events WHERE seq>? AND job=?':'SELECT * FROM events WHERE seq>?';
    return this.db.prepare(sql+' ORDER BY seq DESC LIMIT ?').all(after,...job?[job]:[],limit).reverse();
  }
  job(job){
    const found=parse(this.db.prepare('SELECT payload FROM jobs WHERE id=?').get(job));
    invariant(found,'Task not found.');
    return found;
  }
  byNonce(nonce){return parse(this.db.prepare('SELECT payload FROM jobs WHERE nonce=?').get(nonce))}
  jobs(status,limit=100) {
    return (status
      ? this.db.prepare('SELECT payload FROM jobs WHERE status=? ORDER BY created LIMIT ?').all(status,limit)
      : this.db.prepare('SELECT payload FROM jobs ORDER BY created DESC LIMIT ?').all(limit)).map(parse);
  }
  insert(job) {
    this.db.prepare('INSERT INTO jobs VALUES(?,?,?,?,?)').run(job.id,job.created,job.status,job.nonce||null,JSON.stringify(job));
    return job;
  }
  change(job,updates,actor,note,at=Date.now()) {
    const next={...this.job(job),...updates,updated:at};
    this.db.prepare('UPDATE jobs SET payload=?,status=? WHERE id=?').run(JSON.stringify(next),next.status,job);
    if (note) this.event(job,actor,note,at);
    return next;
  }
  recover() {
    this.db.prepare("UPDATE calls SET payload=json_set(payload,'$.status','unconfirmed') WHERE json_extract(payload,'$.status')='pending'").run();
    for(const state of active) for(const job of this.jobs(state))
      this.change(job.id,{status:'paused',reason:'The service restarted. Inspect the last attempt before resuming.'},'Office','Interrupted process. Automatic retries disabled.');
    const missing=this.db.prepare('SELECT job,name FROM files WHERE name LIKE ? AND job NOT IN (SELECT job FROM report_text)').all('%.txt');
    for(const {job,name} of missing)if(this.isReport(name)){
      try{this.indexReport(job,this.file(job,name))}catch{}
    }
  }
  isReport(name){return /^(?:[12]-)?(?:source|findings|transcript-notes|discussion)\.txt$/.test(name)}
  indexReport(job,data){this.db.prepare('INSERT OR REPLACE INTO report_text VALUES(?,?)').run(job,data.toString('utf8').slice(0,48000))}
  rules(){return this.db.prepare('SELECT payload FROM rules ORDER BY rowid').all().map(parse)}
  setRule(rule,audit=true) {
    this.db.prepare('INSERT OR REPLACE INTO rules VALUES(?,?)').run(rule.id,JSON.stringify(rule));
    if(audit)this.event(null,'Owner',(rule.revoked?'Revoked ':'Added ')+rule.scope+' instruction '+rule.id);
  }
  context(job,now=Date.now()){
    return activeRules(this.rules(),{...job,task:job.id},now).map(r=>({id:r.id,scope:r.scope,text:r.text,expiresAt:r.expiresAt}));
  }
  call(job,provider,usage,at=Date.now(),key=id()) {
    this.db.prepare('INSERT OR IGNORE INTO calls VALUES(?,?,?,?,?)').run(key,job,at,provider,JSON.stringify(usage));
    if(provider==='claude'&&usage.windows && at>=(this.get('quota')?.observedAt || 0)) this.put('quota',{observedAt:at,windows:usage.windows});
  }
  beginCall(job,provider,estimatedTokens,checkFor=null) {
    const key=id();
    // A plan check is never an authoring attempt. Keep its trigger separately,
    // including explicit null for a manual check, even if the call is interrupted.
    const context=job===null&&provider==='claude'?{checkFor}:{};
    this.call(job,provider,{model:provider,status:'pending',estimatedTokens,inputTokens:null,outputTokens:null,...context},Date.now(),key);
    return key;
  }
  finishCall(key,usage) {
    const entry=this.db.prepare('SELECT provider,payload FROM calls WHERE id=?').get(key);
    const initial=parse(entry);
    invariant(initial?.status==='pending','Usage was already recorded.');
    const data={...initial,...usage,status:tokens(usage)==null?'unconfirmed':'received'};
    this.db.prepare('UPDATE calls SET payload=? WHERE id=?').run(JSON.stringify(data),key);
    if(entry.provider==='claude'&&data.windows)this.put('quota',{observedAt:Date.now(),windows:data.windows});
  }
  calls(since=0) {
    return this.db.prepare('SELECT * FROM calls WHERE at>=? ORDER BY at DESC').all(since)
      .map(({payload,...record})=>({...record,...JSON.parse(payload)}));
  }
  dir(job) {
    invariant(/^[a-z0-9-]{1,48}$/.test(job),'Invalid task ID.');
    return privateDir(join(this.base,'artifacts',job));
  }
  save(job,name,content) {
    invariant(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,90}$/.test(name),'Invalid artifact name.');
    const data=Buffer.from(typeof content==='string'||Buffer.isBuffer(content)?content:JSON.stringify(content,null,2));
    invariant(data.length<=500000,'Artifact too large.');
    const output=join(this.dir(job),name);
    const sha=digest(data);
    const old=this.db.prepare('SELECT sha FROM files WHERE job=? AND name=?').get(job,name);
    if (old) {invariant(old.sha===sha,'Artifact already recorded.'); this.file(job,name);return sha}
    const tmp=output+'.'+id();
    writeFileSync(tmp,data,{flag:'wx',mode:0o600});
    renameSync(tmp,output);
    this.db.prepare('INSERT INTO files VALUES(?,?,?,?)').run(job,name,sha,data.length);
    if(this.isReport(name))this.indexReport(job,data);
    return sha;
  }
  files(job){return this.db.prepare('SELECT name,sha,bytes FROM files WHERE job=? ORDER BY rowid').all(job)}
  file(job,name) {
    const file=this.db.prepare('SELECT * FROM files WHERE job=? AND name=?').get(job,name);
    invariant(file,'No such artifact.');
    const bytes=readFileSync(join(this.dir(job),file.name));
    invariant(digest(bytes)===file.sha,'File changed since verification. Review required.');
    return bytes;
  }
  checked(info,files=this.files(info.id)) {
    try {
      const contents=new Map(files.map(f=>[f.name,this.file(info.id,f.name)]));
      if(info.status==='verified'||info.kind==='code'&&(info.status==='awaiting_test'||info.proposalRuns)) {
        const read=name=>{
          invariant(contents.has(name),'Evidence file missing. Verification withdrawn.');
          return contents.get(name);
        };
        if(info.kind!=='replay')invariant(digest(read(info.sourceName))===info.sha,'Candidate has changed. Verification withdrawn.');
        if(info.baseline)invariant(digest(read('original.mjs'))===digest(info.baseline)&&
          info.baselineCheck?.sha===digest(info.baseline)&&info.baselineCheck.match?.some(v=>v===false)&&
          digest(read('baseline.json'))===digest(JSON.stringify(info.baselineCheck,null,2)),'Cannot validate the original reproduction.');
        validateProof(info,read,name=>digest(readFileSync(join(root,'src',name+'.mjs'))),name=>{
          const original=this.byNonce('bootstrap-'+name);
          return original?.kind===name?this.checked(original):null;
        },info.kind==='repository'?this.calls(info.created):info.kind==='code'?this.calls(info.assignedAt):undefined);
      }
      return info;
    }catch(e){return {...info,status:'blocked',integrity:false,reason:e.code||e instanceof SyntaxError?'Evidence file missing or malformed. Verification withdrawn.':e.message}}
  }
  detail(job) {
    const info=this.job(job);
    const files=this.files(job).map(f=>{
      try {this.file(job,f.name);return {...f,intact:true}} catch{return {...f,intact:false}}
    });
    const usage=this.calls();
    const calls=usage.filter(c=>c.job===job).map(c=>({...c,totalTokens:tokens(c)}));
    // A plan probe is a separate call. Preserve attribution after the recent
    // activity window closes, without handing a task unrelated account data.
    const planChecks=usage.filter(c=>c.job==null&&c.provider==='claude'&&c.checkFor===job).map(c=>({
      checkFor:c.checkFor,at:c.at,durationMs:c.durationMs,totalTokens:tokens(c)
    }));
    return {...this.checked(info,files),events:this.events(job),files,calls,planChecks,currentRules:this.context(info)};
  }
}
