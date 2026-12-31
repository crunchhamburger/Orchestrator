import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { destinations, pairedSender, hostRoute } from '../src/routes.mjs';
import { identity, serverForPeer } from '../src/link.mjs';
import { call, responder } from '../src/rpc.mjs';
import { temporary } from './lab.mjs';

// Fixture addresses are labels only. No traffic goes to these IPs.
const first = '192.168.40.17',
  second = '10.3.1.8';
const cfg = { address: first, alternate: second, port: 49322, peer: 'host cert' };
const cert = { key: 'fixture', cert: 'air cert' };
const host = { ok: true, role: 'host' };
const lost = (code = 'ECONNRESET') => Object.assign(Error('server unreachable'), { code });

test('a second route must be distinct and private, with no hostnames, wildcard or localhost', () => {
  assert.deepEqual(destinations({ address: first }), [first]);
  assert.deepEqual(destinations(cfg), [first, second]);
  for (const alternate of [
    first,
    'local',
    'device.local',
    '255.255.255.255',
    '0.0.0.0',
    '192.168.34.0/24',
    '192.168.256.1',
    '127.0.0.1',
    '::1',
    null,
    undefined,
    [],
    {},
    '203.0.113.7',
    '192.168.2.3:443',
  ]) {
    assert.throws(() => destinations({ ...cfg, alternate }));
    assert.throws(() => pairedSender({ ...cfg, alternate }, cert));
  }
  assert.throws(() => pairedSender({ ...cfg, address: '192.168.0.1:777' }, cert));
});

test('legacy addresses send directly with no extra probes or automatic resubmission', async () => {
  const trace = [];
  const send = pairedSender(
    { address: first, port: 49322, peer: cfg.peer },
    cert,
    async (input, req, timeout) => {
      trace.push([input.op, req.host, timeout]);
      throw lost();
    },
  );
  await assert.rejects(send({ op: 'draft' }, 5000), { code: 'ECONNRESET' });
  assert.deepEqual(trace, [['draft', first, 5000]]);
  assert.equal(send.index(), 0);
});

test('concurrent requests share one pinned route check, and only an authenticated host receives payloads', async () => {
  const trace = [];
  const send = pairedSender(cfg, cert, async (input, req, timeout) => {
    assert.equal(req.ca, cfg.peer);
    assert.equal(req.cert, cert.cert);
    assert.equal(req.key, cert.key);
    assert.equal(req.servername, 'office-host.internal');
    assert.equal(req.rejectUnauthorized, true);
    assert.equal(req.minVersion, 'TLSv1.3');
    assert.equal(req.agent, false);
    trace.push([input.op, req.host]);
    if (input.op === 'ping') {
      assert.deepEqual(Object.keys(input), ['op']);
      assert(timeout <= 2000);
      await wait(3);
      return req.host === first ? { ok: true, role: 'air' } : host;
    }
    assert.equal(req.host, second);
    return input.v;
  });
  const results = await Promise.all(Array.from({ length: 12 }, (_, v) => send({ op: 'draft', v })));
  assert.deepEqual(
    results,
    Array.from({ length: 12 }, (_, i) => i),
  );
  assert.equal(send.index(), 1);
  assert.deepEqual(trace.slice(0, 2), [
    ['ping', first],
    ['ping', second],
  ]);
  assert.equal(trace.length, 14);
  assert.deepEqual(
    trace.slice(2),
    Array.from({ length: 12 }, () => ['draft', second]),
  );
});

test('a reply lost after a write invalidates the route without ever repeating the write', async () => {
  const trace = [];
  let writes = 0,
    accessible = first;
  const send = pairedSender(cfg, cert, async (input, req) => {
    trace.push([input.op, req.host]);
    if (req.host !== accessible) throw lost('EHOSTDOWN');
    if (input.op === 'start') {
      writes++;
      accessible = second;
      throw lost('ABORT_ERR');
    }
    return input.op === 'ping' ? host : { writes };
  });
  await assert.rejects(send({ op: 'start' }), { code: 'ABORT_ERR' });
  assert.equal(send.index(), null);
  assert.deepEqual(trace, [
    ['ping', first],
    ['start', first],
  ]);
  assert.deepEqual(await send({ op: 'status' }), { writes: 1 });
  assert.deepEqual(trace.slice(2), [
    ['ping', second],
    ['status', second],
  ]);
  assert.equal(send.index(), 1);
  accessible = first;
  await assert.rejects(send({ op: 'workerPoll' }), { code: 'EHOSTDOWN' });
  assert.deepEqual(await send({ op: 'status' }), { writes: 1 });
  assert.equal(send.index(), 0);
  assert.equal(writes, 1);
});
test('a failed health probe cannot turn into an assignment and a rejected job never changes routes', async () => {
  const trace = [];
  let online = false;
  const send = pairedSender(cfg, cert, async (input, req) => {
    trace.push([input.op, req.host]);
    if (!online) throw lost();
    if (input.op === 'ping') return host;
    if (input.op === 'start') throw Error('Review still required');
    return true;
  });
  await assert.rejects(send({ op: 'start' }), { code: 'EHOSTUNREACH' });
  assert.deepEqual(trace, [
    ['ping', first],
    ['ping', second],
  ]);
  online = true;
  await assert.rejects(send({ op: 'start' }), /Review still required/);
  assert.equal(send.index(), 0);
  await send({ op: 'status' });
  assert.deepEqual(trace.slice(2), [
    ['ping', first],
    ['start', first],
    ['status', first],
  ]);
});

class Simulated extends EventEmitter {
  bound = [];
  closed = 0;
  listening = false;
  constructor() {
    super();
  }
  address() {
    return this.listening ? { address: this.bound.at(-1) } : null;
  }
  listen(port, addr, ready) {
    assert(!this.listening);
    assert.equal(port, 49322);
    assert([first, second].includes(addr));
    setImmediate(() => {
      if (this.deny) {
        this.emit('error', lost('EADDRNOTAVAIL'));
        return;
      }
      this.bound.push(addr);
      this.listening = true;
      ready();
    });
  }
  close(cb) {
    assert(this.listening);
    this.listening = false;
    this.closed++;
    setImmediate(() => cb());
  }
}
test('the listener follows only two paired addresses and closes when neither is present', async () => {
  const server = new Simulated();
  let local = ['10.1.1.5'];
  const route = hostRoute(server, cfg, () => local);
  await assert.rejects(route.refresh(true), /Check pairing/);
  assert.equal(server.listening, false);
  local.push(second);
  await route.refresh(true);
  assert.equal(route.index(), 1);
  local.push(first);
  await route.refresh();
  assert.deepEqual(server.bound, [second]);
  local = [first, '192.168.1.1'];
  await Promise.all([route.refresh(), route.refresh(), route.refresh()]);
  assert.deepEqual(server.bound, [second, first]);
  assert.equal(server.closed, 1);
  local = ['10.1.1.5'];
  await route.refresh();
  assert(!server.listening);
  assert.equal(route.index(), null);
  local = [second];
  server.deny = true;
  await assert.rejects(route.refresh(), { code: 'EADDRNOTAVAIL' });
  assert(!server.listening);
  server.deny = false;
  await route.refresh();
  assert.equal(route.index(), 1);
  await route.stop();
  await route.refresh();
  assert.deepEqual(server.bound, [second, first, second]);
  assert.equal(server.closed, 3);
});
test('shutdown during a move does not reopen the old or new listener', async () => {
  const server = new Simulated();
  let local = [first];
  const route = hostRoute(server, cfg, () => local);
  await route.refresh(true);
  local = [second];
  await Promise.all([route.refresh(), route.stop()]);
  assert.equal(server.listening, false);
  assert.equal(server.closed, 1);
  assert.deepEqual(server.bound, [first]);
});

test(
  'real TLS survives a listener move, retains the PC role and refuses a different Mac before dispatch',
  { timeout: 30000 },
  async (t) => {
    const [desktop, air, other, pc] = await Promise.all(
      ['host', 'air', 'host', 'windows'].map((role) => identity(role, temporary(t))),
    );
    const events = [];
    const peer = serverForPeer(
      desktop,
      air.cert,
      responder((input) => {
        events.push(input.op);
        return input.op === 'ping' ? host : { task: 'example' };
      }),
      responder(() => ({ worker: true })),
    );
    peer.trustDesktop(pc.cert);
    let unexpected = 0;
    const wrong = serverForPeer(
      other,
      air.cert,
      responder(() => {
        unexpected++;
        return host;
      }),
    );
    await new Promise((resolve, reject) => wrong.once('error', reject).listen(0, '127.0.0.1', resolve));
    t.after(() => wrong.close());
    // Virtual NIC labels. Both real TLS sockets listen solely on loopback.
    let addr;
    const adapter = {
      get listening() {
        return peer.listening;
      },
      address: () => (peer.listening ? { address: addr } : null),
      once: (event, listener) => peer.once(event, listener),
      off: (event, listener) => peer.off(event, listener),
      close: (callback) => peer.close(callback),
      closeAllConnections: () => peer.closeAllConnections(),
      listen(port, ip, done) {
        assert.equal(port, 49322);
        peer.listen(0, '127.0.0.1', () => {
          addr = ip;
          done();
        });
      },
    };
    const locally = { ...cfg, peer: desktop.cert };
    let available = [first];
    const route = hostRoute(adapter, cfg, () => available);
    t.after(() => route.stop());
    const io = (input, options, timeout) => {
      const server = options.host === addr && peer.listening ? peer : wrong;
      return call(input, { ...options, host: '127.0.0.1', port: server.address().port }, timeout);
    };
    const send = pairedSender(locally, air, io);
    const pcRequest = (ip) =>
      io(
        { op: 'workerPoll' },
        {
          host: ip,
          port: 49322,
          agent: false,
          cert: pc.cert,
          key: pc.key,
          ca: desktop.cert,
          servername: 'office-host.internal',
          minVersion: 'TLSv1.3',
          rejectUnauthorized: true,
        },
        3000,
      );
    await route.refresh(true);
    assert.deepEqual(await send({ op: 'draft' }), { task: 'example' });
    assert.deepEqual(await pcRequest(first), { worker: true });
    available = [second];
    await route.refresh();
    await assert.rejects(send({ op: 'start' }));
    assert.equal(send.index(), null);
    assert.deepEqual(await send({ op: 'status' }), { task: 'example' });
    assert.equal(send.index(), 1);
    assert.deepEqual(await pcRequest(second), { worker: true });
    peer.trustDesktop(null);
    available = [];
    await route.refresh();
    await assert.rejects(send({ op: 'start' }));
    await assert.rejects(send({ op: 'draft' }), { code: 'EHOSTUNREACH' });
    available = [first];
    await route.refresh();
    assert.deepEqual(await send({ op: 'status' }), { task: 'example' });
    assert.equal(send.index(), 0);
    await assert.rejects(pcRequest(first));
    assert.deepEqual(events, ['ping', 'draft', 'ping', 'status', 'ping', 'status']);
    assert.equal(unexpected, 0);
  },
);

test('a late failure from a previous connection cannot unset a newly verified route', async () => {
  let release;
  const waiting = new Promise((resolve) => {
    release = resolve;
  });
  let firstUp = true;
  const send = pairedSender(cfg, cert, async (input, req) => {
    if (input.op === 'ping') {
      if (!firstUp && req.host === first) throw lost();
      return host;
    }
    if (input.op === 'old') {
      await waiting;
      throw lost();
    }
    if (input.op === 'fail') throw lost();
    return true;
  });
  await send({ op: 'status' });
  const old = assert.rejects(send({ op: 'old' }), { code: 'ECONNRESET' });
  firstUp = false;
  await assert.rejects(send({ op: 'fail' }));
  await send({ op: 'status' });
  assert.equal(send.index(), 1);
  firstUp = true;
  await assert.rejects(send({ op: 'fail' }));
  await send({ op: 'status' });
  assert.equal(send.index(), 0);
  release();
  await old;
  assert.equal(send.index(), 0);
});
