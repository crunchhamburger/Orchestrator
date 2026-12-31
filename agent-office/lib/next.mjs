// The one test that would prove unproved work, and the goals you make of it. The office shows a goal and never sends it.
import path from 'node:path'; import { covers, inside } from './rules.mjs';
const speaks = (at, dir) => !!at && !!dir && inside(dir, at), isTest = name => /test|e2e|jest|mocha/.test(name) ? 1 : 0, nameOf = dir => path.basename(dir) || dir;

// open: Map of folder to { n, t }: how many changes in it nothing has proved, and when the latest one ended.
// red: the failed checks, as { name, at, t, sure, one }. Until each has passed, nothing is proved.
// calls: every check seen, the latest first, as { s, name, at, from, t, pass, line, in }. mine(s): is this session one of the team?
// scripts(folder): the checks its project has, as { dir, list: [{ name, line }] }, null when it names none, undefined when the
// office does not know. gone(folder): is it no longer there?
// Gives { name, line, in, kind, t, reason, ask } and, apart from that, the full folder in at.
export function nextTest({ open, red, calls, scripts, mine = () => true, gone = () => false }) {
  const say = (c, kind, t, reason) => {
    const folder = nameOf(c.in);
    return { at: c.at, name: c.name, line: c.line, in: folder, kind, t, reason, ask: `Run \`${c.line}\` in ${folder}. ${reason} Fix what it finds, then run it again until it passes.` };
  };
  // A check that has failed comes first: until it passes, nothing here is proved. Best is the very run that failed.
  for (const f of red.filter(f => f.at).sort((a, b) => isTest(b.name) - isTest(a.name) || b.t - a.t)) {
    const c = calls.find(c => c.line && c.name === f.name && c.at === f.at && c.t === f.t && mine(c.s)); if (!c || gone(c.at)) continue;   // another run of that tool may never have failed
    // One of several checks failed, and nobody knows which: then this one only may have.
    return f.sure === false || f.one > 1 ? say(c, 'maybe', f.t, 'It may have failed, and no pass of it was seen since.') : say(c, 'failed', f.t, 'It failed, and no pass of it was seen since.');
  }
  // Then the one that passed here before, if it would also settle every failure. A failure in another folder that is gone needs
  // no pass of its own. Best is what speaks for the most changes, then a real test before a lint, then the latest.
  const settles = (name, at) => red.every(f => (f.at && !inside(f.at, at) && gone(f.at)) || (covers(name, f.name) && (!f.at || inside(f.at, at)))), known = new Map();
  const at = dir => known.get(dir) || known.set(dir, [...open].reduce((sum, [d, x]) => speaks(dir, d) ? { n: sum.n + (x.n || 1), t: Math.max(sum.t, x.t) } : sum, { n: 0, t: 0 })).get(dir);
  // spent: this work has passed the same command since, and that did not settle it. So anything else is better.
  const key = c => `${c.at}\n${c.line}`, since = new Set(red.length ? [] : calls.filter(c => c.pass && c.line && mine(c.s) && c.from >= at(c.at).t).map(key)), spent = c => +since.has(key(c)), better = (c, b) => (spent(b) - spent(c) || at(c.at).n - at(b.at).n || isTest(c.name) - isTest(b.name)) > 0;
  let best; for (const c of calls) if (c.pass && c.line && at(c.at).n && settles(c.name, c.at) && (!best || better(c, best)) && !gone(c.at)) best = c;
  if (best) {
    if (best.from < at(best.at).t) return say(best, 'changed', best.from, 'It passed before the latest changes, and no pass of it was seen since.');
    if (!mine(best.s)) return say(best, 'elsewhere', best.from, 'It passed after the latest changes, but in another session, so it does not count for this work.');
    return say(best, 'again', best.from, red.length ? 'It has passed since, but another failed check keeps this work open.' : 'It has passed since, but that run did not settle this work.');
  }
  let blind = red.length > 0;
  for (const [d] of [...open].sort((a, b) => b[1].n - a[1].n)) {
    const has = d ? scripts(d) : undefined; if (has === null) continue;
    // What the project has must speak for this folder. A copy that was deleted has none of its own.
    const x = has && speaks(has.dir, d) && has.list.find(x => settles(x.name, has.dir)); if (!x) { blind = true; continue; }
    return say({ ...x, at: has.dir, in: has.dir }, 'new', 0, 'The project has it, and no pass of it was seen for these changes.');
  }
  return { none: blind ? 'unknown' : 'missing' };   // missing: its package.json names no check. unknown: the office found nothing it can read
}

// goals: [{ id, name, at, line, in, agent, t, done }]. One closes by itself when its test passes in a run that began after you made it.
export const MOST = 3;
// The same tool with another file is another test, and so are the same words in another folder. A run of everything covers them
// all, and a script is one test however it is started. What starts a tool, such as `npx`, makes no difference.
const words = x => x.line?.includes(x.name) ? x.line.slice(x.line.indexOf(x.name) + x.name.length).trim() : null;
// Words that do not narrow a run. `go test` alone tests one folder, and `go test ./...` tests everything below it.
const WHOLE = /^(?:run|\.\/?|\.\/\.\.\.|-q|-v|-x|--run|--verbose|--silent|--noEmit)$/;
const all = x => { const w = words(x); return w !== null && w.split(/\s+/).every(y => !y || WHOLE.test(y)) && (!/^go /.test(x.name) || /(?:^|\s)\.\/\.\.\.(?=\s|$)/.test(w)); };
// What is left when those words are gone names the test. `./...` stays, because for go it makes a difference. A run without a
// line is one that the office cannot show in full, so it is never the same test.
const core = x => (words(x) ?? x.line).split(/\s+/).filter(y => y && (y === './...' || !WHOLE.test(y))).join(' ');
// A goal with its own setup file, such as `tsc -p tsconfig.app.json`: a run without it checks something else.
const apart = g => { const w = words(g) ?? ''; return /(?:^|\s)(?:-c(?!o(?:unt|ver))|--config)/.test(w) || (/tsc|pyright/.test(g.name) && /(?:^|\s)(?:-[pb]|--(?:project|build))(?=[\s=]|$)/.test(w)); };
const sameTest = (c, g) => c.name !== g.name || (all(c) && !apart(g)) || (!!c.line && c.at === g.at && core(c) === core(g)) || /^(?:npm|pnpm|yarn|bun) (?!exec )/.test(g.line);
// lines: when one command ran the same tool several times, all of those that passed.
export const closing = (g, calls) => g.done || Math.max(0, ...calls.filter(c => c.pass && c.from >= g.t && covers(c.name, g.name) && speaks(c.at, g.at) && [c.line, ...(c.lines || [])].some(line => sameTest({ ...c, line }, g))).map(c => c.t)) || 0;
const fits = g => g && ['id', 'name', 'at', 'line', 'in', 'agent'].every(k => typeof g[k] === 'string') && Number.isFinite(g.t);
export const kept = saved => (Array.isArray(saved) ? saved : []).filter(fits).slice(0, MOST);
export const goalsOf = (saved, calls) => kept(saved).map(g => ({ ...g, done: closing(g, calls) })).sort((a, b) => !!a.done - !!b.done || a.t - b.t);
// A new goal takes the place of one that is done. With three open ones there is no room, and the answer is null.
export function addGoal(goals, goal) {
  if (goals.some(g => g.id === goal.id && !g.done)) return goals;
  const rest = goals.filter(g => g.id !== goal.id), old = rest.filter(g => g.done).sort((a, b) => a.done - b.done);
  while (rest.length >= MOST && old.length) rest.splice(rest.indexOf(old.shift()), 1);
  return rest.length < MOST ? [...rest, goal] : null;
}
