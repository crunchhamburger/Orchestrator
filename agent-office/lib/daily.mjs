// Scheduled jobs. Each one is one place, however often it runs, and jobs of one series, such as "Daily brief 1/5" to
// "Daily brief 5/5", share a place. Nobody started them but the clock, so nothing here says that one started another.
export const JOB = /^Scheduled task: /;
const HOUR = 36e5, day = t => new Date(t).toDateString();
// "Daily brief 2b: collect" is step 2b of "Daily brief". A time such as 23:00 is no step.
const STEP = /^(.{3,60}?) (?:(?:part|step|stage) )?(\d{1,2}[a-z]?)(?! ?:\d\d)(\/\d{1,2})?(?=$|[ :.,)])/i;
const flat = x => x.replace(/[-_\s]+/g, ' ').trim(), upper = x => x.charAt(0).toUpperCase() + x.slice(1);
// counted: "2/5" or a first step tells that the number is a step. The numbers in "Top 5 news" and "Top 10 stocks" do not.
function parts(text) { const m = flat(text).match(STEP); return m && { key: m[1].toLowerCase(), title: upper(m[1]), step: m[2].toLowerCase(), counted: !!m[3] || /^0?1[a-z]?$/i.test(m[2]) }; }
const idOf = key => { let h = 5381; for (const c of key) h = (h * 33 + c.charCodeAt(0)) >>> 0; return 'job-' + h.toString(36); };

// rows: [{ job, name, first, … }] in order of time. job is the schedule's own name, name is the title of that run.
// Gives [{ id, title, rows: [{ …row, step }] }]. A series needs two different jobs and a number that is surely a step, or else the
// number is just part of a name. known(id): has the office seen this series before? Then one job is enough, on a day when the
// others have not come yet.
export function series(rows, known = () => false) {
  // A run that has no title yet, or one with some other number or none, stays where the job's earlier runs are.
  // The 25 in "Daily brief 25 December" does not replace the 2 in "Daily brief 2/5", which is surely a step.
  const jobs = new Map(); for (const r of rows) {
    const was = jobs.get(r.job), old = was?.both || [], title = parts(r.name || ''), both = [parts(r.job), title && (title.counted || !old.some(o => o.counted && o.key === title.key)) && title].filter(Boolean);
    jobs.set(r.job, { both: [...both, ...old.filter(o => !both.some(p => p.key === o.key))], name: r.name || was?.name });
  }
  const size = new Map(), counted = new Set(); for (const j of jobs.values()) { for (const key of new Set(j.both.map(p => p.key))) size.set(key, (size.get(key) || 0) + 1); for (const p of j.both) if (p.counted) counted.add(p.key); }
  const out = new Map();
  for (const r of rows) {
    const { both, name } = jobs.get(r.job), p = both.filter(p => (size.get(p.key) > 1 && counted.has(p.key)) || known(idOf(p.key))).sort((a, b) => size.get(b.key) - size.get(a.key))[0], key = p ? p.key : 'only ' + r.job;
    if (!out.has(key)) out.set(key, { id: idOf(key), title: p ? p.title : name || upper(flat(r.job)), rows: [] });
    out.get(key).rows.push({ ...r, step: p ? p.step : '' });
  }
  return [...out.values()];
}
// One run of a series: what started on one day without a pause of twelve hours, or around midnight without one of four. A job
// that starts again was tried again, and its later try counts. When the job that began the run starts again, that is a new run if
// nothing else has started since, or on another day, or after a pause of four hours.
export function runs(rows) {
  const out = [];
  for (const r of rows) {
    const run = out.at(-1)?.rows, last = run?.at(-1), pause = run ? r.first - last.first : 0;
    const again = run && r.job === run[0].job && (run.every(x => x.job === r.job) || day(r.first) !== day(run[0].first) || pause > 4 * HOUR);
    if (!run || again || pause > (day(r.first) === day(last.first) ? 12 : 4) * HOUR) out.push({ rows: [r] }); else run.push(r);
  }
  return out.map(({ rows }) => ({ from: rows[0].first, to: rows.at(-1).first, now: [...new Map(rows.map(r => [r.job, r])).values()] }));
}
// The logs reach back three days, so the office remembers runs: when they were, how many jobs, and how they ended. Never what
// they were about. A run that has partly left the logs is taken from memory.
export function remember(live, past, most = 5) {
  let out = live.slice(); const fits = p => p && ['from', 'to', 'end', 'jobs'].every(k => Number.isFinite(p[k])) && typeof p.proof === 'string' && typeof p.status === 'string';
  for (const p of (Array.isArray(past) ? past : []).filter(fits)) {
    const same = out.filter(r => r.from <= p.to && p.from <= r.to);
    if (same.every(r => r.jobs < p.jobs)) out = [...out.filter(r => !same.includes(r)), { from: p.from, to: p.to, end: p.end, jobs: p.jobs, proof: p.proof, status: p.status }];
  }
  return out.sort((a, b) => a.from - b.from).slice(-most);
}
