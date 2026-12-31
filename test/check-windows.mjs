import assert from 'node:assert/strict';
import { join, isAbsolute } from 'node:path';
import { readFileSync,writeFileSync,existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { certificateRequest,expandCommand,windowsIdentity,install,protectCommand,unprotectCommand } from '../windows/native.mjs';
import { home,privateDir,root } from '../src/paths.mjs';
import { environment,scratch,run } from '../src/process.mjs';
import { identity,peerRequest,serverForPeer,writePrivate } from '../src/link.mjs';
import { responder,listen,call } from '../src/rpc.mjs';

// Optional cross-platform compatibility test, using only throwaway identities and a dummy archive.
const pwsh=process.argv[2];
assert.ok(pwsh&&isAbsolute(pwsh)&&existsSync(pwsh),'Pass the absolute path of a verified PowerShell executable.');
await scratch(async path=>{
  const execute=(source,extra={})=>{
    const env={...environment(),HOME:path,POWERSHELL_TELEMETRY_OPTOUT:'1',POWERSHELL_UPDATECHECK:'Off',...extra};
    const r=spawnSync(pwsh,['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; "+source],
      {cwd:path,encoding:'utf8',timeout:35000,env});
    if(r.status!==0)throw Error('PowerShell operation failed. '+r.stderr?.split('\n').filter(Boolean).slice(0,1).join('').slice(0,160));
    return r.stdout.trim();
  };
  const version=execute('$PSVersionTable.PSVersion.ToString()');
  const cmd=readFileSync(join(root,'windows/Start Qwen.cmd'),'utf8');
  const bootstrap=cmd.match(/-Command "([^"\n]+)"/)?.[1];
  assert.ok(bootstrap?.includes('Get-FileHash'));
  for(const script of [bootstrap,certificateRequest,expandCommand,protectCommand,unprotectCommand]){
    const errors=execute('$t=$null; $e=$null; [void][System.Management.Automation.Language.Parser]::ParseInput($env:SCRIPT_TEST, [ref]$t, [ref]$e); $e.Count',{SCRIPT_TEST:script});
    assert.equal(errors,'0');
  }
  const pcFolder=privateDir(join(path,'Local App Data'));
  // macOS cannot execute Windows DPAPI. Simulate the storage boundary only.
  let protectedForTest;
  const simulated=(source,env)=>{
    if(source===protectCommand){protectedForTest=env.OFFICE_EXPORT_PASS;return 'private-test-handle'}
    if(source===unprotectCommand&&env.OFFICE_SEALED==='private-test-handle')return protectedForTest;
    return execute(source,env);
  };
  const pc=windowsIdentity(pcFolder,simulated);
  const saved=JSON.parse(readFileSync(join(pcFolder,'identity.json'),'utf8'));
  assert.deepEqual(Object.keys(saved).sort(),['der','pfx','wrapped']);
  assert.ok(!JSON.stringify(saved).includes(protectedForTest));
  const again=windowsIdentity(pcFolder,simulated);
  assert.equal(pc.fingerprint,again.fingerprint);
  const air=await identity('air',path),host=await identity('host',path);
  const server=serverForPeer(host,air.cert,responder(()=>({peer:'air'})),responder(()=>({peer:'pc'})));
  server.trustDesktop(pc.cert);
  await listen(server,0,'127.0.0.1');
  try{
    const options=peerRequest(again,host.cert,'127.0.0.1',server.address().port);
    const result=await call({op:'workerPoll'},options,4000);
    assert.equal(result.peer,'pc');
    server.trustDesktop(null);
    await assert.rejects(call({op:'workerPoll'},options,4000));
  }finally{server.close();server.closeAllConnections()}
  const archives=[];
  for(const [i,file] of ['llama-server.exe','cudart64_12.dll'].entries()){
    const dest=join(path,'test '+i+'.zip');
    writeFileSync(join(path,file),'fixture only · never executed');
    assert.equal((await run('/usr/bin/zip',['-q',dest,file],{cwd:path})).code,0);
    archives.push(dest);
  }
  const executable=await install(pcFolder,archives,execute);
  assert.ok(readFileSync(executable,'utf8').startsWith('fixture only'));
  writeFileSync(executable,'changed');
  await assert.rejects(install(pcFolder,archives,execute),/changed/);
  const result={at:Date.now(),platform:process.platform,powershell:version,node:process.versions.node,syntaxChecks:5,dpapi:'syntax and simulated storage only',
    disposableIdentity:true,pcRole:true,revocation:true,dummyArchives:true,realWindows:false,realGpu:false};
  writePrivate(join(privateDir(join(home,'checks')),'pc-compatibility.json'),JSON.stringify(result,null,2));
  console.log(result);
});
