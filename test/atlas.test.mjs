import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {atlasIdentity,atlasFiles,atlasFonts,atlasDependencies,expectedShares} from '../src/atlas.mjs';
import {officeSource,originalOffice} from '../bin/edition.mjs';
import {officePath,officeTarget} from '../src/officeLinks.mjs';
import {linkedGoal} from '../src/brief.mjs';
import {root} from '../src/paths.mjs';
import {digest} from '../src/ledger.mjs';
import {Sessions,browserServer} from '../src/web.mjs';
import {lab} from './lab.mjs';

test('the installed usage calculation agrees with the independent host check, including rounding ties',async()=>{
  const {usageShares}=await import(pathToFileURL(join(officeSource,'connected/atlasshares.js')));
  function check(counts){
    const actual=usageShares(...counts);
    assert.deepEqual(actual,expectedShares(counts));
    if(actual)assert.equal(actual[0]+actual[1]+actual[2],100);
  }
  for(let a=0;a<=15;a++)for(let b=0;b<=15;b++)for(let c=0;c<=15;c++)check([a,b,c]);
  const limit=Math.floor(Number.MAX_SAFE_INTEGER/100);
  for(const v of [[2433,13018,692],[2335,13058,692],[limit,0,0],[limit,1,0],[limit-2,1,1],[null,5,0],[2,-1,4]])check(v);
});

test('the workspace link from ChatGPT names a saved task with no executable arguments',()=>{
  const id='111122223333',link='/office?atlas='+id;
  assert.equal(officePath('atlas',id),link);
  assert.deepEqual(officeTarget(link),{type:'atlas',value:id});
  assert.equal(officePath('view','atlas'),'/office?view=atlas');
  assert.equal(new URL(linkedGoal({tasks:[{kind:'module',id}]}).tasks[0].atlasUrl).search,'?atlas='+id);
  for(const value of ['','x','abc?approve','111122223333&op=start','../.env'])assert.equal(officePath('atlas',value),undefined);
  assert.equal(officeTarget(link+'&op=run'),undefined);
});
test('the default paired Office serves only the installed workspace, keeping the earlier links available',async t=>{
  const {base,op}=lab(t);
  const data=originalOffice(),sessions=new Sessions(base);
  const server=await browserServer(q=>op(q.op,q),sessions,0,{officeDir:officeSource,atlasDefault:true});
  t.after(()=>{server.close();server.closeAllConnections()});
  const origin='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(origin+'/space/atlas.js')).status,401);
  assert.match(await (await fetch(origin+'/')).text(),/id="entry"/);
  const response=await fetch(origin+'/connect',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify(sessions.permit('ticket','check'))});
  const headers={cookie:response.headers.get('set-cookie').split(';')[0]};
  const get=s=>fetch(origin+s,{headers});
  const page=await get('/');
  assert.match(page.headers.get('content-security-policy'),/script-src 'self'; style-src 'self'/);
  const html=await page.text();
  assert.match(html,/id="ao-workspace"/);
  assert.doesNotMatch(html,/ style=|<script>|<style>|M4 snapshot|408 passed|Recorded M4 run/);
  for(const path of ['/office','/office?view=atlas','/office?atlas=111122223333'])
    assert.equal(await (await get(path)).text(),html);
  for(const path of ['/office?view=space','/office?view=settings','/office?evidence=111122223333'])
    assert.match(await (await get(path)).text(),/src="\/space\/desk.js"/);
  assert.match(await (await get('/office?view=circuit')).text(),/id="map"/);
  for(const path of ['/office?atlas=111122223333&run=true','/office?view=atlas&start=1'])
    assert.equal((await get(path)).status,404);
  const bytes={'atlas.html':Buffer.from(html)};
  for(const file of [...atlasFiles,...atlasDependencies,...atlasFonts]){
    if(file!=='atlas.html'){
      const url=atlasFonts.includes(file)?'/'+file:'/space/'+file;
      const result=await get(url);assert.equal(result.status,200,url);
      bytes[file]=Buffer.from(await result.arrayBuffer());
    }
    assert.deepEqual(bytes[file],atlasFonts.includes(file)?readFileSync(join(root,'web',file)):data['space/connected/'+file]);
  }
  const manifest=atlasIdentity(n=>bytes[n],digest);
  assert.equal(manifest.atlaswait,digest(bytes['atlaswait.js']));
  for(const file of Object.keys(bytes)){
    const changed=atlasIdentity(n=>n===file?Buffer.from('edited'):bytes[n],digest);
    assert.notEqual(manifest.atlas,changed.atlas);
  }
  const action=await fetch(origin+'/api',{method:'POST',headers:{...headers,origin,'content-type':'application/json'},
    body:JSON.stringify({op:'fieldResult',application:'atlas'})});
  assert.equal(action.status,403);
});
