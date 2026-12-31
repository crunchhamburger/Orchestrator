// Decide each agent's state and what it has proved. XP comes from proof only.
import os from 'node:os'; import path from 'node:path'; import { clean, cmdText, covers, inside, isCheck, jobOf as workOf, real } from './rules.mjs';
import { JOB, remember, runs, series } from './daily.mjs'; import { goalsOf, nextTest } from './next.mjs'; import { shared } from './shared.mjs';
const MIN = 60e3, HOME = os.homedir();
export const XP = { proof: 50, fix: 30, shot: 10 };
const ASKING = new Set(['AskUserQuestion', 'ExitPlanMode', 'request_user_input']);

// Proof is worked out event by event, so it never depends on old events that were dropped.
// due: folders with changes that nothing has proved yet, and how many edits each holds.
// spots: every folder with a change, when its latest one began and ended, and when this session itself last edited there.
// seen: files that changed while a command of this session ran, although maybe by someone else. lost: older ones were dropped up to here.
export const newProof = () => ({ state: 'none', due: new Map(), spots: new Map(), seen: [], lastEdit: 0, editStart: 0, lost: 0, failing: new Map(), passed: new Map(), fixed: false, shotDue: false, proofs: [], fixes: [], xp: [] });
// A check speaks for changes in the folder it ran in, and below. One that ran in another project, or in a
// copy of this one, proves nothing here: the log cannot show that the copy holds the last change.
// '' is a folder that the log does not tell. undefined comes from events that never name folders.
const reaches = (at, dir) => at === undefined || (!!at && !!dir && inside(dir, at));
// Can a pass in folder at clear a failure in folder was? If the log does not tell where it failed, only a pass that
// speaks for this session's changes can.
const sameSpot = (p, at, was) => was === undefined || reaches(at, was) || (was === '' && (at === '' || !places(p).length || places(p).some(d => reaches(at, d))));
const blocks = (f, dir) => !f.at || !dir || inside(dir, f.at);
const places = p => [...p.spots.keys(), ...p.seen.map(x => path.dirname(x.file))];
const near = (p, f) => !f.at || places(p).some(d => blocks(f, d));
// A failure in another folder of the project counts too, where only a check of the whole project speaks for the changes.
const wide = (p, f) => {
  const all = [...p.passed.values()], over = o => !!o.at && inside(f.at, o.at); if (!all.some(over)) return false;
  // When the latest change in each folder began, also of files that were only seen to change.
  const last = new Map([...p.spots].map(([d, x]) => [d, x.began ?? x.start]));
  for (const x of p.seen) { const d = path.dirname(x.file); last.set(d, Math.max(last.get(d) ?? 0, x.began ?? x.from)); }
  return [...last].some(([d, t]) => all.some(o => over(o) && reaches(o.at, d)) && !all.some(o => !over(o) && reaches(o.at, d) && o.t >= t));
};
// The failed checks that may say something about this session's changes. Until each has passed, nothing is proved.
export const doubts = p => p.failing.size ? [...p.failing.values()].filter(f => near(p, f) || wide(p, f)) : [];
// Those that surely do. Only they show a failed check: it has to be certain that a check failed, and where.
// one: how many checks of a command were marked so. As long as all of them stand, one of them has surely failed. Once one is
// settled, or lies in a folder that is not this work's, nobody knows about the others.
// A change in a folder that nobody knows makes no failure elsewhere certain.
export const broken = p => {
  const sure = doubts(p).filter(f => f.sure && f.at !== '' && (f.at === undefined || places(p).some(d => d && blocks(f, d))));
  return sure.filter(f => !f.one || sure.filter(g => g.one && g.t === f.t).length === f.one);
};
const open = p => p.due.size > 0 || p.seen.some(x => !x.proved);
const stateOf = p => !p.lastEdit && !p.seen.length ? 'none' : broken(p).length ? 'failed' : open(p) || doubts(p).length ? 'unproven' : 'proved';

export function prove(p, e) {
  if (e.note || !/^(edit|check|shot)$/.test(e.kind)) return p;   // a document needs no check
  const from = e.from ?? e.t, checks = [e.of ?? ''].flat().map((name, i) => ({ name, at: e.at?.[i], t: e.t, result: e.got?.[i] ?? e.result }));
  if (e.kind === 'edit') {
    const dirs = e.dirs ?? [''];
    dirs.forEach((d, i) => {   // one edit counts once, also when it touches several folders
      const was = p.spots.get(d); p.due.set(d, (p.due.get(d) || 0) + (!e.shell && !i));
      p.spots.set(d, { start: Math.max(was?.start ?? 0, from), end: Math.max(was?.end ?? 0, e.t), own: e.shell ? was?.own ?? 0 : e.t });
    });
    // A file changed by a shell command reopens the work, but earns nothing.
    if (!e.shell) p.shotDue = true;
    if (dirs.length) { p.lastEdit = Math.max(p.lastEdit, e.t); p.editStart = Math.max(p.editStart, from); }
    for (const x of e.seen || []) p.seen.push({ ...x, from: x.from ?? from, since: e.since ?? from, end: e.t, proved: false });
    // Too many to keep apart: the oldest are taken as this session's own.
    for (const x of p.seen.splice(0, Math.max(0, p.seen.length - 300))) { p.lost = Math.max(p.lost, x.end); prove(p, { t: x.end, from: x.from, kind: 'edit', shell: true, dirs: x.proved || x.theirs ? [] : [path.dirname(x.file)] }); }
  } else if (e.kind === 'check') {
    // A failure is old news when the same check has passed in a run that began after this one ended, or that covers
    // an edit made since this one began. Two runs side by side both count.
    const bad = checks.filter(c => /^(?:fail|one|maybe)$/.test(c.result) && ![...p.passed.values()].some(o => covers(o.name, c.name) && sameSpot(p, o.at, c.at) && (o.t >= e.t || from < o.edit)));
    // A pass speaks only for folders whose last edit had begun before it did.
    const good = checks.filter(c => c.result === 'pass'), red = broken(p), before = [...p.spots].filter(([, x]) => x.start <= from); let edits = 0;
    for (const c of good) {
      const key = `${c.name}\n${c.at}`;
      if (!(p.passed.get(key)?.t > from)) p.passed.set(key, { ...c, t: from, edit: Math.max(0, ...before.filter(([d]) => reaches(c.at, d)).map(([, x]) => x.start)) });
      for (const [k, f] of p.failing) if (from >= f.t && covers(c.name, f.name) && sameSpot(p, c.at, f.at)) { p.failing.delete(k); p.fixed ||= red.includes(f) && before.some(([d, x]) => x.own > f.t && blocks(f, d)); }
    }
    // Each kind of failure has its own entry, so a guess never replaces what is certain. Nor does an older failure that comes in later, from a helper.
    for (const c of bad) {
      const certain = `${c.name}\n${c.at}`, one = certain + '\n1', key = c.result === 'maybe' ? certain + '\n?' : c.result === 'one' ? one : certain;
      if (p.failing.get(key)?.t > c.t || (c.result === 'one' && p.failing.get(certain)?.t > c.t)) continue;
      if (c.result === 'fail' && !(p.failing.get(one)?.t > c.t)) p.failing.delete(one);   // now it is known which one it was
      p.failing.set(key, { name: c.name, at: c.at, t: c.t, sure: c.result !== 'maybe', one: c.result === 'one' ? checks.filter(x => x.result === 'one').length : 0 });
    }
    // A failure anywhere below the folder of a pass counts too, so a lint of the whole project cannot hide its failing tests.
    const left = [...p.failing.values()], proves = d => !(p.spots.get(d)?.start > from) && good.some(c => reaches(c.at, d) && !left.some(f => blocks(f, d) || (c.at && inside(f.at, c.at))));
    for (const [d, n] of p.due) if (proves(d)) { edits += n; p.due.delete(d); }
    for (const x of p.seen) if (from >= x.from && proves(path.dirname(x.file))) x.proved = true;
    if (edits) { p.proofs.push(e.t); p.xp.push([e.t, XP.proof]); if (p.fixed) { p.fixes.push(e.t); p.xp.push([e.t, XP.fix]); } }
    if (good.length && (edits || (!p.failing.size && !p.due.size))) p.fixed = false;
  } else if (e.kind === 'shot' && p.shotDue) { p.shotDue = false; p.xp.push([e.t, XP.shot]); }
  p.state = stateOf(p);
  return p;
}
export const proofOf = events => events.reduce(prove, newProof());

const inner = p => /^(exec|wait)$/.test(p.tool);   // Codex: other commands run inside this one
const waitsOf = (s, boot) => [...s.pending.values()].filter(p => p.t > boot && !p.old);
// The question a session has asked you, when, and what it lets you choose from, if that can be read.
function questionOf(s, boot = 0) {
  if (s.asked) return { t: s.askedAt || s.last, text: `Asked: ${s.asked}`, ask: { text: s.asked, choices: s.askedQ?.choices || [], more: s.askedQ?.more || 0 } };
  const p = waitsOf(s, boot).find(p => ASKING.has(p.tool)); return p ? { t: p.t, text: p.q ? `Asked: ${p.q.text}` : 'Asked you a question.', ask: p.q || null } : null;
}
// A tool that has had no answer for so long that it may wait for your approval. Helpers, and sessions that approve by
// themselves, never wait for you. A slow tool there is just slow.
const stuckOf = (s, now, { boot = 0, woke = 0 } = {}) => !s.helper && !s.auto && waitsOf(s, boot).find(p => !/^(Agent|Task|Workflow|WebSearch|TaskOutput|BashOutput|wait_agent|sleep)$/.test(p.tool) && now - Math.max(p.t, woke, inner(p) ? s.last : 0) > (p.cmd || inner(p) ? 5 : 2) * MIN);
const RECENT = 12 * 60 * MIN;
// boot: when the computer started. woke: when it last woke up. A question from more than 12 hours ago
// no longer calls you. It comes back as 'older'.
export function statusOf(s, now, { boot = 0, woke = 0 } = {}) {
  // A call from before a restart, or from before your latest message, is no longer running.
  const waits = waitsOf(s, boot), recent = now - s.last < RECENT, q = questionOf(s, boot);
  if (q) return now - q.t < RECENT ? ['needs', q.text] : ['quiet', q.text, 'older'];
  if (s.stopped && recent && !s.helper && now - s.last > 2 * MIN) return ['needs', `Stopped by an error: ${s.stopped}`];
  const old = stuckOf(s, now, { boot, woke });
  if (old && recent) return ['needs', `${old.tool} has had no answer for ${Math.round((now - old.t) / MIN)} min. It may need approval.`];
  if (s.ended) return ['finished', [...s.background.values()].some(p => p.t > boot && now - p.t < 60 * MIN) ? 'A background command has not reported back.' : ''];
  const first = waits[0], mins = first ? Math.round((now - first.t) / MIN) : 0;
  if (first && mins < 30) return ['working', mins > 1 ? `${first.tool} has been running for ${mins} min.` : ''];
  return s.last > boot && now - s.last < (s.turn ? 60 : 4) * MIN ? ['working', ''] : ['quiet', ''];
}

// Helpers sit with the session that started them, so there is one orchestrator for each session you opened.
export function teams(sessions) {
  const byKey = new Map(sessions.map(s => [s.kind + s.key, s])), out = new Map();
  for (const s of sessions) {
    let top = s;
    for (let i = 0; i < 9 && top.parent; i++) { const up = byKey.get(top.kind + top.parent); if (!up) break; top = up; }
    if (!out.has(top)) out.set(top, []);
    if (top !== s) out.get(top).push(s);
  }
  return out;
}
const newest = team => team.map(s => s.shot).filter(Boolean).sort((a, b) => b.t - a.t)[0] || null;
export function shotOf(sessions, id) {
  for (const [s, helpers] of teams(sessions)) if (s.id === id) return newest([s, ...helpers]);
  return null;
}

const WORST = ['none', 'proved', 'unproven', 'failed'], worse = (a, b) => WORST.indexOf(b) > WORST.indexOf(a) ? b : a;
// Did another session surely change this file while the command ran that saw it change? Then it is that session's work.
// Once found, it stays so, also after that session has left the office.
function blame(sessions) {
  const files = new Set(sessions.flatMap(s => s.proof.seen.map(x => real(x.file)))), by = new Map();
  if (files.size) for (const s of sessions) for (const [f, times] of s.claims) if (files.has(f)) by.set(f, [...(by.get(f) || []), [s, times]]);
  return (s, x) => x.theirs ||= (by.get(real(x.file)) || []).some(([o, times]) => o !== s && times.some(([from, to]) => from <= x.end && to >= x.since));
}
// What was changed in a folder that is no longer there cannot be checked any more. It stops counting once a later
// check of this session's other changes has passed, but earns nothing. A failure in there is no alarm.
function bury(q, gone) {
  const lost = new Set([...q.due.keys(), ...[...q.failing.values()].map(f => f.at), ...q.seen.filter(x => !x.proved).map(x => path.dirname(x.file))].filter(d => d && gone(d))); if (!lost.size) return;
  const live = places(q).filter(d => d && !gone(d)), since = Math.max(0, ...[...q.passed.values()].filter(o => live.some(d => reaches(o.at, d))).map(o => o.t));
  for (const d of q.due.keys()) if (lost.has(d) && q.spots.get(d).end <= since) q.due.delete(d);
  for (const [k, f] of q.failing) if (lost.has(f.at)) f.t <= since ? q.failing.delete(k) : q.failing.set(k, { ...f, sure: false, one: 0 });
  for (const x of q.seen) if (lost.has(path.dirname(x.file)) && x.end <= since) x.proved = true;
}
// Every check whose folder is known: [{ s, name, at, from, t, pass, line, in }]. of: checks holds the last run of each name, and
// tries the last run of each command.
const callsOf = (sessions, of) => sessions.flatMap(s => [...s[of].values()].flatMap(c => [c.of].flat().map((name, i) => ({ s, name, at: c.at?.[i], from: c.from ?? c.t, t: c.t, pass: (c.got?.[i] ?? c.result) === 'pass', line: c.line?.[i], lines: c.lines?.[i], in: c.in?.[i] })))).filter(c => c.at);
// A check judges everything the team changed in its folder before it began, whoever ran it. This
// works on copies: only a session or helper that checked its own work earns XP.
function judged(team, others, passes, gone) {
  const checks = team.flatMap(x => [...x.checks.values()].map(c => [x, c])).sort((a, b) => a[1].t - b[1].t);
  return team.map(x => {
    const p = x.proof, seen = p.seen.filter(f => !others(x, f)).map(f => ({ ...f, from: f.end, began: f.from })), lastEdit = Math.max(p.lastEdit, ...seen.map(f => f.end));
    const q = { ...p, seen, lastEdit, editStart: lastEdit, due: new Map(p.due), spots: new Map([...p.spots].map(([d, at]) => [d, { start: at.end, end: at.end, began: at.start }])),
      failing: new Map(p.failing), passed: new Map(p.passed), proofs: [], fixes: [], xp: [] };
    for (const [by, c] of checks) if (by !== x) prove(q, c);
    // Another session has passed the same check there since. Then the failure is over, but nothing here is proved by it.
    for (const [k, f] of q.failing) if (f.at && passes.some(c => c.from >= f.t && !team.includes(c.s) && covers(c.name, f.name) && reaches(c.at, f.at))) q.failing.delete(k);
    bury(q, gone); q.state = stateOf(q); return q;
  });
}
// What the chart shows of one session: when it was at work, how its checks went, and what its own changes rest on.
// one: at least one of the checks in by has surely failed, and nobody knows which. before: they ran before the last change here.
function trace(s, q) {
  let by = [], one = false, before = false; const own = new Set(s.proof.passed.values());
  if (q.state === 'failed') {
    by = broken(q); if (by.every(f => f.one)) one = new Set(by.map(f => f.name)).size > 1; else by = by.filter(f => !f.one);
    before = by.every(f => [...q.spots].some(([d, x]) => blocks(f, d) && x.end > f.t) || q.seen.some(x => !x.proved && blocks(f, path.dirname(x.file)) && x.end > f.t));
  } else if (q.state === 'proved') {   // the checks that began after the latest change in a folder they speak for. Another one's check must have begun after the change was made
    by = [...q.passed.values()].filter(o => [...q.spots].some(([d, x]) => reaches(o.at, d) && o.t >= (own.has(o) ? x.began ?? x.start : x.end)) || q.seen.some(x => x.proved && reaches(o.at, path.dirname(x.file)) && o.t >= x.from)).sort((a, b) => b.t - a.t);
  }
  const names = [...new Set(by.map(o => o.name))];
  return { first: s.first, last: s.last, runs: s.runs, marks: s.marks, proof: q.state, openEdits: [...q.due.values()].reduce((a, b) => a + b, 0), by: one ? names : names.slice(0, 2), one, before };
}
// The session without its helpers. Its log also names files that changed while a helper worked. Where that helper's own log
// shows the change, it is the helper's. Otherwise it stays here, so that it does not vanish: theirs.
const meets = (times, x) => !!times && times.some(([from, to]) => from <= x.end && to >= x.since);
const shows = (h, x) => meets(h.claims.get(real(x.file)), x) || meets(h.vague.get(real(path.dirname(x.file))), x) || h.proof.seen.some(y => y.file === x.file && y.since <= x.end && y.end >= x.since);
function alone(s, q, crew) {
  const seen = q.seen.filter(x => !(x.helper && crew.some(h => shows(h, x))));
  const mine = { ...q, seen, lastEdit: Math.max(s.proof.lastEdit, ...seen.map(x => x.end)) }; mine.state = stateOf(mine);
  return { ...trace(s, mine), theirs: !s.proof.spots.size && seen.length > 0 && seen.every(x => x.helper) };
}
// What it is doing. says: the step it is at, in its own words, if it has touched its list since you last wrote. does: what
// the log shows, which is the call that still runs, or else the last thing it did.
function doing(s, status, boot) {
  const live = status === 'working' || status === 'needs', k = live && s.stepsAt && s.stepsAt >= s.promptAt ? s.steps.findIndex(x => x.state === 'now') : -1, x = s.steps[k];
  const p = live && waitsOf(s, boot).filter(p => !inner(p)).at(-1), e = s.events.findLast(e => !/^(?:ask|say)$/.test(e.kind));
  const [kind, text] = !p ? [] : p.files ? ['edit', p.files.slice(0, 3).map(f => f.split(/[\\/]/).pop()).join(', ')] : p.cmd ? [isCheck(p.cmd) ? 'check' : 'run', p.cmd] : ASKING.has(p.tool) ? ['question', p.q?.text || ''] : [/^(?:Agent|Task|Workflow)$/.test(p.tool) ? 'helper' : 'tool', p.tool];
  return { says: x ? { text: x.text, at: k + 1, of: s.steps.length, t: x.t } : null, does: p ? { kind, text: p.cmd ? cmdText(p.cmd) : clean(text, 140), t: p.t, running: true } : e ? { kind: e.kind, text: e.text, t: e.t, running: false, ...(e.result && { result: e.result }), ...(e.ok === false && { ok: false }) } : null };
}
const stepsOf = s => s.steps.map(({ text, state, t }) => ({ text, state, t }));
// What is new since you last looked, for a session or a whole team. since is 0 if you never did: then it is everything.
// least: older news were dropped, so there may be more. others: did someone else change this file? crew: the helpers, whose own
// logs may show a change.
const COUNT = { edit: 'edits', passed: 'passed', failed: 'failed', unclear: 'unclear', question: 'questions', step: 'steps' };
function changed(team, crew, others, since = 0) {
  const out = { since, edits: 0, passed: 0, failed: 0, unclear: 0, questions: 0, steps: 0, helpers: team.filter((s, i) => i && crew.includes(s) && s.first > since).length, files: [], more: 0, least: team.some(s => s.lost > since || s.proof.lost > since) }, files = new Map(), counted = new Map();
  const file = (f, t) => files.set(f, Math.max(t, files.get(f) || 0));
  for (const s of team) {
    const had = new Set(); for (const [t, what] of s.news) if (t > since) { out[COUNT[what]]++; if (what === 'edit') had.add(t); }
    for (const [f, times] of s.claims) { const t = times.at(-1)[1]; if (t > since) file(f, t); }
    // Files that changed while one of its commands ran, and that nobody else surely changed. What changed while a helper worked
    // is counted where a log shows it: in the helper's, or as its own. Only what no log shows is counted here.
    for (const x of s.proof.seen) {
      const f = real(x.file); if (x.end <= since || (x.helper && (s.claims.get(f)?.at(-1)[1] > since || crew.some(h => h !== s && shows(h, x)))) || others(s, x)) continue;
      // Every command that ran at that moment lists the same change, so the whole team counts it once.
      const spans = counted.get(f) || counted.set(f, []).get(f), twice = spans.some(([from, to]) => from < x.end && to > x.since); spans.push([x.since, x.end]);
      file(f, x.end); if (!twice && !had.has(x.end)) { had.add(x.end); out.edits++; }
    }
  }
  const all = [...files].sort((a, b) => b[1] - a[1]); out.files = all.slice(0, 3).map(([f]) => path.basename(f)); out.more = Math.max(0, all.length - 3); return out;
}
const brief = list => list.map(({ t, kind, text, result, ok }) => ({ t, kind, text, result, ok }));
const helperStatus = (h, now, boot) => h.ended ? 'finished' : !h.stopped && h.last > boot && now - h.last < (h.turn ? 60 : 15) * MIN ? 'working' : 'quiet';

const NAMES = `Mochi Biscuit Waffle Pudding Noodle Tofu Nugget Pickle Peanut Muffin Toast Dumpling Churro Pretzel Truffle Cocoa Maple Miso Sprout Acorn Clover Pebble
  Button Domino Marble Gizmo Widget Sprocket Doodle Bubbles Pippin Bamboo Coconut Crumpet Custard Fudge Ginger Honeydew Jellybean Kiwi Lychee Mango Nutmeg Olive Papaya
  Pepper Popcorn Radish Ravioli Sesame Snickers Sorbet Taffy Taro Tater Turnip Walnut Yuzu Boba Brioche Cashew Cricket Dimple Figgy Gnocchi Hazel Juniper Kumquat Latte
  Macaron Marzipan Nori Oatmeal Parsnip Pom Praline Quill Rhubarb Scooter Soba Socks Tango Tinker Topper Twig Udon Wasabi Whisk Ziggy Zucchini`.split(/\s+/);
// A session keeps its name while it is here. Two never share one: the later one takes the next free
// name, or a number when all are taken. hint is the name that an inbox agent gives itself.
const given = new Map();
function nameOf(id, hint = '') {
  const had = given.get(id); if (had?.startsWith(hint)) return had;   // an inbox agent may say its name later
  let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const taken = new Set(given.values()), n = NAMES.length, i = hint ? -1 : NAMES.findIndex((_, k) => !taken.has(NAMES[(h + k) % n]));
  const first = hint || NAMES[(h + Math.max(i, 0)) % n]; let name = first;
  for (let k = 2; taken.has(name); k++) name = `${first} ${k}`;
  given.set(id, name); return name;
}
// The server keeps these for the next start. Only names from the list above: an inbox name is someone else's text.
const ours = n => typeof n === 'string' && NAMES.includes(n.replace(/ \d+$/, ''));
export const names = { load: o => { for (const [id, n] of Object.entries(o)) if (ours(n)) given.set(id, n); }, list: () => Object.fromEntries([...given].filter(([, n]) => ours(n))) };
// What a session is for: what the session and its helpers have changed most. seen: changed files that count as theirs.
function jobOf(team, seen) {
  if (team[0].kind === 'other' || JOB.test(team[0].title)) return 'owl';
  const more = seen.map(f => workOf(f.file)), sum = k => team.reduce((n, s) => n + s.did[k], 0) + more.filter(x => x === k).length;
  const [job, times] = ['builder', 'designer', 'writer'].map(k => [k, sum(k)]).sort((a, b) => b[1] - a[1])[0];
  return times ? job : sum('tester') ? 'tester' : 'scout';
}
const dayStart = now => { const d = new Date(now); d.setHours(0, 0, 0, 0); return +d; };
// The folder a session works in, by its short name only.
function roomOf(cwd) {
  const at = cwd.replace(/[\\/](?:\.claude[\\/]|\.)worktrees[\\/].*$/, '');
  if (at === HOME) return 'Home';
  if (/[\\/]scratch-workspaces[\\/]/.test(at)) return 'Scratch';
  if (/[\\/]Documents[\\/]Codex[\\/]/.test(at)) return 'Codex chats';
  return clean(at.split(/[\\/]/).filter(Boolean).pop(), 60) || 'No folder';
}

// gone(folder): is that folder no longer there? scripts(folder): the checks its project has. Only the server can look.
// looks: when you last looked at each one. goals and past: what the office has saved of your goals and of earlier runs.
// The answer is what the page gets. What only the server needs, such as whole folder names, is in .own, which never leaves it.
export function office(sessions, reviews = {}, now = Date.now(), { since = 0, boot = 0, woke = 0, gone = () => false, scripts = () => undefined, looks = {}, goals = [], past = {} } = {}) {
  const today = dayStart(now), others = blame(sessions), calls = callsOf(sessions, 'tries').sort((a, b) => b.from - a.from), passes = callsOf(sessions, 'checks').filter(c => c.pass), tests = new Map(), byKey = new Map(sessions.map(s => [s.kind + s.key, s])), byCall = new Map(sessions.flatMap(s => [...s.started].map(id => [id, s]))), state = s => statusOf(s, now, { boot, woke }); let xp = 0, xpToday = 0;
  // A session that waits for you is shown even when its log holds nothing else.
  const list = [...teams(sessions)].filter(([s, helpers]) => [s, ...helpers].some(x => x.events.length) || state(s)[0] === 'needs' || state(s)[2]).sort((a, b) => a[0].first - b[0].first), here = new Set(list.map(([s]) => s.id));
  for (const id of given.keys()) if (!here.has(id)) given.delete(id);
  const newestRun = new Map(list.filter(([s]) => JOB.test(s.title)).map(([s]) => [s.title, s.first]));   // the list is in order of time
  const agents = list.map(([s, crew]) => {
    const team = [s, ...crew], proofs = judged(team, others, passes, gone);
    // up: the helper that started this one, or nothing when the session itself did.
    const up = h => { const x = byCall.get(h.by) || byKey.get(h.kind + h.parent); return x && x !== h && crew.includes(x) ? x.id : ''; };
    const helpers = crew.map((h, i) => ({ id: h.id, up: up(h), job: jobOf([h], proofs[i + 1].seen), task: h.named || h.title || 'No task text', status: helperStatus(h, now, boot), ...trace(h, proofs[i + 1]), doing: doing(h, helperStatus(h, now, boot), boot), steps: stepsOf(h), changed: changed([h], crew, others, looks[h.id]), log: brief(h.events.slice(-6).reverse()) }));
    // The orchestrator shows the worst state of the session and its helpers.
    let proof = proofs.map(q => q.state).reduce(worse);
    let [status, why, older] = state(s), own = 0, proved = 0;
    // A scheduled job that has started again no longer waits for an answer to its last run, unless that run has gone on since.
    if (status === 'needs' && newestRun.get(s.title) > s.last) { status = 'quiet'; older = questionOf(s, boot) && 'older'; }
    const alive = status, busy = helpers.filter(h => h.status === 'working').length;   // alive: what it does itself
    if (busy && status !== 'needs') { status = 'working'; why = `${busy} helper${busy > 1 ? 's are' : ' is'} working.`; older = ''; }
    for (const x of team) {
      for (const [t, n] of x.proof.xp) if (t >= since) { own += n; if (t >= today) xpToday += n; }
      proved += x.proof.proofs.filter(t => t >= since).length;
    }
    xp += own;
    // What you accept is everything up to this moment, so a later edit or failed check ends it.
    const failed = proofs.flatMap(q => q.state === 'failed' ? broken(q) : []), sure = failed.filter(f => !f.one), failing = [...new Set((sure.length ? sure : failed).map(f => f.name))], one = !sure.length && failing.length > 1;   // one: as in trace()
    const lastEdit = Math.max(...proofs.map(q => q.lastEdit), ...failed.map(f => f.t));
    if (['unproven', 'failed'].includes(proof) && reviews[s.id] >= lastEdit) proof = 'reviewed';
    // Failures that keep it from being proved, although it is not certain that they concern this work.
    const unsure = proof === 'unproven' ? [...new Set(proofs.flatMap(q => doubts(q)).map(f => f.name))] : [];
    const c = s.check, rank = h => -WORST.indexOf(h.proof) - (h.status === 'working' ? .5 : 0);
    // A pass in another folder proves nothing about these changes. Say so, or it looks like a mistake.
    const left = proofs.flatMap(q => [...q.due.keys(), ...q.seen.filter(f => !f.proved).map(f => path.dirname(f.file))]);
    const away = c?.result === 'pass' && c.at && left.length && !c.at.some(at => left.some(d => reaches(at, d))) ? c.at.some(at => at) ? 'elsewhere' : 'unknown' : '';
    // Where its changes are that nothing has proved yet, how many, and when the last one ended. And the one test that would do it.
    const open = new Map(), more = (d, n, t) => { const was = open.get(d); open.set(d, { n: (was?.n || 0) + n, t: Math.max(was?.t || 0, t) }); };
    for (const q of proofs) { for (const [d, n] of q.due) more(d, n, q.spots.get(d)?.end || 0); for (const f of q.seen) if (!f.proved) more(path.dirname(f.file), 1, f.end); }
    let next = null; if (proof === 'unproven' || proof === 'failed') { const { at, ...rest } = nextTest({ open, red: failed.length ? failed : proofs.flatMap(q => doubts(q)), calls, scripts, gone, mine: x => team.includes(x) }); next = rest; if (at) tests.set(s.id, { ...rest, at }); }
    const q = questionOf(s, boot), stuck = status === 'needs' && !q && !s.stopped && stuckOf(s, now, { boot, woke });
    return { id: s.id, name: nameOf(s.id, s.nameHint), job: jobOf(team, proofs.flatMap(q => q.seen)), kind: s.kind, helper: s.helper, project: roomOf(s.cwd), task: s.named || s.title || 'No task text',
      status, why, older: older ? questionOf(s, boot).t : 0, proof, failing, one, unsure, openEdits: proofs.reduce((n, q) => n + [...q.due.values()].reduce((a, b) => a + b, 0), 0), lastEdit, first: s.first, last: Math.max(...team.map(x => x.last)), xp: own, proofs: proved,
      check: c && { t: c.t, text: c.text, result: c.result, away, early: c.result === 'pass' && (c.from ?? c.t) < s.proof.editStart && !away }, shot: newest(team)?.t || 0,
      self: { ...alone(s, proofs[0], crew), status: alive }, helpers: helpers.sort((a, b) => rank(a) - rank(b)),   // self: without its helpers
      log: brief(s.events.slice(-14).reverse()), doing: doing(s, alive, boot), steps: stepsOf(s), changed: changed(team, crew, others, looks[s.id]), next, series: '',
      question: q?.ask ? { t: q.t, ...q.ask } : null, stuck: stuck ? { t: stuck.t, tool: clean(stuck.tool, 80), cmd: clean(stuck.cmd, 240) } : null };
  });
  // Sessions you opened come before runs that something else started.
  const rank = a => a.status === 'needs' ? 0 : a.status === 'working' ? 1 : a.proof === 'failed' || a.older ? 2 : a.proof === 'unproven' || a.proof === 'reviewed' ? 3 : 4;   // what you accepted keeps its place, so you can undo it
  const order = (a, b) => rank(a) - rank(b) || a.helper - b.helper || b.last - a.last, teamOf = new Map(list.map(([s, crew], i) => [agents[i].id, [s, ...crew]]));
  // Scheduled jobs: each shows its newest run, and an older one that still goes on or in which you have written since. The runs
  // of a series are kept in memory. ran: when its own work had ended, if you wrote there again.
  const daily = series(list.map(([s], i) => ({ job: s.title.replace(JOB, ''), name: s.named, first: s.first, wrote: s.promptAt, ran: s.ran, scheduled: JOB.test(s.title), a: agents[i] })).filter(r => r.scheduled), id => Array.isArray(past[id])).map(({ id, title, rows }) => {
    const live = runs(rows), last = live.at(-1), newest = new Map(rows.map(r => [r.job, r])), shown = rows.filter(r => { const n = newest.get(r.job); return n === r || /^(?:working|needs)$/.test(r.a.status) || r.wrote > n.first; });
    for (const r of rows) r.a.series = id;
    // What you accepted counts as settled, but it is not green.
    const worst = rs => { const list = rs.map(r => r.a.proof), w = list.map(p => p === 'reviewed' ? 'proved' : p).reduce(worse, 'none'); return w === 'proved' && list.includes('reviewed') ? 'reviewed' : w; };
    // A job that is quiet has not ended properly, so it comes before those that have.
    const how = rs => rs.find(r => r.a.status === 'needs') || rs.find(r => r.a.status === 'working') || rs.find(r => r.a.older) || rs.find(r => r.a.status === 'quiet') || rs.at(-1), top = how(shown).a;
    // A run that had ended properly stays so, also when a later chat in it just stopped.
    const ended = x => x.ran && x.a.status === 'quiet' ? { ...x, a: { ...x.a, status: 'finished', older: 0 } } : x;
    const bars = remember(live.map(r => ({ from: r.from, to: r.to, end: Math.max(...r.now.map(x => x.ran || x.a.last)), jobs: r.now.length, proof: worst(r.now), status: how(r.now.map(ended)).a.status })), past[id]);
    return { id, title, helper: false, status: top.status, why: top.why, older: Math.max(...shown.map(r => r.a.older)), proof: worst(shown), first: last.from, last: Math.max(...shown.map(r => r.a.last)), xp: rows.reduce((n, r) => n + r.a.xp, 0), changed: changed(rows.flatMap(r => teamOf.get(r.a.id)), rows.flatMap(r => teamOf.get(r.a.id).slice(1)), others, looks[id]),
      jobs: shown.map(r => ({ id: r.a.id, step: r.step, title: r.name || r.job, status: r.a.status, proof: r.a.proof, first: r.first, last: r.a.last, now: last.now.includes(r) })), runs: bars, rows };
  });
  // One place for each session, and one for each series. The page gets the first 24 places, with everyone in them.
  const all = [...agents.filter(a => !a.series), ...daily].sort(order), places = all.slice(0, 24), sent = new Set(places.flatMap(p => p.jobs ? p.jobs.map(j => j.id) : p.id));
  const teamsNow = all.map((p, i) => ({ id: p.id, title: p.title || p.task, shown: i < 24, busy: p.status === 'working' || p.status === 'needs', crews: (p.rows ? p.rows.map(r => r.a.id) : [p.id]).map(id => teamOf.get(id)) }));
  const mine = goalsOf(goals, calls);
  const out = { now, agents: agents.filter(a => sent.has(a.id)).sort(order), places: places.map(p => p.id), hidden: Math.max(0, all.length - 24), xp, xpToday,
    series: daily.filter(d => places.includes(d)).map(({ rows, helper, ...d }) => d), shared: shared(teamsNow, now, (dir, t) => passes.some(c => c.from >= t && inside(dir, c.at))),
    goals: mine.map(({ at, ...g }) => ({ ...g, text: `${g.line} in ${g.in}`, at: g.done ? 1 : 0, of: 1 })) };
  return Object.defineProperty(out, 'own', { value: { tests, goals: mine, runs: Object.fromEntries(daily.map(d => [d.id, d.runs])) } });
}
