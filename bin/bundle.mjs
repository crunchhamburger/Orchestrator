import { join, dirname } from 'node:path';
import { originalOffice } from './edition.mjs';
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { home, root, privateDir, invariant } from '../src/paths.mjs';
import { identity, privateAddress, config, fingerprint, writePrivate } from '../src/link.mjs';
import { run, scratch } from '../src/process.mjs';
import { destinations } from '../src/routes.mjs';
import { digest } from '../src/ledger.mjs';
process.umask(0o077);
const address=process.argv[2];
invariant(privateAddress(address)&&address!=='127.0.0.1','Use the Mac’s private LAN address.');
const client=await identity('air');
const role={role:'host',address,port:49322,peer:client.cert};
const controller=config();
if(controller.role==='air' && Object.hasOwn(controller,'alternate')){
  const previous=destinations(controller);
  invariant(previous.includes(address),'Review the saved Office routes before changing the address.');
  role.alternate=previous.find(ip=>ip!==address);
}
const release=privateDir(join(home,'releases'));
await scratch(async dir=>{
  const name='Orchestrator M4';
  const target=join(dir,name);
  mkdirSync(target);
  const hashes={};
  for(const [name,buf] of Object.entries(originalOffice())){
    mkdirSync(join(target,dirname(name)),{recursive:true,mode:0o700});
    writeFileSync(join(target,name),buf,{flag:'wx',mode:0o600});
    hashes[name]=digest(buf);
  }
  for(const section of ['src','harness','web','bin']){
    mkdirSync(join(target,section));
    for(const f of readdirSync(join(root,section)).sort()){
      if(!/^[a-zA-Z0-9_-]+\.(mjs|check\.mjs|js|html|css|woff2|png|svg|schema\.json)$/.test(f))continue;
      if(section==='bin'&&!['activate.mjs','connect.mjs','office.mjs','mcp.mjs','host.mjs','view.mjs','doctor.mjs','backup.mjs','launcher.mjs'].includes(f))continue;
      const relative=section+'/'+f;
      copyFileSync(join(root,relative),join(target,relative));
      hashes[relative]=digest(readFileSync(join(target,relative)));
    }
  }
  writeFileSync(join(target,'device.json'),JSON.stringify(role));
  writeFileSync(join(target,'manifest.json'),JSON.stringify(hashes));
  copyFileSync(join(root,'mac','Start M4 Host.command'),join(target,'Start M4 Host.command'));
  const zip=join(release,'Orchestrator-M4-'+digest(JSON.stringify([role,hashes,digest(readFileSync(join(target,'Start M4 Host.command')))])).slice(0,8)+'.zip');
  if(!existsSync(zip)){
    const r=await run('/usr/bin/zip',['-qrX',zip,name],{cwd:dir});
    invariant(r.code===0,r.errors);
  }
  const verify=join(dir,'extracted');
  mkdirSync(verify);
  const extract=await run('/usr/bin/unzip',['-q',zip,'-d',verify]);
  invariant(extract.code===0,'The archive failed extraction.');
  const working=join(verify,name);
  for(const [file,hash] of Object.entries(hashes))invariant(digest(readFileSync(join(working,file)))===hash,'The package differs from the source.');
  invariant(readFileSync(join(working,'device.json'),'utf8')===JSON.stringify(role),'Invalid target device.');
  const runtime='/Applications/ChatGPT.app/Contents/Resources/node';
  const test=await run(existsSync(runtime)?runtime:process.execPath,['--input-type=module','-e',
    "import {verifyRelease,checkSource,isolated} from './src/verify.mjs';import './src/server.mjs';if((await isolated('', 'capability.check.mjs')).code!==0)throw Error('Sandbox check failed.');const results=await verifyRelease();results.push(await checkSource('export function solve(n){return n+1}','module',[{args:[1],expected:2}]));if(!results.every(r=>r.pass)){console.error(results);process.exitCode=1}"],{cwd:working,timeout:25000});
  invariant(test.code===0,'Archive failed its runtime test. '+test.errors);
  const version=digest(JSON.stringify(hashes)).slice(0,12);
  if(process.argv.includes('--stage')){
    const {homedir}=await import('node:os');
    const target=join(homedir(),'Library/Mobile Documents/com~apple~CloudDocs',name,'Release '+version+'.zip');
    const descriptor=join(target,'../device.json');
    const saved=readFileSync(descriptor,'utf8');
    if(saved!==JSON.stringify(role)&&process.argv.includes('--update-address')){
      const old=JSON.parse(saved),paired=config();
      invariant(paired.role==='air'&&old.address===paired.address&&old.port===paired.port&&
        old.role==='host'&&fingerprint(old.peer)===client.fingerprint&&
        JSON.stringify({...old,address,...(old.alternate===address?{alternate:old.address}:{})})===JSON.stringify(role),'The registered Mac or its public key changed.');
      const keep=join(privateDir(join(home,'backups')),'host-address-'+digest(saved).slice(0,12)+'.json');
      if(!existsSync(keep))writeFileSync(keep,saved,{flag:'wx',mode:0o600});
      invariant(readFileSync(keep,'utf8')===saved,'The previous pairing record was not preserved.');
      writePrivate(descriptor,JSON.stringify(role));
    }
    invariant(readFileSync(descriptor,'utf8')===JSON.stringify(role),'The package is paired to another device.');
    if(!existsSync(target))copyFileSync(zip,target);
    invariant(digest(readFileSync(target))===digest(readFileSync(zip)),'Archive mismatch.');
    console.log('Staged immutable M4 build',version);
  }
  console.log(zip);
  console.log('Release files',Object.keys(hashes).length,'SHA-256',digest(readFileSync(zip)));
});
