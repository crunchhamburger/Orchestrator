import { readFileSync, writeSync } from 'node:fs';
import { createContext, SourceTextModule, runInContext } from 'node:vm';

const input=JSON.parse(readFileSync(0,'utf8'));
const proposal=input.proposal===true;
const tests=proposal?input.tests:input;
const source=readFileSync('candidate.mjs','utf8');
const output=[];
const required=[...new Set(tests.map(t=>t.fn))];
for(const {args,fn} of tests) {
  const context=createContext(Object.create(null),{codeGeneration:{strings:false,wasm:false}});
  const candidate=new SourceTextModule(source,{context,identifier:'candidate.mjs'});
  if(candidate.moduleRequests.length)throw Error('Imports are not supported for a standalone module.');
  candidate.linkRequests([]);
  candidate.instantiate();
  await candidate.evaluate({timeout:400});
  const keys=Object.keys(candidate.namespace);
  if(keys.length!==required.length||required.some(k=>!keys.includes(k)||typeof candidate.namespace[k]!=='function'))
    throw Error('Export exactly the tested functions: '+required.join(', ')+'.');
  try {
    if(proposal){
      // Only a synchronous declaration can reach this path. Keep invocation,
      // all data and serialization inside the VM. Only a primitive crosses out.
      context.__testedFunction=candidate.namespace[fn];
      const json=runInContext(`(() => {
        const target=globalThis.__testedFunction;
        delete globalThis.__testedFunction;
        const args=JSON.parse(${JSON.stringify(JSON.stringify(args))});
        const stringify=JSON.stringify, finite=Number.isFinite, array=Array.isArray;
        const descriptor=Object.getOwnPropertyDescriptor, has=Object.hasOwn, proto=Object.getPrototypeOf;
        const objectProto=Object.prototype, arrayProto=Array.prototype;
        let value;
        try { value=target(...args) } catch { return null }
        return stringify(value,function(key,v){
          // Reject getters, toJSON conversions, promises and other non-JSON
          // objects. A serialization failure is never an expected throw.
          const original=descriptor(this,key);
          if(!original||!has(original,'value')||original.value!==v)throw 0;
          if(v!==null&&typeof v==='object'){
            const shape=proto(v);
            if(array(v)?shape!==arrayProto:shape!==objectProto&&shape!==null)throw 0;
          }
          if(typeof v==='number'&&!finite(v)||v===undefined||typeof v==='symbol'||typeof v==='function')throw 0;
          return v;
        });
      })()`,context,{timeout:400});
      output.push(json===null?{ok:false,threw:true}:{ok:true,value:JSON.parse(json)});
      continue;
    }
    const local=runInContext('JSON.parse('+JSON.stringify(JSON.stringify(args))+')',context,{timeout:400});
    const target=candidate.namespace[fn];
    const value=await target(...local);
    const json=JSON.stringify(value,(k,v)=>{
      if(typeof v==='number'&&!Number.isFinite(v)||v===undefined||['symbol','function'].includes(typeof v))throw Error('Not a JSON value');
      return v;
    });
    output.push({ok:true,value:JSON.parse(json)});
  }catch{output.push({ok:false})}
}
writeSync(1,JSON.stringify(output));
