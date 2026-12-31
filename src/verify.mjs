import { writeFileSync, copyFileSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { root, node, mac, invariant, clean } from './paths.mjs';
import { scratch, run } from './process.mjs';
import { digest, exampleMatches } from './evidence.mjs';

export async function isolated(source,check,input='',signal) {
  invariant(['scope.check.mjs','pacing.check.mjs','cases.mjs','capability.check.mjs'].includes(check),'Unknown check.');
  invariant(mac,'Isolated JS checks require the Mac worker.');
  return scratch(async dir=>{
    const cwd=realpathSync(dir);
    writeFileSync(join(cwd,'candidate.mjs'),source,{flag:'wx',mode:0o600});
    copyFileSync(join(root,'harness',check),join(cwd,check));
    const profile='(version 1)(allow default)(deny network*)(deny file-write*)(deny process-fork)(deny file-read-data (subpath "/Users"))(allow file-read-data (literal '+JSON.stringify(realpathSync(node))+') (subpath '+JSON.stringify(cwd)+'))';
    return run('/usr/bin/sandbox-exec',['-p',profile,node,'--permission','--allow-fs-read='+cwd,
      '--experimental-vm-modules','--no-warnings','--no-addons','--disable-proto=throw','--disallow-code-generation-from-strings','--max-old-space-size=64',check],
      {input,cwd,signal,timeout:5000,maxBytes:80000,env:{PATH:'/usr/bin:/bin',HOME:cwd,TMPDIR:cwd}});
  });
}
export async function checkSource(source,kind,cases=[],signal) {
  const sha=digest(source);
  if (kind==='module'||kind==='proposal') {
    const tests=cases.map(({args,fn='solve'})=>({args,fn}));
    const r=await isolated(source,'cases.mjs',JSON.stringify(kind==='proposal'?{proposal:true,tests}:tests),signal);
    if (r.code!==0) {
      const cause=r.errors.split('\n').find(line=>/^(?:[A-Za-z]+)?Error(?: \[\w+\])?: /.test(line))||'The process exited before returning results.';
      return {sha,pass:false,note:'Candidate failed to load or run. '+clean(cause,260)};
    }
    let results;
    try {results=JSON.parse(r.output)}catch{return {sha,pass:false,note:'No valid test output.'}}
    const match=cases.map((c,i)=>exampleMatches(c,results?.[i],kind==='proposal'));
    const pass=Array.isArray(results)&&results.length===cases.length&&match.length>0&&match.every(Boolean);
    const first=match.indexOf(false);
    const detail=first<0?'':'. First failure in '+(cases[first].fn||'solve')+', example '+(first+1)+
      (kind==='proposal'&&cases[first].throws?'. Expected the function to throw.':results[first]?.ok?'. Compare the observed result with the expected value.':'. The function threw or returned a non-JSON value.');
    return {sha,pass,match,results,note:match.filter(Boolean).length+' of '+match.length+' cases matched'+detail};
  }
  invariant(['scope','pacing'].includes(kind),'No executable test defined.');
  const r=await isolated(source,kind+'.check.mjs','',signal);
  return {sha,pass:r.code===0&&r.output.includes('passed 14 checks'),note:clean(r.output||r.errors,400).trim()};
}
export async function verifyRelease(signal) {
  const checks=[];
  for (const name of ['scope','pacing']){
    const source=readFileSync(join(root,'src',name+'.mjs'),'utf8');
    checks.push({name,...await checkSource(source,name,[],signal)});
  }
  return checks;
}

// A fixed local diagnostic, separate from job receipts. A working runner
// has to accept a known match AND distinguish a deliberately wrong example.
export async function sandboxHealth(){
  const result={isolation:false,correctAccepted:false,incorrectRejected:false};
  try{
    const guard=await isolated('','capability.check.mjs');
    result.isolation=guard.code===0&&guard.output.trim()==='Filesystem, process creation and network checks passed';
    if(result.isolation){
      const source='export function solve(a,b){return a+b}';
      const good=await checkSource(source,'module',[{args:[2,3],expected:5}]);
      const bad=await checkSource(source,'module',[{args:[2,3],expected:6}]);
      result.correctAccepted=good.pass===true&&good.match?.[0]===true&&good.results?.[0]?.value===5;
      result.incorrectRejected=bad.pass===false&&bad.match?.[0]===false&&bad.results?.[0]?.value===5;
    }
  }catch{ /* A missing runtime or interrupted runner is never a pass. */ }
  return {...result,at:Date.now(),pass:Object.values(result).every(Boolean)};
}
