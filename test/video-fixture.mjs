// An independent frame-only probe for Gemini. This synthetic file has no
// captions, speech, soundtrack, user material or content clues in its name.
// This program generates the fixture locally and does not send it anywhere.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { digest } from '../src/evidence.mjs';
import { home,privateDir } from '../src/paths.mjs';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage();
  const data=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');
    canvas.width=720;canvas.height=432;
    const c=canvas.getContext('2d',{alpha:false});
    const stream=canvas.captureStream(12);
    if(stream.getAudioTracks().length)throw Error('Unexpected sound track');
    const mimeType=['video/mp4;codecs=avc1.42001f','video/mp4','video/webm;codecs=vp8'].find(v=>MediaRecorder.isTypeSupported(v));
    const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:400000});
    const pieces=[];
    const done=new Promise((resolve,reject)=>{
      recorder.ondataavailable=e=>{if(e.data.size)pieces.push(e.data)};
      recorder.onerror=e=>reject(e.error);
      recorder.onstop=resolve;
    });
    const paint=(scene)=>{
      c.fillStyle='white';c.fillRect(0,0,720,432);
      c.beginPath();
      if(scene===0){
        c.fillStyle='#008524';c.moveTo(150,84);c.lineTo(45,300);c.lineTo(255,300);c.closePath();c.fill();
      }else if(scene===1){
        c.fillStyle='#d30088';c.arc(575,122,85,0,Math.PI*2);c.fill();
      }else{
        c.fillStyle='#ff8100';
        for(let k=0;k<3;k++)c.fillRect(262+74*k,117,48,198);
      }
    };
    recorder.start();
    for(let i=0;i<72;i++){
      paint(Math.floor(i/24));
      await new Promise(r=>setTimeout(r,84));
    }
    recorder.stop();await done;
    for(const t of stream.getTracks())t.stop();
    const raw=new Uint8Array(await new Blob(pieces,{type:mimeType}).arrayBuffer());
    let text='';
    for(let i=0;i<raw.length;i+=16000)text+=String.fromCharCode(...raw.subarray(i,i+16000));
    return {encoded:btoa(text),type:mimeType};
  });
  const buffer=Buffer.from(data.encoded,'base64');
  assert.ok(buffer.length>1000&&buffer.length<1000000);
  const output=privateDir(join(home,'checks','gemini-'+Date.now()));
  const file=join(output,'sample.'+(data.type.startsWith('video/mp4')?'mp4':'webm'));
  writeFileSync(file,buffer,{mode:0o600,flag:'wx'});
  console.log(file);console.log(buffer.length,digest(buffer));
}finally{await browser.close()}
