import { existsSync,copyFileSync,constants,chmodSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { home,privateDir,mac,invariant,claude } from '../src/paths.mjs';
import { run,scratch,environment,cliStatus } from '../src/process.mjs';
import { call } from '../src/rpc.mjs';
import { authenticatedClaude } from '../src/models.mjs';

const official='https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.4-4620199824064512/darwin-arm/cli_mac_arm64.tar.gz';
const sha512='e250fdfbb7203499e66f1516668378a42695ce4500808cfc2bed571579c0f567d66fd7918c60782021685642cf4ac1ccb371f8785e5b3c69b6ea97b6b43c31e9';
const signature='anchor apple generic and certificate leaf[subject.OU] = "EQHXZ8M8AV"';
const target=join(home,'tools/agy');
const userBinary=join(homedir(),'.local/bin/agy');
export async function prepareGemini(){
  if(existsSync(userBinary))return userBinary;
  invariant(mac&&process.arch==='arm64','Use an Apple silicon Mac for this build.');
  const verify=async binary=>{
    const result=await run('/usr/bin/codesign',['--verify','--strict','-R='+signature,binary],{timeout:20000});
    invariant(result.code===0,'The Google signature check failed. Nothing was installed.');
  };
  if(!existsSync(target))await scratch(async dir=>{
    console.log('Preparing the Google-signed Antigravity CLI in Agent Office.');
    const file=join(dir,'antigravity.tgz');
    const download=await run('/usr/bin/curl',['--fail','--silent','--show-error','--proto','=https','--max-time','155','-o',file,official],{timeout:160000,cwd:dir});
    invariant(download.code===0,'The official Google package was unavailable. The Air can still handle Gemini.');
    const hash=createHash('sha512');
    for await(const chunk of createReadStream(file))hash.update(chunk);
    invariant(hash.digest('hex')===sha512,'The Google download checksum differed. Nothing was installed.');
    const extract=await run('/usr/bin/tar',['-xzf',file,'antigravity'],{cwd:dir,timeout:40000});
    invariant(extract.code===0,'The Google package could not be extracted.');
    const binary=join(dir,'antigravity');
    await verify(binary);
    privateDir(join(home,'tools'));
    copyFileSync(binary,target,constants.COPYFILE_EXCL);
    chmodSync(target,0o700);
  });
  await verify(target);
  return target;
}
async function signIn(program,args,provider){
  const ui=createInterface({input:process.stdin,output:process.stdout});
  const confirm=await ui.question('Open '+provider+' sign-in for this Mac? [y/N] ');
  ui.close();
  if(!/^y(es)?$/i.test(confirm.trim()))return;
  await new Promise((resolve,reject)=>{
    const login=spawn(program,args,{stdio:'inherit',env:environment(),cwd:homedir()});
    login.once('error',reject);
    login.once('exit',code=>{if(code!==0)console.log('Sign-in did not finish. The existing routes are unchanged.');resolve()});
  });
}
async function connect(){
  console.log('Agent Office  ·  Connect workers on this Mac');
  console.log('Use the providers’ own sign-in pages. No account keys are copied between computers.');
  if(!await authenticatedClaude()){
    if(existsSync(claude))await signIn(claude,['auth','login','--claudeai'],'Claude Max');
    else console.log('Install Claude Code from https://code.claude.com and open this shortcut again.');
  }else console.log('Claude Max is ready.');
  try{
    const agy=await prepareGemini();
    if(!await cliStatus(agy,['login','--status'],()=>true))await signIn(agy,['login'],'Google Antigravity');
    else console.log('Gemini is ready.');
  }catch(e){console.error(e.message)}
  try{
    const current=await call({op:'connections'},undefined,18000);
    console.log('Current routes',current.providers);
  }catch{console.log('Open Agent Office, then choose Devices and Recheck devices.')}
}
if(import.meta.main)await connect();
