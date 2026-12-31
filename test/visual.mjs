import { chromium } from '@playwright/test';
import { join } from 'node:path';
import { Sessions,browserServer } from '../src/web.mjs';
import { home, origin, privateDir } from '../src/paths.mjs';
import { call } from '../src/rpc.mjs';
import { strict as assert } from 'node:assert';

const dir=privateDir(join(home,'checks'));
const browser=await chromium.launch({channel:'chrome',headless:true});
const failures=[];
const dimensions=process.argv.slice(2).filter(v=>/^\d+x\d+$/.test(v));
const local=process.argv.includes('--workspace');
const sessions=local?new Sessions(dir):null;
const preview=local?await browserServer(input=>call(input),sessions,0):null;
const address=local?'http://127.0.0.1:'+preview.address().port:origin;
const prefix=local?'preview-':'office-';
try{
  const context=await browser.newContext({viewport:{width:1470,height:890},reducedMotion:'reduce'});
  const page=await context.newPage();
  page.on('pageerror',e=>failures.push(e.message));
  page.on('console',m=>{if(m.type()==='error')failures.push(m.text().slice(0,320))});
  const {ticket}=local?sessions.permit('ticket','check'):await call({op:'ticket',id:'check'});
  await page.goto(address+'/console#'+ticket,{waitUntil:'load'});
  await page.locator('#desk:not([hidden])').waitFor({timeout:6500});
  await page.locator('.vertex').first().waitFor({timeout:4500});
  await page.locator("#tasks").getByRole('button',{name:/Split a project into affordable/}).click({timeout:5000});
  await page.locator('#inspector h1').filter({hasText:'Split a project'}).waitFor({state:'attached',timeout:4000});
  for(const d of dimensions.length?dimensions:['1470x890','1280x800','1024x750','390x844']){
    const [width,height]=d.split('x').map(Number);
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await page.screenshot({path:join(dir,prefix+d+'.png')});
    const report=await page.evaluate(()=>({
      width:document.body.scrollWidth,client:innerWidth,
      canvas:[document.querySelector('canvas').width,document.querySelector('canvas').height],
      overflow:[...document.querySelectorAll('button, input, .kv,h1,#inspector-body,#stage')].filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+3).map(e=>(e.className||e.id||e.tagName)+': '+e.scrollWidth+'/'+e.clientWidth)
    }));
    console.log(d,JSON.stringify(report));
    assert.equal(report.width,report.client);
    if(local)assert.deepEqual(report.overflow,[]);
  }
}finally{
  await browser.close();
  preview?.close();preview?.closeAllConnections();
  if(failures.length)console.log('Browser errors',failures.slice(0,4));
}
assert.deepEqual(failures,[]);
