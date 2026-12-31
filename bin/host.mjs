import { atlasFiles,atlasFonts } from '../src/atlas.mjs';
import { join, dirname } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { run } from '../src/process.mjs';
import { saveBackup } from './backup.mjs';
import { prepareGemini } from './connect.mjs';
import { activate,launcher,register } from './activate.mjs';
import { home, root, privateDir, invariant, node } from '../src/paths.mjs';
import { config, linkPath, fingerprint, interfaces, writePrivate } from '../src/link.mjs';
import { call } from '../src/rpc.mjs';
import { destinations } from '../src/routes.mjs';
import { digest } from '../src/ledger.mjs';
process.umask(0o077);
const get=name=>readFileSync(join(root,name),'utf8');
const cfg=JSON.parse(get('device.json'));
const hashes=JSON.parse(get('manifest.json'));
for(const file of ['src/server.mjs','src/space.mjs','src/circuit.mjs','src/atlas.mjs',...atlasFiles.map(n=>'space/connected/'+n),...atlasFonts.map(n=>'web/'+n),'space/server.mjs','space/connected/desk.js','space/connected/assignments.js','space/public/index.html','space/connected/decision.js',
  'space/connected/workflow.js','space/connected/circuit.html','space/connected/circuit.css','space/connected/circuitview.js',
  'space/connected/circuitdata.js','space/connected/circuitdraw.js','space/connected/circuitmap.js','space/connected/circuitloop.js','space/connected/circuitcamera.js',
  'web/inter.woff2','bin/host.mjs','bin/launcher.mjs','bin/mcp.mjs','web/index.html','harness/capability.check.mjs','harness/scope.check.mjs','harness/pacing.check.mjs','harness/review.schema.json','harness/cases.mjs'])
  invariant(hashes[file],'Incomplete release. Current host preserved.');
invariant(cfg.role==='host'&&cfg.port===49322&&destinations(cfg).some(ip=>interfaces().includes(ip)),'This package is for another Mac. Check the LAN address.');
invariant(config().role==='local'||config().role==='host'&&fingerprint(config().peer)===fingerprint(cfg.peer),'Another device is already paired. Stop and review pairing.');
invariant(!existsSync(join(home,'devices/air.key')),'Use this launcher on the desktop Mac only.');
const version=digest(JSON.stringify(hashes)).slice(0,12);
const dir=privateDir(join(home,'builds',version));
for(const [name,sha] of Object.entries(hashes)){
  invariant(/^(?:src|web|bin|harness|space(?:\/(?:public|lib|connected))?)\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(name),'Invalid file location.');
  const bytes=readFileSync(join(root,name));
  invariant(digest(bytes)===sha,'Incomplete bundle. Transfer again.');
  mkdirSync(join(dir,dirname(name)),{recursive:true,mode:0o700});
  if(!existsSync(join(dir,name)))writeFileSync(join(dir,name),bytes,{flag:'wx',mode:0o600});
  invariant(digest(readFileSync(join(dir,name)))===sha,'The local installation has changed. Inspect it before switching.');
}
const test=await run(node,['--input-type=module','-e',
  "import './src/server.mjs';import {verifyRelease,isolated} from './src/verify.mjs';const tests=await verifyRelease();if(!tests.every(t=>t.pass)||(await isolated('', 'capability.check.mjs')).code!==0)process.exitCode=1"],{cwd:dir,timeout:22000});
invariant(test.code===0,'Runtime tests failed on this Mac. Current host preserved.');
console.log('Validated build '+version+' including the runtime harness.');
try{await prepareGemini()}catch(e){console.log(e.message)}
let existing;
try{existing=await call({op:'status'})}catch(e){if(!['ENOENT','ECONNREFUSED'].includes(e.code))throw e}
if(existing){
  invariant(existing.role==='host'&&!existing.running&&!existing.probing&&!existing.jobs.some(j=>j.status==='queued'),'Finish the current task before switching builds.');
  if(existing.jobs.length){
    const restored=await saveBackup(await call({op:'snapshot'},undefined,30000));
    console.log('Verified a private backup of '+restored.tasks+' tasks and '+restored.files+' artifacts.');
  }
  await call({op:'quit'});
  for(let i=0;i<50;i++){
    await new Promise(r=>setTimeout(r,80));
    try{await call({op:'ping'})}catch{break}
  }
}
const last=existsSync(join(home,'current-build'))?readFileSync(join(home,'current-build'),'utf8'):null;
writePrivate(linkPath,JSON.stringify(cfg));
activate(dir);
const start=await run(node,[join(dir,'bin/launcher.mjs'),'--headless'],{cwd:dir,timeout:24000});
if(start.code!==0){
  if(last&&last.startsWith(join(home,'builds')+'/')&&existsSync(join(last,'src/server.mjs'))){
    activate(last);
    const {spawn}=await import('node:child_process');
    const previous=spawn('/usr/bin/caffeinate',['-i',node,join(last,'src/server.mjs')],{cwd:last,stdio:'ignore',detached:true});
    previous.unref();
  }
  throw Error('Could not activate the release. Check service.log.');
}
const live=await call({op:'status'});
invariant(live.devices.host.build===version,'Release did not activate. Check the running host.');
writePrivate(join(home,'current-build'),dir);
console.log('Private host is running · '+version+' · this window may be closed.');
console.log('Public certificate fingerprint');
const {identity}=await import('../src/link.mjs');
console.log((await identity('host')).fingerprint.match(/.{8}/g).join(' '));
console.log(launcher()?'Open Agent Office in Applications to return.':'Use the local Agent Office launcher.');
if(launcher(true))console.log('For host sign-in, open Connect Office Workers in your Applications folder.');
console.log(await register()?'ChatGPT connector ready.':'Check ChatGPT connector settings.');
