// Agent Office: reads agent logs on this computer and shows each session as an orchestrator with its workers.
// It never writes to those logs, sends nothing out, and answers only this computer.
// Two ways in: a local page (npm start), or a pipe to the Mac app (--app), which opens no port at all.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'; import { createHash } from 'node:crypto';
import { claudeLine, claudeSkip, codexLine, codexSkip, inboxLine } from './lib/readers.mjs';
import { makeScanner } from './lib/scan.mjs';
import { names, office, shotOf } from './lib/judge.mjs';
import { addGoal, kept, MOST } from './lib/next.mjs'; import { inside, isCheck } from './lib/rules.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), home = os.homedir();
const DATA = process.env.OFFICE_DATA || path.join(home, '.agent-office'), NAMED = path.join(DATA, 'names.json');
const DEMO = process.argv.includes('--demo'), APP = process.argv.includes('--app');
const tell = APP ? console.error : console.log;   // with the app, only answers go to standard output
// A value that cannot be used falls back to the usual one, and says so.
function setting(name, usual, fits) {
  const text = process.env[name]?.trim(); if (!text) return usual;
  if (fits(Number(text))) return Number(text);
  console.error(`${name} has a value that cannot be used, so it is ${usual}.`); return usual;
}
const PORT = setting('PORT', 4377, n => Number.isInteger(n) && n >= 0 && n <= 65535);
const DAYS = setting('OFFICE_DAYS', 3, n => n > 0 && n <= 90);
const scanner = makeScanner({ days: DAYS, sources: [
  { kind: 'claude', label: 'Claude Code', dir: path.join(process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'projects'), read: claudeLine, skip: claudeSkip },
  { kind: 'codex', label: 'Codex', dir: path.join(process.env.CODEX_HOME || path.join(home, '.codex'), 'sessions'), read: codexLine, skip: codexSkip },
  { kind: 'other', label: 'inbox', dir: path.join(DATA, 'inbox'), read: inboxLine },
] });

// What cannot be rebuilt from the logs: what you accepted, when you last looked, your goals, and earlier runs of scheduled
// jobs. Each has its own small file. It is read again before each change, a damaged one is kept as a copy, and the new one
// is swapped in whole. The Mac app and the local page can be open together, so fresh() notices what the other one saved.
function keeper(name) {
  const file = path.join(DATA, name + '.json'), me = { now: {} }; let at = 0;
  const load = () => {
    let text; try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
    try { const v = JSON.parse(text); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch {}
    fs.copyFileSync(file, file + '.damaged'); return {};
  };
  me.read = () => { me.now = load(); };
  me.fresh = () => { try { const t = fs.statSync(file).mtimeMs; if (t !== at) { me.read(); at = t; } } catch {} };
  me.change = fn => {
    const next = load(), v = fn(next) || next, tmp = `${file}.${process.pid}`; fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
    fs.writeFileSync(tmp, JSON.stringify(v), { mode: 0o600, flush: true }); fs.renameSync(tmp, file); me.now = v;
  };
  return me;
}
const reviews = keeper('reviews'), looks = keeper('looks'), goals = keeper('goals'), runs = keeper('runs'), KEPT = [reviews, looks, goals, runs];

let own = { tests: new Map(), goals: [] }, state = null, readAt = 0, readTo = 0, trouble = '', saved = '', woke = 0, last = Date.now();
// A jump of the clock means the computer slept. Looked at every 5 seconds, so a long scan is not one.
function clock() { const now = Date.now(); if (Math.abs(now - last) > 60e3) woke = now; last = now; return now; }
// Is this folder no longer there? Asked for the few folders whose work is still open, and never for what is in them.
// A disk that is not connected is no reason to call a folder gone. The Mac app leaves out the three folders that
// macOS guards, so it never has to ask you for access.
const looked = new Map(), GUARDED = new RegExp(`^/(?:Volumes|Network)/${APP ? '|^' + home.replace(/[^\w/]/g, '\\$&') + '/(?:Desktop|Documents|Downloads)(?:/|$)' : ''}`);
function gone(dir) {
  const now = Date.now(), was = looked.get(dir); if (was && now - was.t < 60e3) return was.gone;
  let lost = false; if (path.isAbsolute(dir) && !GUARDED.test(dir)) try { fs.statSync(dir); } catch (e) { lost = e.code === 'ENOENT' || e.code === 'ENOTDIR'; }
  if (looked.size > 5000) looked.clear(); looked.set(dir, { t: now, gone: lost }); return lost;
}
// The checks that a project has, from the nearest package.json, but not from outside its repository. Asked only for folders
// with unproved work that no check seen so far would settle. Only the names of the scripts reach the page. null: its
// package.json names none. undefined: there is no package.json that the office can read, or it may not look there.
const ORDER = ['test', 'check', 'typecheck', 'lint', 'build'], told = new Map();
function scripts(dir) {
  if (!path.isAbsolute(dir) || GUARDED.test(dir + '/')) return undefined;
  const now = Date.now(), was = told.get(dir); if (was && now - was.t < 60e3) return was.v;
  // inside() ends at a git worktree: the project around it is another copy, and its tests say nothing about this one.
  let v, odd = false;
  for (let at = dir, i = 0; i < 12 && at !== home && at !== path.dirname(at) && inside(dir, at); at = path.dirname(at), i++) {
    try {
      const file = path.join(at, 'package.json'), st = fs.statSync(file); if (!st.isFile() || st.size > 1e6) throw Error('not a file to read');
      const has = JSON.parse(fs.readFileSync(file, 'utf8'))?.scripts || {};
      const by = ['pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'].find(f => fs.existsSync(path.join(at, f))), tool = by ? by.match(/^\w+/)[0] : 'npm';
      const list = Object.keys(has).filter(n => /^[\w:.-]{1,60}$/.test(n) && typeof has[n] === 'string' && !/no test specified/.test(has[n]) && isCheck(`npm run ${n}`))
        .map(name => ({ name, line: name === 'test' && tool !== 'bun' ? `${tool} test` : `${tool} run ${name}` })), k = x => { const n = ORDER.indexOf(x.name.split(/[:.-]/)[0]); return (n < 0 ? 9 : n) + (ORDER.includes(x.name) ? 0 : .5); };
      if (list.length) { v = { dir: at, list: list.sort((a, b) => k(a) - k(b)) }; break; }
      v = null;
    } catch (e) { odd ||= !/^ENO(?:ENT|TDIR)$/.test(e.code); }
    if (fs.existsSync(path.join(at, '.git'))) break;
  }
  if (odd && !v) v = undefined;
  if (told.size > 2000) told.clear(); told.set(dir, { t: now, v }); return v;
}
// The saved goals, each with the time at which it closed.
const closed = v => kept(v.list).map(g => ({ ...g, done: g.done || own.goals.find(x => x.id === g.id && x.t === g.t)?.done || 0 }));
let named = '', ran = '';   // the sessions' names and the runs of scheduled jobs, as this copy of the office last saved them
function judge() {
  const now = clock();
  const next = office(scanner.sessions(), reviews.now, now, { since: now - DAYS * 864e5, boot: now - os.uptime() * 1000, woke, gone, scripts, looks: looks.now, goals: goals.now.list, past: runs.now });
  state = next; own = next.own; readTo = scanner.readTo;
  // A goal that has closed stays closed, also after the log of that run is gone.
  if (closed(goals.now).some((g, i) => g.done && !kept(goals.now.list)[i].done)) try { goals.change(v => ({ list: closed(v) })); } catch {}
  // Runs that are over are remembered, by a number for each series and never by what they were about. While you go on in a job
  // of an earlier run, that run stays saved as it was. Another copy of the office may judge a run differently, because it may not
  // look into the same folders. So each saves only what is new to itself, or the two would take turns forever.
  const was = (id, r) => (Array.isArray(runs.now[id]) ? runs.now[id] : []).filter(p => p?.from <= r.to && r.from <= p?.to);
  const over = Object.fromEntries(Object.entries(own.runs).map(([id, list]) => [id, list.flatMap(r => /^(?:working|needs)$/.test(r.status) ? was(id, r) : [r])]).filter(([, list]) => list.length)), said = JSON.stringify(over);
  if (said !== ran) try {
    if (Object.entries(over).some(([id, list]) => JSON.stringify(list) !== JSON.stringify(runs.now[id]))) runs.change(v => Object.fromEntries([...Object.entries(v).filter(([id]) => !over[id]), ...Object.entries(over)].slice(-200)));
    ran = said;
  } catch {}
  // Without this file, sessions could change names at the next start. If it cannot be written, that is all that is lost.
  const mine = names.list(), text = JSON.stringify(mine), used = new Set(Object.values(mine));
  if (text !== named) try {
    // Another copy of the office may show sessions that are not here. Keep their names, unless one is in use here.
    let others = []; try { others = Object.entries(JSON.parse(fs.readFileSync(NAMED, 'utf8'))).filter(([id, n]) => !mine[id] && !used.has(n)); } catch {}
    const tmp = `${NAMED}.${process.pid}`; fs.writeFileSync(tmp, JSON.stringify({ ...Object.fromEntries(others), ...mine }), { mode: 0o600 }); fs.renameSync(tmp, NAMED); named = text;
  } catch {}
}
// Judging takes a while when there are many sessions. So it is done when something was read or saved, or after a sleep. When
// nothing has happened, every ten seconds is enough for what only the clock changes, such as a tool that gets no answer, and
// every half a minute when judging is slow.
let judgedOf = [], took = 0;
function update() {
  for (const k of KEPT) k.fresh();
  const of = [scanner.reads, woke, ...KEPT.map(k => k.now)], begin = Date.now();
  if (state && Math.abs(begin - state.now) < Math.max(10e3, Math.min(30e3, took * 20)) && of.every((x, i) => x === judgedOf[i])) { readTo = scanner.readTo; return; }
  judge(); judgedOf = of; took = Date.now() - begin;
}
async function round() {
  await scanner.scan();
  let note = scanner.trouble || saved;
  // Say what kind of error it was, never its text: that can quote a log.
  if (!scanner.loading) try { update(); readAt = Date.now(); } catch (e) { note = `The office could not be updated (${e.name})`; }
  if (note !== trouble && note) console.error(note);
  trouble = note;
}

// The page's own files, by address. Nothing else on this disk can be asked for.
const PUBLIC = path.join(here, 'public'), TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const FILES = new Map(fs.readdirSync(PUBLIC, { recursive: true }).filter(f => TYPE[path.extname(f)]).map(f => ['/' + f.split(path.sep).join('/'), path.join(PUBLIC, f)]));
FILES.set('/', FILES.get('/index.html'));
// Only the page's own files may run, so text from a log can never become code.
const self = APP ? "'self' office:" : "'self'";
const SAFE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin',
  'content-security-policy': `default-src 'none'; script-src ${self}; style-src 'unsafe-inline'; img-src ${self}; connect-src ${self}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` };
const give = (status, type, body = '') => ({ status, headers: { 'content-type': type, ...SAFE }, body });
const say = (status, text) => give(status, 'text/plain', text), json = (v, status = 200) => give(status, 'application/json', JSON.stringify(v));

// One request, from either way in.
async function reply(method, address, body = '') {
  const url = new URL(address, 'http://office'), at = url.pathname;
  if (method === 'GET') {
    if (FILES.has(at)) try { return give(200, TYPE[path.extname(FILES.get(at))], await fs.promises.readFile(FILES.get(at))); } catch { return say(404, 'Not found'); }
    if (at === '/favicon.ico') return give(204, 'image/x-icon');
    if (at === '/api/health') {
      const ok = DEMO || Date.now() - readAt < 30e3;
      return json({ app: 'agent-office', ok, readAt, loading: scanner.loading, trouble, bad: scanner.bad, blank: scanner.blank() }, ok ? 200 : 503);
    }
    if (at === '/api/state') {
      if (DEMO) return say(404, 'demo');
      if (!state) return json({ loading: scanner.loading || { done: 0, total: 0 }, trouble });
      return json({ ...state, readTo, sources: scanner.sources, readAt, trouble });
    }
    if (at === '/api/shot') {
      await scanner.settled();   // a log is left out while it is being read
      const shot = shotOf(scanner.sessions(), url.searchParams.get('id'));
      return shot ? give(200, shot.mime, shot.data) : say(404, 'No screenshot');
    }
  }
  if (method === 'POST' && /^\/api\/(?:review|look|goal)$/.test(at)) {
    if (body.length > 2000) return say(413, 'Too long');
    const { id, lastEdit, undo, t } = JSON.parse(body);
    await scanner.settled();   // never judge a log that is half read
    // You looked at a session, a helper or a scheduled job. t is readTo of the picture you saw: up to there it held everything, so
    // what it did not show yet stays new.
    if (at === '/api/look') {
      if (!state || !Number.isFinite(t) || t <= 0 || t > Date.now()) return say(400, 'Bad request');
      if (![...state.agents, ...state.agents.flatMap(a => a.helpers), ...state.series].some(x => x.id === id)) return say(409, 'It is no longer here');
      try { looks.change(v => { v[id] = Math.max(t, Number(v[id]) || 0); return Object.fromEntries(Object.entries(v).sort((a, b) => a[1] - b[1]).slice(-3000)); }); } catch { return say(500, 'Could not save'); }
      judge(); return json({ ok: true });
    }
    // Make the best next test of a session a goal, or take a goal away again. The office only keeps it. It tells no agent.
    if (at === '/api/goal') {
      const test = own.tests.get(id); let full = false;
      if (undo ? !own.goals.some(g => g.id === id) : !test) return say(409, undo ? 'This goal is gone' : 'There is no test to make a goal of');
      const goal = test && { id: createHash('sha256').update(`${test.name}\n${test.at}\n${test.line}`).digest('hex').slice(0, 12), name: test.name, at: test.at, line: test.line, in: test.in, agent: id, t: Date.now(), done: 0 };
      try { goals.change(v => { const list = closed(v), next = undo ? list.filter(g => g.id !== id) : addGoal(list, goal); full = !next; return { list: next || list }; }); } catch { return say(500, 'Could not save'); }
      if (full) return say(409, `There are ${MOST} open goals already`);
      judge(); return json({ ok: true });
    }
    const a = state?.agents.find(x => x.id === id);
    if (!a || a.lastEdit !== lastEdit) return say(409, 'This work has changed');
    try {
      reviews.change(v => { if (undo) delete v[id]; else v[id] = lastEdit; }); saved = '';
    } catch { return say(500, 'Could not save'); }
    judge(); return json({ ok: true });
  }
  return say(404, 'Not found');
}

async function start() {
  if (DEMO) return;
  try { fs.mkdirSync(path.join(DATA, 'inbox'), { recursive: true, mode: 0o700 }); } catch {}
  try { reviews.read(); } catch { saved = 'Your saved reviews cannot be read'; }
  for (const k of [looks, goals, runs]) try { k.read(); } catch {}
  try { named = fs.readFileSync(NAMED, 'utf8'); names.load(JSON.parse(named)); } catch {}
  setInterval(clock, 5e3); await round();
  for (const s of scanner.sources) tell(`  ${s.kind}: ${s.ok ? s.files + ' logs found' : 'no readable log folder'}`);
  // Two seconds of rest, or nine times as long as judging took, so that it needs about a tenth of one processor. Never more than
  // ten seconds, so an office in which judging takes longer than one second needs more than that.
  const again = () => setTimeout(async () => { await round(); again(); }, Math.min(10e3, Math.max(2000, took * 9))); again();
}

// ---- The local page ----
async function web(req, res) {
  const send = r => { res.writeHead(r.status, r.headers); res.end(r.body); };
  const { port } = server.address(), head = req.headers;
  // Refuse other hosts, so a web page you visit cannot reach this through a DNS trick.
  if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(head.host)) return send(say(403, 'Local only'));
  // Other sites may link to the page, but not load anything from here in the background.
  if (!['same-origin', 'none', undefined].includes(head['sec-fetch-site']) && !(req.url === '/' && head['sec-fetch-dest'] === 'document')) return send(say(403, 'Local only'));
  let body = '';
  if (req.method === 'POST') {
    if (head['x-office'] !== '1') return send(say(404, 'Not found'));   // another page cannot set this
    for await (const d of req) { body += d; if (body.length > 2000) break; }
  }
  send(await reply(req.method, req.url, body));
}
const server = http.createServer((req, res) => { web(req, res).catch(() => { if (res.headersSent) return res.destroy(); const r = say(400, 'Bad request'); res.writeHead(r.status, r.headers); res.end(r.body); }); });
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Agent Office may already be open at http://localhost:${PORT}. To use another port: PORT=4378 npm ${DEMO ? 'run demo' : 'start'}` : `Could not start (${e.code || e.name})`); process.exit(1); });

// ---- The Mac app ----
// One line of JSON in, one line out. See docs/design.md.
async function piped(line) {
  let q; try { q = JSON.parse(line); } catch { return; }
  const r = await reply(q.method, q.path, q.body).catch(() => say(400, 'Bad request'));
  process.stdout.write(JSON.stringify({ id: q.id, status: r.status, headers: r.headers, body: Buffer.from(r.body).toString('base64') }) + '\n');
}

// Open first and read after, so the page can show how far the reading is.
if (APP) {
  const stop = () => process.exit(0); process.stdout.on('error', stop);
  readline.createInterface({ input: process.stdin }).on('line', piped).on('close', stop);   // the app is gone
  start();
} else server.listen(PORT, '127.0.0.1', () => { tell(`Agent Office is open at http://localhost:${server.address().port}`); start(); });
