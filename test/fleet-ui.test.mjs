import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { lab } from './lab.mjs';
import { privateDir } from '../src/paths.mjs';
import { fleetViewer } from '../bin/fleet.mjs';
import { Sessions,browserServer } from '../src/web.mjs';

function example(){
  const t=Date.now();
  const activity={
    designer:['read','mobile.css','check','Check widths from 320 to 430 px'],
    builder:['edit','src/sync.js','run','Replay queued changes'],
    tester:['run','npm test','check','12 recurrence cases passed'],
    writer:['read','calendar-permissions.md','edit','Shorten microphone access prompt']
  };
  const helper=(id,job,task,status='finished')=>({
    id:id.toString().padStart(12,'0'),job,task,status,first:t-480000,last:t-(status==='working'?4000:307000),
    log:activity[job]?[1,0].map(i=>({
      kind:activity[job][2*i],text:activity[job][2*i+1],t:t-(status==='working'?9000:307000)-43000*(1-i)-id*1250
    })):[]
  });
  const lead={...helper(1,'builder','Coordinate the calendar launch','working'),project:'Day planner',name:'Maple',kind:'claude',
    helpers:[helper(2,'designer','Check spacing on small screens','working'),helper(3,'builder','Sync calendar changes offline','working'),
      helper(4,'tester','Verify recurring events'),helper(5,'writer','Draft permission prompts')],
    log:['Review the calendar migration','Read src/calendar.js','Check recurrence rules','Compare device layouts','Update agenda view','Run 12 calendar examples','Request a mobile layout check','Review changes from the sync worker']
      .map((text,i)=>({text,kind:['ask','read','check','tool','edit','check','helper','review'][i],t:t-(9-i)*43000})).reverse()};
  const second={...helper(6,'scout','Compare results across two releases','needs'),project:'Search index',kind:'codex',name:'Pepper',why:'Choose the next test.',
    helpers:[helper(7,'builder','Rebuild the test index'),helper(8,'tester','Check ranking changes')]};
  const third={...helper(9,'builder','Prepare a local export','working'),project:'Library',kind:'claude',name:'Acorn',
    helpers:[helper(10,'scout','Locate missing artwork','working'),helper(11,'builder','Normalize book metadata'),helper(12,'tester','Validate the export') ]};
  return {agents:[lead,second,third,{...helper(13,'scout','Record playback shortcuts'),project:'Studio',kind:'codex',name:'Clover'},
    {...helper(14,'designer','Adjust the timeline grid'),project:'Studio',kind:'codex',name:'Tofu'},
    {...helper(15,'writer','Review recording notes'),project:'Studio',kind:'claude',name:'Poppy'}]};
}

test('Fleet follows live sessions and assignments, restores its camera and never dispatches work',async t=>{
  const {base,op,db,complete}=lab(t);
  const job=await complete({title:'Test addition'});
  const counts=[db.calls().length,db.events().length];
  writeFileSync(join(privateDir(join(base,'connected')),'desk.js'),'');
  writeFileSync(join(privateDir(join(base,'public')),'index.html'),'<style></style><script src="live.js" defer></script>');
  let disconnected=false;
  const ops=[];
  const {url,server}=await fleetViewer({officeDir:base,dispatch:async q=>{
    ops.push(q.op);
    if(disconnected)throw Error('Offline');
    if(q.op==='cmux')return {opened:true,id:q.id};
    if(q.op==='status')return {...await op(q.op),client:{cmux:'installed'}};
    return op(q.op,q);
  }});
  const browser=await chromium.launch({channel:'chrome',headless:true});
  t.after(async()=>{await browser.close();server.close();server.closeAllConnections()});
  const errors=[],page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const state=example();
  await page.route('**/api/state',route=>route.fulfill({json:state}));
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(new URL(r.url()).origin!==new URL(url).origin)errors.push('Nonlocal request')});
  const $=s=>page.locator(s),click=s=>$(s).click();
  const shot=async name=>{
    if(!process.env.FLEET_SHOTS)return;
    await page.evaluate(async()=>{await document.fonts.ready});
    await page.screenshot({path:join(process.env.FLEET_SHOTS,name+'.png')});
  };
  await page.goto(url);
  await $('.node').first().waitFor();
  assert(!page.url().includes('#'));
  await page.reload();
  await $('.node').first().waitFor();
  assert.equal(await $('.node').count(),15);
  assert.equal(await $('.wires path').count(),3);
  await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
  assert(await page.evaluate(()=>[...document.images].every(i=>i.complete&&i.naturalWidth)));
  await shot('tree');
  const first='[data-id="000000000001"]';
  const fit=await $('#zoom').innerText();
  const start=await $('#scene').evaluate(n=>n.style.transform);
  await page.mouse.move(6,140);
  await page.mouse.down();
  await page.mouse.move(96,165,{steps:4});
  await page.mouse.up();
  assert.notEqual(await $('#scene').evaluate(n=>n.style.transform),start);
  await click('#fit');
  assert.equal(await $('#scene').evaluate(n=>n.style.transform),start);
  await click('#in');
  assert.notEqual(await $('#zoom').innerText(),fit);
  await page.keyboard.press('0');
  assert.equal(await $('#zoom').innerText(),fit);
  await click(first);
  await $('#detail').waitFor();
  assert.match(await $('#output').innerText(),/Review the calendar migration/);
  assert(await $('#cmux').isHidden());
  await shot('session');
  await click('#split');
  assert.equal(await $('.stream').count(),5);
  await shot('team');
  state.agents[0].helpers[0].log.unshift({kind:'edit',text:'calendar.css',t:Date.now()});
  await $('#panes').getByText('calendar.css').waitFor();
  await click('#panes [data-related="000000000002"]');
  assert(await $('#panes').isHidden());
  assert.match(await $('#title').innerText(),/spacing/);
  await page.keyboard.press('Escape');
  await click('[data-filter="working"]');
  assert.equal(await $('.node').count(),5);
  await click('[data-filter="all"]');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('recurring');
  assert.equal(await $('.node').count(),1);
  await $('#search').fill('absent');
  await click('#clear');
  state.agents[0].task='<img src=x onerror=boom()>';
  await click('#sync');
  await page.getByText(state.agents[0].task,{exact:true}).waitFor();
  assert.equal(await $('.task img').count(),0);
  await click('[data-mode="list"]');
  assert.equal(await $('.row').count(),15);
  await $('#search').fill('not-a-session');
  await click('#clear');
  assert.equal(await $('.row').count(),15);
  state.readAt=Date.now()-31000;
  await click('#sync');
  await $('#notice').waitFor();
  state.readAt=Date.now();
  state.trouble='Partial warning';
  state.agents[0].task='New session label';
  await click('#sync');
  await page.getByText('New session label',{exact:true}).waitFor();
  state.trouble='';
  await click('[data-source="jobs"]');
  await click('.row[data-id="'+job.id+'"]');
  await $('#output .call').first().waitFor();
  assert.match(await $('#output').innerText(),/GPT review/);
  await shot('task');
  disconnected=true;
  await click('#close');
  await click('#sync');
  await $('#notice').waitFor();
  await click('.row');
  assert(await $('#cmux').isDisabled());
  await click('#back');
  disconnected=false;
  await click('#sync');
  await $('#notice').waitFor({state:'hidden'});
  await click('.row');
  await click('#cmux');
  await page.getByText('Task opened in cmux.').waitFor();
  await page.keyboard.press('Escape');
  state.agents[0].task='Coordinate the calendar launch';
  await page.setViewportSize({width:390,height:844});
  await page.reload();
  await $('.row').first().waitFor();
  await shot('phone');
  await click(first);
  await shot('mobilelog');
  await click('#split');
  await shot('mobileteam');
  await click('#back');
  for(const w of [320,390,768,1024]){
    await page.setViewportSize({width:w,height:844});
    await click('[data-mode="tree"]');
    assert(await page.evaluate(()=>document.querySelector('#fleet').scrollWidth<=innerWidth));
    await shot('tree-'+w);
    await click('[data-mode="list"]');
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual([...new Set(ops)],['status','task','cmux']);
  assert.equal(ops.filter(op=>op==='cmux').length,1);
  assert.deepEqual([db.calls().length,db.events().length],counts);
});

test('the paired Fleet page shares console sign-in and opens assignments without an installed reader',async t=>{
  const {base,draft,op,db}=lab(t);
  const job=await draft({title:'Try one example'});
  const sessions=new Sessions(base);
  const server=await browserServer(q=>op(q.op,q),sessions,0,{officeDir:base});
  const browser=await chromium.launch({channel:'chrome',headless:true});
  t.after(async()=>{await browser.close();server.close();server.closeAllConnections()});
  const origin='http://127.0.0.1:'+server.address().port;
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(origin+'/fleet#'+sessions.permit('ticket','check').ticket);
  await page.locator('.node').waitFor();
  assert.equal(page.url(),origin+'/fleet');
  assert(await page.locator('[data-source="sessions"]').isDisabled());
  await page.locator('.node').click();
  await page.locator('#output p').first().waitFor();
  assert.equal(await page.locator('#title').textContent(),job.title);
  assert(await page.locator('#cmux').isHidden());
  await page.goto(origin+'/console');
  await page.getByRole('button',{name:'Fleet',exact:true}).click();
  await page.locator('.node').waitFor();
  assert.equal(page.url(),origin+'/fleet');
  assert.equal(db.job(job.id).status,'draft');
  assert.equal(db.calls().length,0);
});
