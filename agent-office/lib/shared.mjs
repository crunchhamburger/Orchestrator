// Two teams that changed the same file within half an hour. A question for you, not an alarm.
import path from 'node:path'; import { inside, isNote, MADE, temp } from './rules.mjs';
const NEAR = 30 * 60e3, OLD = 12 * 36e5, FEW = 20;

// The latest moment at which both had changed the file, no more than half an hour apart, as { t, from, a, b }. null if there is
// none. a and b: when the change of each one ended.
// Each change is [when it began, when it ended, from when a check counts]. The last one is there only when one command changed the
// file and then checked it: that check counts from the start of its command.
export function meet(a, b) {
  const end = list => list.slice().sort((x, y) => x[1] - y[1]); a = end(a); b = end(b);
  for (let i = a.length - 1, j = b.length - 1; i >= 0 && j >= 0;) {
    const x = a[i], y = b[j]; if (x[0] <= y[1] + NEAR && y[0] <= x[1] + NEAR) return { t: Math.max(x[1], y[1]), from: Math.max(x[2] ?? x[1], y[2] ?? y[1]), a: x[1], b: y[1] };
    x[1] > y[1] ? i-- : j--;
  }
  return null;
}
// teams: [{ id, title, shown, busy, crews }]. busy: it still works or waits for you. shown: it is on the page, and at least one
// of the two has to be. crews: sessions, each with its helpers after it. A scheduled series has several.
// passed(folder, t): has a check that speaks for this folder begun at t or later, and passed? The question ends when one of the
// two has finished after its own change and such a check has passed, also if it works on something else by now. A document needs
// no check.
export function shared(teams, now, passed) {
  const files = new Map();
  for (const t of teams) for (const crew of t.crews) {
    // A session that ends its turn while a helper works on in the background has not finished.
    const end = crew[0].over, over = crew.some((h, i) => i && h.first <= end && h.last > end) ? 0 : end;
    for (const s of crew) for (const [f, times] of s.claims) {
      if (!f.startsWith('/') || MADE.test(f) || temp(s.cwd, f)) continue;
      const who = files.get(f) || files.set(f, new Map()).get(f), had = who.get(t); who.set(t, { times: had ? [...had.times, ...times] : times, over: Math.max(had?.over || 0, over) });
    }
  }
  const pairs = new Map();
  for (const [f, who] of files) {
    if (who.size < 2) continue; const list = [...who];
    list.forEach(([a, x], i) => { for (const [b, y] of list.slice(i + 1)) {
      if (!a.shown && !b.shown) continue; const met = meet(x.times, y.times); if (!met || ((!a.busy || !b.busy || x.over >= met.a || y.over >= met.b) && (isNote(f) || passed(path.dirname(f), met.from)))) continue;
      const { t } = met, [p, q] = [a, b].sort((m, n) => m.id < n.id ? -1 : 1), id = `${p.id} ${q.id}`, had = pairs.get(id) || pairs.set(id, { id, teams: [p.id, q.id], titles: [p.title, q.title], busy: [p, q].filter(z => z.busy).map(z => z.id), files: [] }).get(id);
      had.files.push({ name: path.basename(f), folder: path.basename(path.dirname(f)), t });
    } });
  }
  // ask: 'order' while both go on (who should finish first?), 'test' when one has finished and nobody has checked the file since.
  return [...pairs.values()].map(p => { p.files.sort((a, b) => b.t - a.t); const t = p.files[0].t; return { ...p, files: p.files.slice(0, 3), more: Math.max(0, p.files.length - 3), t, ask: p.busy.length > 1 ? 'order' : 'test', older: now - t > OLD }; })
    .sort((a, b) => a.older - b.older || b.t - a.t).slice(0, FEW);
}
