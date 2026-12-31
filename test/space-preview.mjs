// End-to-end review using an owner-selected backup, isolated sessions and a
// local-only server. Never start the pump or dispatch a model in this test.
import { readFileSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { chromium } from '@playwright/test';
import { home,privateDir } from '../src/paths.mjs';
import { Ledger,digest } from '../src/ledger.mjs';
import { Control } from '../src/control.mjs';
import { importState } from '../src/snapshot.mjs';
import { Sessions,browserServer } from '../src/web.mjs';
import { environment,scratch } from '../src/process.mjs';
import { officeSource } from '../bin/edition.mjs';
const sha=process.argv[2];
assert.match(sha,/^[a-f0-9]{64}$/);
const bytes=readFileSync(join(home,'backups',sha+'.json'));
assert.equal(digest(bytes),sha);
const data=JSON.parse(bytes);
const output=privateDir(join(home,'checks'));
const inspect=process.argv.includes('--inspect');
const phone=process.argv.includes('--phone');
const nogl=process.argv.includes('--list');
await scratch(async dir=>{
  const db=new Ledger(dir);
  const calls=[];
  const noCalls=async()=>{calls.push('forbidden');throw Error('Models disabled.')};
  const host=new Control(db,{name:'Fixture',cpu:'Apple M4',ram:24,claude:true,review:true,gemini:true,qwen:false,harness:true},
    {claude:noCalls,review:noCalls,qwen:noCalls,gemini:noCalls},'host');
  importState(db,data);
  const source=Buffer.from('export const number = 4;'),path='src/value.mjs';
  await host.dispatch({op:'projectSend',project:'Workshop',source:digest('Field fixture'),base:null,
    files:[{path,sha:digest(source),bytes:source.length}],additions:[{path,body:source.toString('base64')}]},'peer');
  const snapshots=data.jobs;
  const room=snapshots.find(j=>j.kind==='room'&&j.status==='reported');
  const example=snapshots.find(j=>j.project===room.project&&j.kind==='module'&&j.status==='verified');
  const proposals=snapshots.filter(j=>j.status==='awaiting_test'&&['compareFiles','summarizeFiles'].some(f=>j.title.includes(f)));
  assert.equal(proposals.length,2);
  const first=await host.dispatch({op:'goal',goal:{nonce:'preview-1',project:room.project,title:'Show who owns the next step',objective:'Make the handoff easy to follow.',success:'All next-step examples pass.',roomId:room.id,taskIds:[example.id]}});
  const second=await host.dispatch({op:'goal',goal:{nonce:'preview-2',project:proposals[0].project,title:'Preview a project transfer',objective:'Identify new and conflicting files without copying anything.',success:'Both functions pass the independent sample checks.',taskIds:proposals.map(j=>j.id)}});
  assert.equal(first.status,'verified');assert.equal(second.status,'attention');
  const folder=privateDir(join(dir,'.agent-office/inbox'));
  const record=['ask','run','end'].map(kind=>JSON.stringify({kind,t:new Date().toISOString(),project:'Workshop',text:'Read a local session',name:'Local session'})).join('\n')+'\n';
  writeFileSync(join(folder,'sample.jsonl'),record);
  const sessions=new Sessions(dir);
  const ops=[],chats=[],previewAt=Date.now()-60000;
  const server=await browserServer(async q=>{
    assert.ok(['status','task','file','testProposal','workerState','freeze','resume','chat','cmux','checkStaged','checkSandbox'].includes(q.op),'Unexpected action');
    ops.push(q.op);
    if(q.op==='chat')chats.push(q);
    if(q.op==='chat'||q.op==='cmux')return {opened:true};
    const response=await host.dispatch(q);
    if(q.op==='status')response.client={cmux:'verified',role:'air',preview:{
      project:'Workshop',at:previewAt,expires:previewAt+900000,action:'conflict',
      rows:[{path:'src/new.js',status:'new'},{path,status:'conflict'}],
      message:'1 conflict blocks this transfer. Nothing will be copied.'
    }};
    return response;
  },sessions,0,{officeDir:officeSource,env:{...environment(),HOME:dir}});
  const address='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({channel:'chrome',headless:true,args:nogl?['--disable-webgl']:['--enable-unsafe-swiftshader']});
  const errors=[];
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},reducedMotion:'reduce'});
  page.on('pageerror',e=>{errors.push(e.message);console.log('Exception',e.message,e.stack?.slice(0,240))});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log('Browser error:',m.text().slice(0,270))}});
  page.setDefaultTimeout(6000);
  const $=s=>page.locator(s);
  const dialog=$('#desk-sheet');
  const find=(n,root=dialog)=>root.getByRole('button',{name:n});
  const click=(s)=>$(s).click();
  const menu=async()=>{if(phone&&!(await $('#desk-goals').isVisible()))await click('#menu')};
  const close=()=>click('#desk-close');
  const capture=async name=>{
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const file=join(output,'desk-'+(phone?'mobile-':nogl?'list-':'')+name+'.png');
    await page.screenshot({path:file});
  };
  try{
    const {ticket}=sessions.permit('ticket');
    await page.goto(address+'/#'+ticket);
    await $('#desk-goals .desk-count').filter({hasText:'2'}).waitFor({state:'attached'});
    await $('#list .s').first().waitFor({state:'attached'});
    await page.waitForFunction(()=>document.querySelectorAll('#list .s').length===12);
    assert.equal(await $('#desk-work').getAttribute('aria-pressed'),'true');
    await capture('space');
    console.log('Connected. Task rows',(await $('#list .s').count()),'List mode',await $('#text').isVisible());
    if(inspect)return;
    if(nogl){
      await $('#text .go').filter({hasText:'Task details'}).first().click();
      await $('#desk-run-tests').waitFor();
      await close();
    }else{
      assert.equal(await $('#text').isVisible(),false,'WebGL unavailable');
      await click('#map');await $('#map[aria-pressed=true]').waitFor();await capture('map');await click('#space');
      await click('#desk-team');await $('.desk-chain').waitFor();await capture('team');
      await find(/^Sandbox/).click();
      await find('Check sandbox').click();
      await dialog.getByText('Self-check passed',{exact:true}).waitFor();
      assert.equal(await dialog.locator('.desk-sandbox .desk-value strong').filter({hasText:/^Passed$/}).count(),3);
      await capture('sandbox');
      await click('#desk-back');
      await find(/Local advice/).click();
      assert.equal(await dialog.getByRole('link',{name:'Windows connection'}).getAttribute('href'),'/console?view=devices');
      await dialog.getByText('No local benchmark recorded yet.',{exact:true}).waitFor();
      await capture('qwen');
      await find('Pause assignments').waitFor();
      await find('Pause assignments').click();await find('Resume assignments').waitFor();
      await find('Resume assignments').click();await find('Pause assignments').waitFor();
      assert.equal(host.workers.disabled.size,0);await close();
      await menu();await click('#desk-settings');await find('Pause queue').waitFor();await capture('settings');
      await find('Pause queue').click();await find('Resume queue').waitFor();await find('Resume queue').click();await find('Pause queue').waitFor();await close();
      await menu();await click('#desk-room');await find(/Design the goal/).click();
      await dialog.getByText('Claude · Counterpoint',{exact:true}).waitFor();await capture('ideas');
      await find(/Recorded goal/).click();await dialog.getByText('Success criteria',{exact:true}).waitFor();
      await dialog.getByText('Model usage',{exact:true}).waitFor();
      assert.equal(await dialog.locator('.desk-preview').count(),0);
      await capture('goal');await close();
      await menu();await click('#desk-goals');
      const preview=dialog.locator('.desk-preview');
      await preview.getByText('1 conflict blocks this transfer. Nothing will be copied.',{exact:true}).waitFor();
      assert.equal(await preview.locator('.desk-value').first().locator('.desk-note').innerText(),path);
      assert.equal(await preview.locator('button').count(),0);
      await preview.scrollIntoViewIfNeeded();
      assert.ok(await preview.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await capture('conflict');
      await find(/Workshop/).click();
      await dialog.getByText('Files rechecked',{exact:true}).waitFor();
      await dialog.getByText(path,{exact:true}).click();
      await dialog.getByText(new RegExp(digest(source))).waitFor();
      await capture('project');
      await click('#desk-back');await find(/Preview a project/).click();await find(/Summarize files/).waitFor();await close();
      await menu();await click('#desk-all');await page.waitForFunction(()=>document.querySelectorAll('#list .s').length===13);
      await menu();await click('#desk-logs');await page.waitForFunction(()=>document.querySelectorAll('#list .s').length===1);
      await menu();await click('#desk-work');await page.waitForFunction(()=>document.querySelectorAll('#list .s').length===12);
      await menu();await click('#astext');await $('#text').waitFor();await capture('list');await click('#shut');
      await menu();await $('#list .s').filter({hasText:'Summarize files'}).click();
      await menu();await $('#list .tree button').filter({hasText:'Sandbox'}).click();await $('#desk-box').waitFor();await capture('box');
      await click('#desk-box');await $('#desk-run-tests').waitFor();await capture('checks');await close();await click('#close');
    }
    for(const j of proposals){
      if(nogl)await $('#text section').filter({hasText:j.title.includes('summarizeFiles')?'Summarize files':'Compare files'}).first().getByText('Task details').click();
      else{await menu();await $('#list .s').filter({hasText:j.title.includes('summarizeFiles')?'Summarize files':'Compare files'}).click();await click('#desk-details')}
      await $('#desk-run-tests').waitFor();
      await click('#desk-run-tests');
      await dialog.getByText('Sandbox passed',{exact:true}).waitFor();
      const current=db.detail(j.id);
      assert.equal(current.status,'verified');
      assert.equal(current.attempt,j.attempt);
      assert.equal(current.sha,j.sha);
      await capture(j.title.includes('summarizeFiles')?'tested-summary':'tested-comparison');
      await find('Activity').click();await dialog.getByText('Task history',{exact:true}).waitFor();await capture('history');
      await find('Evidence').click();await find(/proposal-test-/).first().click();await $('pre.desk-raw').waitFor();
      await close();
    }
    assert.equal(host.status().goals.find(x=>x.id===second.id).status,'verified');
    assert.equal(db.calls().length,data.calls.length);assert.deepEqual(calls,[]);
    if(!nogl){
      await menu();await click('#desk-goals');await find(/Preview a project/).click();await dialog.getByText('2 of 2 build steps tested',{exact:true}).waitFor();
      await close();await menu();await click('#desk-chat');await page.waitForFunction(()=>document.hasFocus());
      assert.ok(ops.includes('chat'));
    }
    const afterActions=ops.length;
    const open=async key=>{
      await page.goto(address+'/office?'+key);
      await dialog.waitFor();
      assert.equal(page.url(),address+'/office?'+key);
    };
    // A paired browser should go straight to that record. The URL persists
    // through pairing, while the short-lived authentication fragment vanishes.
    // Stop the old page's live reader before removing its browser session.
    await page.goto('about:blank');
    await page.context().clearCookies();
    await page.goto(address+'/office?goal='+first.id+'#'+sessions.permit('ticket').ticket);
    await dialog.getByText(first.title,{exact:true}).waitFor();
    assert.equal(page.url(),address+'/office?goal='+first.id);
    await find(/Agent Room discussion/).click();
    await dialog.getByText('Claude · Counterpoint',{exact:true}).waitFor();
    assert.equal(page.url(),address+'/office?ideas='+room.id);
    await close();
    await page.waitForURL(address+'/');
    await open('evidence='+proposals[0].id);
    await dialog.locator('.desk-tabs [aria-pressed=true]').filter({hasText:'Evidence'}).waitFor();
    await dialog.getByText('GPT review · Accepted',{exact:true}).waitFor();
    await find('Activity').click();
    await dialog.getByText('Task history',{exact:true}).waitFor();
    assert.equal(page.url(),address+'/office?activity='+proposals[0].id);
    await page.reload();
    await dialog.getByText('Task history',{exact:true}).waitFor();
    await open('ideas='+room.id);
    await dialog.getByText('Claude · Counterpoint',{exact:true}).waitFor();
    await open('view=sandbox');
    await find('Check sandbox').waitFor();
    await click('#desk-back');
    await dialog.locator('.desk-chief').waitFor();
    assert.equal(page.url(),address+'/office?view=team');
    await page.goto(address+'/office?goal=000000000000');
    await $('.desk-toast').filter({hasText:'not in the current Office'}).waitFor();
    assert.equal(await dialog.isVisible(),false);
    assert.ok(ops.slice(afterActions).every(op=>['status','task','file'].includes(op)));
    for(const [key,button,target] of [
      ['view=settings','Discuss settings',{view:'settings'}],
      ['view=room','Explore an idea in ChatGPT',{view:'room'}],
      ['goal='+second.id,'Discuss in ChatGPT',{goalId:second.id}],
      ['task='+proposals[1].id,'Discuss in ChatGPT',{id:proposals[1].id}]
    ]){
      await open(key);
      await find(button).click();
      await dialog.waitFor({state:'hidden'});
      assert.deepEqual(chats.at(-1),{op:'chat',...target});
    }
    assert.equal(db.calls().length,data.calls.length);assert.deepEqual(calls,[]);
    assert.deepEqual(errors,[]);
    console.log('Paired inspection links and precise conversation handoffs passed.');
    console.log('Verified goals, evidence and both proposal runs. Model calls unchanged.');
  }catch(e){
    await capture('failure');
    console.error('Failure surface:',(await dialog.textContent().catch(()=>''))?.slice(0,330),(await $('#src').textContent({timeout:500}).catch(()=>''))?.slice(0,130));throw e;
  }finally{
    await browser.close();server.close();server.closeAllConnections();host.engine.shutdown();db.close();
  }
});
