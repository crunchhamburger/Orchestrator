import test from 'node:test';
import assert from 'node:assert/strict';
import { atlasDemo } from '../bin/atlas-demo.mjs';
import { workspace } from '../agent-office/connected/atlasmodel.js';

test('Atlas demo serves two replayable samples and rejects live operations', async t => {
  const server = atlasDemo();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); server.closeAllConnections(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const call = (op, id) => fetch(origin + '/api', { method: 'POST', body: JSON.stringify({ op, id }) });
  const read = async (op, id) => (await (await call(op, id)).json()).value;
  const info = await read('status');
  assert.equal(info.jobs.length, 2);
  for (const job of info.jobs) {
    const model = workspace(info, await read('task', job.id));
    assert.equal(model.outcome, 'Verified');
    assert.equal(model.logbook.at(-1).name, 'Device confirmed');
    assert.equal(model.matchCount, job.cases.length);
  }
  for (const path of ['/', '/office?atlas=' + info.jobs[0].id, '/space/atlas.js', '/funnel-sans.woff2']) {
    assert.equal((await fetch(origin + path)).status, 200);
  }
  for (const path of ['/bin/atlas-demo.mjs', '/space/desk.js', '/.env', '/api/state']) {
    assert.equal((await fetch(origin + path)).status, 404);
  }
  for (const op of ['chat', 'cmux', 'file', 'start', 'ticket']) {
    assert.equal((await call(op, info.jobs[0].id)).status, 404);
  }
  assert.equal((await call('task', 'deadbeef0000')).status, 404);
});
