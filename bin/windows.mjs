import { join } from 'node:path';
import { writeFileSync,copyFileSync,readFileSync,existsSync } from 'node:fs';
import { home,root,privateDir,invariant } from '../src/paths.mjs';
import { config,fingerprint } from '../src/link.mjs';
import { digest } from '../src/ledger.mjs';
import { run,scratch } from '../src/process.mjs';
const cfg=config();
invariant(cfg.role==='air'&&cfg.peer,'Pair the Air to the M4 first.');
process.umask(0o077);
await scratch(async path=>{
  const name='Agent Office Qwen';
  const out=privateDir(join(path,name));
  const entries=['windows/native.mjs','windows/station.mjs','windows/assets.mjs',
    ...['paths','link','rpc','qwen','process','pull'].map(m=>'src/'+m+'.mjs')];
  privateDir(join(out,'src'));privateDir(join(out,'windows'));
  const hashes={};
  for(const entry of entries){
    copyFileSync(join(root,entry),join(out,entry));
    hashes[entry]=digest(readFileSync(join(out,entry)));
  }
  const command=readFileSync(join(root,'windows/Start Qwen.cmd'),'utf8').replace(/\r?\n/g,'\r\n');
  writeFileSync(join(out,'Start Qwen.cmd'),command);
  const publicConfig={address:cfg.address,port:cfg.port,peer:cfg.peer};
  invariant(!/PRIVATE KEY/.test(JSON.stringify(publicConfig)),'The kit can only contain public information.');
  writeFileSync(join(out,'office-host.json'),JSON.stringify(publicConfig));
  const id=digest(JSON.stringify([hashes,command,publicConfig])).slice(0,12);
  const destination=join(privateDir(join(home,'releases')),'Qwen-Windows-'+id+'.zip');
  if(!existsSync(destination)){
    const zip=await run('/usr/bin/zip',['-qrX',destination,name],{cwd:path});
    invariant(zip.code===0,'Could not build the Windows kit.');
  }
  const extract=privateDir(join(path,'check'));
  invariant((await run('/usr/bin/unzip',['-q',destination,'-d',extract])).code===0,'Check the archive.');
  for(const entry of entries){
    invariant(digest(readFileSync(join(extract,name,entry)))===hashes[entry],'Archive mismatch.');
    invariant((await run(process.execPath,['--check',entry],{cwd:join(extract,name)})).code===0,'Review '+entry);
  }
  const app=JSON.parse(readFileSync(join(extract,name,'office-host.json'),'utf8'));
  invariant(fingerprint(app.peer)===fingerprint(cfg.peer),'Incorrect host certificate.');
  console.log(destination);
  console.log('Verified '+entries.length+' JS modules and M4 public certificate. No model files or private keys included.');
});
