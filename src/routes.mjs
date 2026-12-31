// Network changes never change a device's identity. The only permitted destinations
// are the exact private addresses saved locally for the existing certificate pair.
import { interfaces, peerRequest, privateAddress } from './link.mjs';
import { call, listen } from './rpc.mjs';
import { invariant, pilot } from './paths.mjs';

export function destinations(cfg) {
  const choices = Object.hasOwn(cfg, 'alternate') ? [cfg.address, cfg.alternate] : [cfg.address];
  invariant(
    choices.length === new Set(choices).size &&
      choices.every((a) => privateAddress(a) && (a !== '127.0.0.1' || (pilot && choices.length === 1))),
    'Expected distinct, paired private addresses.',
  );
  return choices;
}

// Only a lightweight ping may try a second route. In particular, if the link
// fails after a write, we can't know if it was committed. Never replay it.
export function pairedSender(cfg, cert, request = call) {
  const addresses = destinations(cfg);
  const routes = addresses.map((ip) => peerRequest(cert, cfg.peer, ip, cfg.port));
  let current = routes.length === 1 ? { index: 0 } : null,
    preferred = 0,
    checking = null;
  async function probe() {
    for (const index of [preferred, 1 - preferred]) {
      try {
        const reply = await request({ op: 'ping' }, routes[index], 1800);
        if (reply?.ok === true && reply.role === 'host') {
          preferred = index;
          return (current = { index });
        }
      } catch {}
    }
    throw Object.assign(Error('Neither saved Office address answered.'), { code: 'EHOSTUNREACH' });
  }
  function locate() {
    return (checking ??= probe().finally(() => {
      checking = null;
    }));
  }
  const send = async (input, timeout) => {
    const route = current ?? (await locate()),
      { index } = route;
    try {
      return await request(input, routes[index], timeout);
    } catch (e) {
      // A business-rule error does not invalidate a verified route.
      if (routes.length === 2 && e?.code && current === route) {
        preferred = 1 - index;
        current = null;
      }
      throw e;
    }
  };
  send.index = () => current?.index ?? null;
  return send;
}

// One TLS listener, no wildcard, no new port. Reuse the same server so its
// trusted Air and optional Windows worker cannot diverge across a move.
export function hostRoute(server, cfg, available = interfaces) {
  const addresses = destinations(cfg);
  let pending = null,
    closed = false;
  const active = () => (server.listening ? server.address()?.address : null);
  const close = async () => {
    if (!server.listening) return;
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections?.();
    });
  };
  async function move(initial) {
    const local = () => (pilot && cfg.address === '127.0.0.1' ? [cfg.address] : available());
    const from = active(),
      here = local();
    if (from && here.includes(from)) return;
    if (from) await close();
    if (closed) return;
    const now = from ? local() : here;
    const address = addresses.find((ip) => now.includes(ip));
    if (!address) {
      invariant(!initial, 'Private host address changed. Check pairing.');
      return;
    }
    await listen(server, cfg.port, address);
  }
  return {
    refresh(initial = false) {
      if (closed) return Promise.resolve();
      return (pending ??= move(initial).finally(() => {
        pending = null;
      }));
    },
    async stop() {
      closed = true;
      await pending?.catch(() => {});
      await close();
    },
    index() {
      const n = addresses.indexOf(active());
      return n < 0 ? null : n;
    },
  };
}
