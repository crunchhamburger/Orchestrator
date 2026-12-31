// Follows the log files: finds them, reads new lines as they arrive, keeps one session per file.
import fs from 'node:fs'; import fsp from 'node:fs/promises'; import path from 'node:path'; import { createHash } from 'node:crypto';
import { newSession } from './readers.mjs'; import { clean } from './rules.mjs';
const EMPTY = Buffer.alloc(0), PIECE = 4 << 20;

async function walk(dir, depth = 0, out = []) {
  for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && depth < 5) await walk(p, depth + 1, out).catch(x => { if (x.code !== 'ENOENT') out.lost = x.code || x.name; });
    else if (e.isFile() && e.name.endsWith('.jsonl')) out.push(p);
  }
  return out;
}

// The id is made from the whole path, because two logs can share a file name.
// Claude Code keeps helper logs in <session>/subagents/, next to <session>.jsonl.
export function openSession(file, kind) {
  const id = createHash('sha256').update(file).digest('hex').slice(0, 12);
  return newSession(id, kind, file.replace(/\.jsonl$/, ''), file.match(/^(.*)[\\/]subagents[\\/]/)?.[1] || '');
}

// Beside a helper's log, Claude Code keeps a small file with the few words that say what it is for, and the call that started it.
async function label(file, s) {
  if (s.kind !== 'claude' || !s.parent || s.named) return;
  try { const o = JSON.parse(await fsp.readFile(file.replace(/\.jsonl$/, '.meta.json'), 'utf8')); s.named = clean(o.description, 110); s.by = String(o.toolUseId || ''); } catch {}
}

// sources: [{ kind, label, dir, read, skip }]
export function makeScanner({ sources, days = 3, now = Date.now }) {
  const files = new Map();   // path -> { src, lead, m, size, at, tail, rest, s, whole, missed }
  let pass = 0, fullAt = 0, running = null, walkNotes = [];
  // readTo: every log that can be read has been read at least up to this moment. Quiet ones are read less often, so it lags behind by some seconds.
  const me = { loading: { done: 0, total: 0 }, sources: [], trouble: '', bad: 0, reads: 0, readTo: 0 };
  const since = () => now() - days * 864e5;

  async function find() {
    const notes = [], found = [];
    for (const src of sources) {
      let list = null, ok = true;
      try { list = await walk(src.dir); if (list.lost) notes.push(`Part of the ${src.label} logs cannot be read (${list.lost})`); }
      catch (e) { ok = false; if (e.code === 'ENOENT') list = []; else notes.push(`The ${src.label} logs cannot be read (${e.code || e.name})`); }
      for (const p of list || []) if (!files.has(p)) files.set(p, { src, lead: p.replace(/[\\/]subagents[\\/].*$/, '.jsonl'), m: 0, size: 0, at: 0, tail: EMPTY, rest: EMPTY, s: null, whole: false, missed: false });
      const seen = new Set(list);
      if (list) for (const [p, f] of files) if (f.src === src && !seen.has(p)) files.delete(p);   // moved or deleted
      found.push({ kind: src.kind, ok, files: seen.size });
    }
    me.sources = found; walkNotes = notes;
  }

  function line(f, b) {
    // Many big lines are of no use here. Their first bytes tell, so they are not parsed.
    if (!b.length || f.src.skip?.test(b.toString('latin1', 0, 400))) return;
    try { const o = JSON.parse(b.toString('utf8')); if (o && typeof o === 'object') f.src.read(f.s, o); } catch { me.bad++; }
  }

  async function pull(file, f) {
    const h = await fsp.open(file), size = f.size;
    try {
      // If the bytes before our place have changed, the log was rewritten: start again.
      const was = Buffer.alloc(f.tail.length);
      if (was.length) await h.read(was, 0, was.length, f.at - was.length);
      if (!f.s || size < f.at || !was.equals(f.tail)) Object.assign(f, { at: 0, tail: EMPTY, rest: EMPTY, s: openSession(file, f.src.kind) });
      f.whole = false; me.reads++;
      while (f.at < size) {
        // Read at least as much as is left over, so one very long line is not copied again and again.
        const kept = f.rest.length, want = Math.min(Math.max(PIECE, kept), size - f.at);
        const buf = Buffer.allocUnsafe(kept + want); f.rest.copy(buf);
        const { bytesRead } = await h.read(buf, kept, want, f.at); if (!bytesRead) break;
        f.at += bytesRead;
        const all = buf.subarray(0, kept + bytesRead); let a = 0;
        for (let b; (b = all.indexOf(10, a)) >= 0; a = b + 1) line(f, all.subarray(a, b));
        f.rest = Buffer.from(all.subarray(a)); f.tail = Buffer.from(all.subarray(-64));
      }
      await label(file, f.s); f.whole = true;
    } finally { await h.close(); }
  }

  async function run() {
    // Every fifth scan looks for new logs and at quiet ones. In a slow office, any scan that comes ten seconds after the last such one.
    if (Math.abs(now() - fullAt) > 10e3) pass = 0;
    const full = pass++ % 5 === 0, began = now(), start = since(), due = [], looked = [];
    if (full) { fullAt = began; await find(); }
    for (const [file, f] of files) {
      if (!full && now() - f.m > 15 * 60e3) continue;   // quiet logs are looked at on every fifth scan
      let st; try { st = fs.statSync(file); f.missed = false; } catch (e) { f.missed = e.code !== 'ENOENT'; continue; }
      const same = f.whole && st.size === f.at && st.mtimeMs === f.m;
      f.m = st.mtimeMs; f.size = st.size; looked.push([file, f, same]);
    }
    // A session and its helpers stay or leave together. Otherwise a helper's failed check would just expire.
    const live = new Set([...files.values()].filter(f => f.m >= start).map(f => f.lead));
    for (const [file, f, same] of looked) {
      if (!live.has(f.lead)) { if (f.s) Object.assign(f, { at: 0, tail: EMPTY, rest: EMPTY, s: null, whole: false }); }
      else if (!same) due.push([file, f]);
    }
    if (me.loading) me.loading = { done: 0, total: due.length };
    for (const [file, f] of due) {
      try { await pull(file, f); } catch (e) { f.missed = e.code !== 'ENOENT'; }
      if (me.loading) me.loading.done++;
    }
    const missed = [...files.values()].filter(f => f.missed).length;
    me.trouble = [...walkNotes, ...(missed ? [`${missed} log${missed > 1 ? 's' : ''} could not be read`] : [])].join('. ');
    me.loading = null; if (full) me.readTo = began;
  }

  return Object.assign(me, {
    scan() { return running ||= run().catch(e => { pass = 0; me.trouble = `Reading the logs stopped (${e.code || e.name})`; }).finally(() => { running = null; }); },
    settled: () => running || Promise.resolve(),
    // Only logs that are read to the end: half a log can look proved when it is not.
    sessions: () => {
      const start = since(), whole = [...files.values()].filter(f => f.whole && f.s.last), live = new Set(whole.filter(f => f.s.last >= start).map(f => f.lead));
      return whole.filter(f => live.has(f.lead)).map(f => f.s);
    },
    // Big logs with nothing we understand: an early sign that a tool changed its log format.
    blank: () => [...files.values()].filter(f => f.whole && f.at > 1e5 && !f.s.seen).length,
  });
}
