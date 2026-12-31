import { invariant } from './paths.mjs';

export const modelName='Qwen4-35B-A3B';
export function localClient(cfg) {
  invariant(Number.isInteger(cfg?.port)&&cfg.port>=1024&&cfg.port<=65535,'Invalid local model port.');
  invariant(typeof cfg.model==='string'&&/^qwen4-35b-a3b[-.\w]*$/i.test(cfg.model),'Expected the approved Qwen4 model.');
  const url='http://127.0.0.1:'+cfg.port;
  async function request(path,signal,body) {
    const response=await fetch(url+path,{method:body?'POST':'GET',redirect:'error',signal,
      headers:{'Content-Type':'application/json',...(cfg.token?{Authorization:'Bearer '+cfg.token}:{})},
      body:body&&JSON.stringify(body)});
    invariant(response.ok,'The local Qwen server returned HTTP '+response.status);
    const out=await response.text();
    invariant(out.length<1000000,'The local reply is too large.');
    return JSON.parse(out);
  }
  const probe=async()=>{
    const list=await request('/v1/models',AbortSignal.timeout(3000));
    return list.data?.some(m=>m.id===cfg.model)===true;
  };
  const answer=async(input,signal,maxTokens=2400)=>{
    invariant(typeof input==='string'&&input.length<=32000,'Shorten this brief for the local worker.');
    invariant(await probe(),'Check the exact Qwen4 model and the private connection.');
    const start=Date.now();
    const limit=AbortSignal.any([signal,AbortSignal.timeout(180000)]);
    if(cfg.context){
      const t=await request('/tokenize',limit,{content:input});
      invariant(Array.isArray(t.tokens)&&t.tokens.length+maxTokens+192<=cfg.context,'Split the request to fit the local context window.');
    }
    const r=await request('/v1/chat/completions',limit,
      {model:cfg.model,messages:[{role:'user',content:input}],max_tokens:maxTokens,temperature:0.25,stream:false});
    const choice=r.choices?.[0],text=choice?.message?.content;
    invariant(choice?.finish_reason!=='length','Local answer was truncated. Reduce scope before retrying.');
    invariant(typeof text==='string'&&text.trim(),'Local model returned no answer.');
    return {answer:text,usage:{model:cfg.model,durationMs:Date.now()-start,inputTokens:r.usage?.prompt_tokens??null,
      outputTokens:r.usage?.completion_tokens??null,tokensPerSecond:r.timings?.predicted_per_second??null}};
  };
  return {probe,answer};
}
