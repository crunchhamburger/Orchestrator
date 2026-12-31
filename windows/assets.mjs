import { createHash } from 'node:crypto';
import { rename,stat,statfs } from 'node:fs/promises';
import { existsSync,createReadStream,createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { invariant } from '../src/paths.mjs';

const release='https://github.com/ggml-org/llama.cpp/releases/download/b13368/';
const repo='https://huggingface.co/ggml-org/Qwen4-35B-A3B-GGUF/resolve/3491e7cd686ae33d406931faf76db98fc6cb9c06/';
const row=(base,name,size,sha)=>({name,size,sha,url:base+name});
export const packages=[
  row(release,'llama-b13368-bin-win-cuda-12.4-x64.zip',389543210,'3295675782a69300436556f588fc56c3bd09200c6c9a259aca1114c0bcd56654'),
  row(release,'cudart-llama-bin-win-cuda-12.4-x64.zip',391443627,'8c79a9b226de4b3cacfd1f83d24f962d0773be79f1e7b75c6af4ded7e32ae1d6')
];
export const weights=[
  row(repo,'Qwen4-35B-A3B-Q4_K_M-00001-of-00003.gguf',10948032,'3541f3a49fa532033534566924d059f408365636fb0bb7e43743e3a1868e972c'),
  row(repo,'Qwen4-35B-A3B-Q4_K_M-00002-of-00003.gguf',27989660224,'5adee87dac6970b651dae0221d822f8ffbe99f3dbd49b9f654c750ae091a0634'),
  row(repo,'Qwen4-35B-A3B-Q4_K_M-00003-of-00003.gguf',4897230240,'70d8ede707bb6c36bdd91c3d728b76378e61a991177cdcc7b65bee70dde5f5e7')
];
const size=async p=>{try{return (await stat(p)).size}catch(e){if(e.code==='ENOENT')return 0;throw e}};
export async function checkSpace(dir,items) {
  const {bsize,bavail}=await statfs(dir);
  let remaining=0;
  for(const item of items){
    const file=join(dir,item.name);
    remaining+=Math.max(0,item.size-Math.max(await size(file),await size(file+'.part')));
  }
  return {remaining,available:bsize*bavail,sufficient:bsize*bavail>remaining+5*1024**3};
}
export async function shaFile(path) {
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(path))hash.update(chunk);
  return hash.digest('hex');
}
export async function obtain(dir,item,progress=()=>{},get=fetch) {
  invariant(/^https:\/\//.test(item.url)&&/^[\w.-]+$/.test(item.name)&&!item.name.startsWith('.'),'Invalid asset location.');
  const file=join(dir,item.name),temp=file+'.part';
  const exists=existsSync(file);
  let offset=exists?await size(file):await size(temp);
  if(!exists&&offset<item.size){
    const r=await get(item.url,{headers:offset?{Range:'bytes='+offset+'-'}:{},redirect:'follow',signal:AbortSignal.timeout(8*3600000)});
    invariant(r.ok&&(!r.url||r.url.startsWith('https://')),'Download failed. HTTP '+r.status+'. Run the launcher again to resume.');
    if(r.status===206)invariant(r.headers.get('content-range')?.startsWith('bytes '+offset+'-'),'Incorrect partial download range.');
    else offset=0;
    let loaded=offset,last=0;
    const monitor=new Transform({transform(chunk,_,next){
      loaded+=chunk.length;
      if(loaded>item.size)return next(Error('Unexpected download size.'));
      if(Date.now()-last>3000){last=Date.now();progress(item.name,loaded/item.size)}
      next(null,chunk);
    }});
    await pipeline(r.body,monitor,createWriteStream(temp,{flags:offset?'a':'w',mode:0o600}));
  }
  const input=exists?file:temp;
  invariant(await size(input)===item.size,'Incomplete file '+item.name+'. Check available space and run again.');
  progress(item.name,1);
  if(await shaFile(input)!==item.sha){
    if(!exists)await rename(input,input+'.invalid-'+Date.now());
    throw Error('Checksum mismatch. The file was not installed. Check '+input);
  }
  if(!exists)await rename(temp,file);
  return file;
}
export function serveArgs(model,tokenFile,port){
  return ['--model',model,'--alias','Qwen4-35B-A3B','--host','127.0.0.1','--port',String(port),'--api-key-file',tokenFile,
    '--fit','on','--fit-target','1280','--ctx-size','8192','--parallel','1','--lazy-mode','auto',
    '--reasoning','off','--offline','--no-mmproj','--no-ui','--verbosity','2'];
}
