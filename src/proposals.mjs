import { isDeepStrictEqual } from 'node:util';
import { invariant } from './paths.mjs';

// This is intentionally a small input language, not a general JS or Markdown parser.
// Only a single declaration crosses into the existing module sandbox.
const unsupported='Use one standalone named JavaScript function with simple parameters. Extra code, imports and ambiguous blocks cannot be tested here.';
const testsOnly='Only standard node:test examples may accompany the function. Extra code cannot be separated safely.';
const strict=/^(?:'use strict'|"use strict")\s*;\s*/;
const imports=/^import\s+(?:\{\s*test\s*\}|test)\s+from\s+(['"])node:test\1\s*;\s*import\s+assert\s+from\s+(['"])node:assert\/strict\2\s*;\s*/;
const commonTests=/^const\s+test\s*=\s*require\(\s*(['"])node:test\1\s*\)\s*;\s*const\s+assert\s*=\s*require\(\s*(['"])node:assert\/strict\2\s*\)\s*;\s*const\s+\{\s*([\w$]+)\s*\}\s*=\s*require\(\s*(['"])\.\/([\w$]+)(?:\.c?js)?\4\s*\)\s*;\s*/;
const header=/^(export\s+)?function\s+([a-zA-Z_$][\w$]{0,63})\s*\(\s*([a-zA-Z_$][\w$]*(?:\s*,\s*[a-zA-Z_$][\w$]*)*)?\s*\)\s*\{/;
const testHeader=/^test\(\s*(?:'[^'\\\r\n]*'|"[^"\\\r\n]*")\s*,\s*\(\s*\)\s*=>\s*\{/;

function blocks(text) {
  invariant(typeof text==='string'&&text.length<=64000,'The proposal must be under 64,000 characters for local testing.');
  const fences=[...text.matchAll(/^([ \t]*)(```|~~~)([^\r\n]*)\r?$/gm)];
  if(!fences.length)return [text];
  invariant(fences.length===2||fences.length===4,unsupported);
  const out=[];
  for(let i=0;i<fences.length;i+=2){
    const a=fences[i],b=fences[i+1];
    invariant(a[2]==='\x60\x60\x60'&&b[2]===a[2]&&/^(?:js|javascript|mjs|cjs)?$/i.test(a[3].trim())&&!b[3].trim(),unsupported);
    const start=a.index+a[0].length;
    invariant(text[start]==='\n',unsupported);
    out.push(text.slice(start+1,b.index));
  }
  return out;
}

// Scan only unambiguous tokens. In particular, never guess where a regexp,
// template expression, escaped identifier or comment ends.
function bodyEnd(code,start,test=false) {
  const literal=/'(?:[^'\\\r\n]|\\[^\r\n])*'|"(?:[^"\\\r\n]|\\[^\r\n])*"|`(?:[^`$\\]|\\[\s\S]|\$(?!\{)|\$\{\s*(?:[\w$]+|String\([\w$]+\))\s*\})*`|\/\/[^\r\n\u2028\u2029]*|\/\*[\s\S]*?\*\//y;
  let depth=0;
  for(let i=start;i<code.length;i++){
    const ch=code[i];
    if(ch==='{')depth++;
    if(ch==='}'&&--depth===0)return i+1;
    invariant(ch!=='\\',unsupported);
    if(!["'",'"','\x60','/'].includes(ch))continue;
    literal.lastIndex=i;
    if(literal.test(code)){i=literal.lastIndex-1;continue}
    // Simple assertion patterns in discarded tests, e.g. /Unknown status/.
    const pattern=test&&code.slice(i).match(/^\/[\w -]+\//);
    invariant(pattern,'This function uses syntax that cannot be separated safely. Provide a standalone module instead.');
    i+=pattern[0].length-1;
  }
  throw Error(unsupported);
}
function discardTests(rest){
  let count=0;
  while(rest){
    const title=rest.match(testHeader);
    invariant(title&&++count<=100,testsOnly);
    const tail=rest.slice(bodyEnd(rest,title[0].length-1,true));
    const end=tail.match(/^\s*\)\s*;\s*/);
    invariant(end,testsOnly);
    rest=tail.slice(end[0].length);
  }
  invariant(count>0,testsOnly);
}
export function extractProposal(text) {
  const [original,other]=blocks(text);
  const block=original.trim();
  const prefix=block.match(imports)||block.match(strict);
  const code=block.slice(prefix?.[0].length||0);
  const head=code.match(header);
  invariant(head,unsupported);
  const [,esm,fn,params]=head;
  const end=bodyEnd(code,head[0].length-1);
  const declaration=code.slice(0,end);
  invariant(declaration.length<=16000&&!/\b(?:import|require)\b/.test(declaration),'Only self-contained functions under 16,000 characters with no imports can run here.');
  const tail=code.slice(end).trim();
  const common=tail.match(/^module\.exports\s*=\s*(?:\{\s*([\w$]+)\s*\}|([\w$]+))\s*;?$/);
  if(imports.test(block)){
    invariant(esm&&other===undefined,unsupported);
    discardTests(tail);
  }else if(common){
    invariant(!esm&&(common[1]||common[2])===fn,unsupported);
  }else invariant(!tail||tail===';',unsupported);
  if(other!==undefined){
    const extra=other.trim().replace(strict,'');
    const refs=extra.match(commonTests);
    invariant(common?.[1]===fn&&refs?.[3]===fn&&refs[5]===fn,testsOnly);
    discardTests(extra.slice(refs[0].length));
  }
  // Preserve the declaration verbatim. The only generated JS is the export
  // for a plain or CommonJS function, using its already validated identifier.
  const source=declaration+(esm?'':'\nexport { '+fn+' };')+'\n';
  return {fn,arity:params?params.split(',').length:0,format:esm?'ES module':common?'CommonJS':'JavaScript',block:original,declaration,source};
}

export function proposalCases(input,fn){
  invariant(Array.isArray(input)&&input.length>=1&&input.length<=30,'Provide 1–30 examples.');
  const cases=input.map(c=>{
    invariant(c&&typeof c==='object'&&!Array.isArray(c)&&Array.isArray(c.args)&&
      Object.keys(c).every(k=>['fn','args','expected','throws'].includes(k))&&
      (!Object.hasOwn(c,'fn')||c.fn===fn),'Each example needs args and must target '+fn+'.');
    const expected=Object.hasOwn(c,'expected');
    invariant(expected?!Object.hasOwn(c,'throws'):c.throws===true,'Each example needs either expected or throws set to true.');
    return {fn,args:c.args,...(expected?{expected:c.expected}:{throws:true})};
  });
  invariant(cases.some(c=>Object.hasOwn(c,'expected')),'Include at least one example with an expected return value.');
  let json;
  try{json=JSON.stringify(cases)}catch{}
  invariant(json&&json.length<=12000,'Use JSON examples within 12,000 characters.');
  const normalized=JSON.parse(json);
  const bounded=(v,d)=>d<48&&(!v||typeof v!=='object'||Object.values(v).every(x=>bounded(x,d+1)));
  invariant(bounded(normalized,0),'Use fewer than 48 nested levels in your examples.');
  invariant(isDeepStrictEqual(cases,normalized),'Use only plain JSON values and finite numbers.');
  return normalized;
}

// Hand-written examples are independent of the proposed assertions. They
// are suggestions only. The owner must submit the chosen inputs and answers.
export function suggestedCases({fn,arity}){
  if(fn==='compareFiles'&&arity===2)return proposalCases([
    {args:[{'z.js':'21','img/a':'01','lib/b':'04'},{'lib/b':'99','img/a':'01','notes':'11'}],
      expected:[{path:'img/a',status:'identical'},{path:'lib/b',status:'conflict'},{path:'notes',status:'m4Only'},{path:'z.js',status:'new'}]},
    {args:[{},{}],expected:[]},
    {args:[{Z:'1',a:'1'},{}],expected:[{path:'Z',status:'new'},{path:'a',status:'new'}]},
    {args:[{},{toString:'f'}],expected:[{path:'toString',status:'m4Only'}]}
  ],fn);
  if(fn==='summarizeFiles'&&arity===1)return proposalCases([
    {args:[[{path:'z',status:'new'},{path:'doc',status:'conflict'},{path:'lib',status:'identical'},{path:'old',status:'m4Only'},{path:'a',status:'new'}]],
      expected:{counts:{new:2,identical:1,conflict:1,m4Only:1},copyCandidates:['a','z']}},
    {args:[[]],expected:{counts:{new:0,identical:0,conflict:0,m4Only:0},copyCandidates:[]}},
    {args:[[{path:'x',status:'unknown'}]],throws:true},
    {args:[[{path:'x',status:['new']}]],throws:true},
    {args:[[{path:'x',status:'constructor'}]],throws:true}
  ],fn);
  return [];
}
