// Turn each tool's own log lines into one small set of events:
// ask, say, edit, check, run, refused, tool, shot. Unknown lines are ignored.
import path from 'node:path';
import { checksLast, clean, cmdText, folderOf, FORMATS, isCheck, isNote, jobOf, lastChange, MADE, moreAfter, real, resultsOf, STOPPED, sumUp, temp as isTemp, writes, writesIn, writesLast } from './rules.mjs';
import { newProof, prove } from './judge.mjs';
const textOf = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(b => b?.text || '').join('\n') : '';
const base = p => String(p || '').split(/[\\/]/).pop();
// Codex gives some folders as file:// addresses, where a space is %20.
const folder = p => {
  if (typeof p !== 'string' || !p.startsWith('file://')) return typeof p === 'string' ? p : '';
  try { return decodeURIComponent(p.slice(7)); } catch { return p.slice(7); }
};
const names = files => files.slice(0, 3).map(base).join(', ') + (files.length > 3 ? ` and ${files.length - 3} more` : '');
// A date in the future would keep a session working forever.
const when = x => Math.min(typeof x === 'number' ? x : Date.parse(x) || 0, Date.now());

// key names the session, parent names the one that started it. They help to find helpers and to leave out copied lines.
export function newSession(id, kind, key = id, parent = '') {
  return { id, kind, key, parent, helper: !!parent, cwd: '', here: '', title: '', named: '', nameHint: '', events: [], proof: newProof(), check: null, checks: new Map(), tries: new Map(),
    pending: new Map(), background: new Map(), crew: new Map(), shot: null, asked: '', askedAt: 0, askedQ: null, stopped: '', auto: false, turn: false, ended: false, first: 0, last: 0, seen: false,
    runs: [], marks: [], started: new Set(), by: '',   // when it was at work, how its checks went, the calls that started its helpers, and the call that started it
    claims: new Map(), vague: new Map(),   // files it surely changed, and when. vague: folders where it changed some file, but its name cannot be read
    steps: [], stepsAt: 0, checksOff: false, promptAt: 0, ran: 0, over: 0, cut: false,   // its own step list, when it last changed that, when you last wrote, the end of its work if you wrote again after it, and when it last ended a turn
    news: [], lost: 0,   // what happened, one word and a time each, to count what is new to you. lost: older ones were dropped up to here
    did: { builder: 0, designer: 0, writer: 0, tester: 0 } };   // how often it did each kind of work
}
// A pause of more than five minutes ends a stretch of work. A command counts from when it was asked for, unless it took
// more than half an hour: then it may have waited for you. A change made with a tool takes no time, so a long one did wait.
const active = (s, t, from = t) => {
  if (!t) return; s.first ||= t; s.last = Math.max(s.last, t); if (t - from > 30 * 60e3) from = t; const run = s.runs.at(-1);
  if (!run || from - run[1] > 5 * 60e3) { s.runs.push([from, t]); if (s.runs.length > 40) s.runs.shift(); } else run[1] = Math.max(run[1], t);
};
const note = (s, t, what) => { s.news.push([t, what]); if (s.news.length > 4000) s.lost = s.news.splice(0, 1000).at(-1)[0]; };
function add(s, e) {
  if (!e.t) return;
  // Files that were only seen to change may be someone else's work. The judge finds out and counts them. A command that makes two
  // events is news once: again marks the one that adds nothing, and whole is the result of all its checks together.
  if (e.kind === 'edit' && e.dirs?.length !== 0 && !e.again) note(s, e.t, 'edit');
  if (e.kind === 'check' && !e.again) { const r = e.whole || e.result; note(s, e.t, r === 'pass' ? 'passed' : r === 'fail' ? 'failed' : 'unclear'); }
  s.seen = true; active(s, e.t, e.kind === 'edit' && !e.shell ? e.t : e.from); prove(s.proof, e);
  if (e.kind === 'check') {
    s.check = e; s.did.tester++;
    if (e.result === 'pass' || e.result === 'fail') { s.marks.push([e.t, e.result]); if (s.marks.length > 40) s.marks.shift(); }
    // The last pass and the last failure of each check, by when the run began. The judge uses them for the whole team.
    if ((e.got || [e.result]).some(r => /^(?:pass|fail|one|maybe)$/.test(r))) {
      const k = `${e.at} ${e.of} ${e.got || e.result}`, was = s.checks.get(k);
      if (!was || (e.from ?? e.t) >= (was.from ?? was.t)) s.checks.set(k, e);
      // The same, but one for each command: `pytest a.py` is another test than `pytest b.py`. For goals and the best next test.
      const own = `${k} ${e.line} ${e.lines || ''}`, had = s.tries.get(own);
      if (!had || (e.from ?? e.t) >= (had.from ?? had.t)) { s.tries.delete(own); s.tries.set(own, e); if (s.tries.size > 200) s.tries.delete(s.tries.keys().next().value); }
    }
  }
  s.events.push(e); if (s.events.length > 60) s.events.splice(0, 30);   // only for the activity list
}
// A new message from the owner means that calls still open will not be answered, for example after a
// crash. They are kept, because a late result must still count.
const leave = s => { for (const p of s.pending.values()) p.old = true; };
function prompt(s, t, text) {
  if (!text?.trim()) return;
  if (!s.title) s.title = clean(text, 110);
  if (s.promptAt && s.ended && !s.cut) s.ran ||= s.last;
  s.ended = false; s.asked = ''; s.stopped = ''; s.promptAt = t; active(s, t);
  add(s, { t, kind: 'ask', text: clean(text) });
}
// Documents need no check. Neither do temporary files, unless the session itself works there.
const temp = (s, file) => isTemp(s.cwd, file);
const needsProof = (s, file) => !isNote(file) && !temp(s, file);
const full = (s, file) => path.isAbsolute(file) || !(s.here || s.cwd) ? file : path.resolve(s.here || s.cwd, file);
const folders = files => [...new Set(files.map(f => path.isAbsolute(f) ? path.dirname(f) : ''))];
// The judge compares these with what other sessions saw changing at the same time. checked: from when a check counts for this
// change, if that is not its end.
function claim(s, files, from, t, checked = t) {
  for (const f of files.map(real)) { const list = s.claims.get(f) || []; list.push(checked === t ? [from, t] : [from, t, checked]); if (list.length > 2000) list.shift(); s.claims.delete(f); s.claims.set(f, list); }
  while (s.claims.size > 500) s.claims.delete(s.claims.keys().next().value);
}
function edited(s, t, from, list, dir = s.here || s.cwd) {
  const files = list.map(f => path.isAbsolute(f) || !dir ? f : path.resolve(dir, f)), code = files.filter(f => needsProof(s, f)); for (const f of files) if (!temp(s, f)) s.did[jobOf(f)]++;
  claim(s, files, from, t); add(s, { t, from, kind: 'edit', text: clean(names(files), 120), ...(code.length ? { dirs: folders(code) } : { note: true }) });
}
// Files that a shell command changed, without what tools keep for themselves.
const changed = d => [d.changedFiles, d.createdFiles, d.deletedFiles].flat().filter(f => typeof f === 'string' && !MADE.test(f));
// What a shell command changed, as an edit event, or null. The list of changed files holds everything that
// changed meanwhile, whoever did it. A file is surely this command's own when its words write it. The others
// are only `seen`, and the judge drops those that another session surely changed at that moment.
function shellEdit(s, { cmd, dir, files, from, t, checked }) {
  const own = writes(cmd), text = files?.length ? clean(names(files), 140) : cmdText(cmd);
  if (!files) {
    const list = own ? writesIn(cmd, dir).filter(w => !temp(s, w.file || w.dir + '/x')) : []; if (!list.length) return null;
    for (const name of new Set(list.map(w => w.name))) s.did[jobOf(name)]++;
    claim(s, [...new Set(list.map(w => w.file).filter(Boolean))], from, t, checked);
    for (const d of new Set(list.filter(w => !w.file).map(w => real(w.dir)))) { s.vague.set(d, [...(s.vague.get(d) || []).slice(-200), [from, t]]); if (s.vague.size > 500) s.vague.delete(s.vague.keys().next().value); }
    return { t, kind: 'edit', shell: true, text, dirs: [...new Set(list.map(w => w.dir))] };
  }
  const list = files.map(f => full(s, f)), named = f => cmd.includes(base(f)), code = list.filter(f => needsProof(s, f)), sure = code.filter(f => own && named(f));
  for (const f of list) if (sure.includes(f) || (isNote(f) && named(f) && !temp(s, f))) s.did[jobOf(f)]++;   // the judge counts what was only seen
  claim(s, sure, from, t, checked);
  return code.length ? { t, kind: 'edit', shell: true, text, since: from, dirs: folders(sure), seen: code.filter(f => !sure.includes(f)).map(file => ({ file })) } : null;
}
// One finished shell command: what it checked, and whether it changed files.
// ok is true or false when the tool gave an exit code, and undefined when it did not.
function command(s, { t, from, cmd, out, ok, dir, files, failed, late }) {
  const list = resultsOf(cmd, out, ok, dir, failed), check = list.length > 0, first = !check || checksLast(cmd), after = first && check ? moreAfter(cmd) : '';
  // checked: every check in here ran after the change, so each counts for it, although the command began before both.
  const change = first && check ? lastChange(cmd) : -1, clear = first && check && !FORMATS.test(after) && !list.some(c => c.i < change && c.result === 'pass');
  const edit = shellEdit(s, { cmd, dir, files, from, t, ...(clear && { checked: from }) });
  // `sed … && npm test` can prove itself. `npm test; sed …` cannot. late: other commands may run beside this
  // one, so without a check of its own its change counts from when it ended.
  if (edit) edit.from = first && (check || !late) ? from : t;
  // `sed … && npm test && npm run format`: what only the last step may have changed was not checked.
  const more = edit ? after : '';
  if (more) for (const x of edit.seen || []) x.from = t;
  const event = checks => { const got = checks.map(c => c.result); return { t, from, kind: 'check', of: checks.map(c => c.name), at: checks.map(c => c.at), got, line: checks.map(c => c.line), in: checks.map(c => c.in), ...(checks.some(c => c.lines) && { lines: checks.map(c => c.lines) }), text: cmdText(cmd), result: sumUp(got), dir }; };
  let whole = '';
  if (edit && first) {
    // What passed before the change in this command speaks for the work before it, and not for the change. What failed there still counts too.
    const early = list.filter(c => c.i < change); whole = sumUp(list.map(c => c.result));
    if (early.some(c => c.result === 'pass')) { add(s, { ...event(early), again: true }); for (const c of early) if (c.result === 'pass') c.result = 'unclear'; }
    add(s, edit);
  }
  if (check) add(s, { ...event(list), whole });
  else if (!edit) add(s, { t, from, kind: 'run', text: cmdText(cmd), ok: ok !== false });
  if (edit && !first) add(s, edit);
  else if (FORMATS.test(more)) add(s, { ...edit, from: t, seen: [], again: true });   // a formatter may have rewritten what the check saw
}
function shot(s, t, mime, data) {
  if (!/^image\/(png|jpeg|webp)$/.test(mime) || typeof data !== 'string' || data.length > 6e6) return;
  s.shot = { t, mime, data: Buffer.from(data, 'base64') }; add(s, { t, kind: 'shot', text: 'Took a screenshot' });
}

// ---- The step list ----
// An agent may keep a list of its steps. It is the agent's own word, so it is shown and never counts as proof.
const PLAN = /^(?:TodoWrite|TaskCreate|TaskUpdate|update_plan)$|__update_plan$/, STATE = { completed: 'done', in_progress: 'now' }, arr = x => Array.isArray(x) ? x : [];
const set = (s, t, x, state) => { if (!x || x.state === state) return; x.state = state; x.t = state === 'next' ? 0 : t; if (state === 'done') note(s, t, 'step'); };
function plan(s, t, name, i, id) {
  if (!i || typeof i !== 'object') return; const all = s.steps, make = (text, n) => ({ id: n, text: clean(text, 120), state: 'next', t: 0 });
  if (name === 'TaskCreate') { const x = make(i.subject, String(id ?? '')); if (x.text && all.length < 60) all.push(x); }
  else if (name === 'TaskUpdate') {
    const x = all.find(x => x.id && x.id === String(i.taskId)); if (!x) return;
    if (i.subject) x.text = clean(i.subject, 120);
    if (i.status === 'deleted') all.splice(all.indexOf(x), 1); else if (i.status) set(s, t, x, STATE[i.status] || 'next');
  } else {
    const list = i.todos || i.items || i.plan;
    if (Array.isArray(list)) {   // the whole list again. A step that is still there keeps its time
      const was = all.slice();
      s.steps = list.slice(0, 60).map(x => [make(x?.content ?? x?.step ?? '', ''), x?.status]).filter(([x]) => x.text).map(([x, status]) => {
        const k = was.findIndex(o => o.text === x.text), old = k < 0 ? x : was.splice(k, 1)[0]; set(s, t, old, STATE[status] || 'next'); return old;
      });
    } else if (i.advance === true) { const k = all.findIndex(x => x.state === 'now'); set(s, t, all[k], 'done'); set(s, t, all.find((x, n) => n > k && x.state === 'next'), 'now'); }
    else {
      for (const n of arr(i.done)) set(s, t, all[n - 1], 'done');
      const next = all[i.start - 1]; if (next) { for (const x of all) if (x !== next && x.state === 'now') set(s, t, x, 'next'); set(s, t, next, 'now'); }
    }
  }
  s.stepsAt = t; s.checksOff = name.endsWith('__update_plan');
}
// The question that an agent asks, with its choices. null when it cannot be read.
function asks(list) {
  const q = arr(list)[0], text = clean(q?.question ?? q?.title, 240); if (!text) return null;
  return { text, choices: arr(q.options ?? q.choices).map(o => clean(typeof o === 'string' ? o : o?.label, 80)).filter(Boolean).slice(0, 8), more: list.length - 1 };
}

// ---- Claude Code ----
// Big lines the reader never uses, told from their first bytes. No match means: parse it.
export const claudeSkip = /^\{"type":"(?:api-request(?:-blob|-shape|-route)?|call-started|data-flow-records)"|^\{"parentUuid":(?:null|"[\w-]*"),"isSidechain":(?:true|false),(?:"agentId":"[\w-]*",)?"attachment":\{"type":"(?:prompt_snapshot|deferred_tools_\w+|skill_listing|mcp_instructions_delta|instructions|task_reminder|agent_listing_delta|invoked_skills)"/;

// The words a person typed, without the notes that the app wraps around them.
function typed(raw) {
  const x = raw.replace(/<(system-reminder|artifact-view-context)\b[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<\/?(?:pasted_content|teammate-message)\b[^>]*>/g, '').trim();
  if (/^<(?:bash-|local-command-|command-name>)/.test(x)) return '';   // `! ls` and commands such as /model start no turn
  const job = x.match(/^<scheduled-task name="([^"]+)"/)?.[1], slash = x.match(/<command-name>([^<]+)</)?.[1];
  if (job) return `Scheduled task: ${job}`;
  if (slash) return `${slash} ${x.match(/<command-args>([^<]*)</)?.[1] || ''}`.trim();
  return x;
}
const byOwner = (o, x) => o.turnOrigin ? /^(human|sdk|scheduled)$/.test(o.turnOrigin) : o.origin ? o.origin.kind === 'human' : !/^(<|Caveat:|Another Claude session sent a message)/.test(x);

// A background command reports back later, by the id of the call that started it.
function report(s, t, note) {
  const id = note.match(/<tool-use-id>([^<]+)</)?.[1], p = s.background.get(id); s.crew.delete(id); if (!p) return;
  s.background.delete(id);
  const status = note.match(/<status>(\w+)</)?.[1], code = note.match(/exit code (\d+)\)?\s*<\/summary>/)?.[1];
  const ok = status === 'completed' && code === '0' ? true : status === 'failed' && code && !STOPPED.has(+code) ? false : undefined;
  const wrote = writesLast(p.cmd);   // then it was writing until now, else its change was counted when it started
  if (!wrote && !isCheck(p.cmd)) return; const n = s.news.length;
  command(s, { ...p, t, from: p.t, out: '', ok, late: true, ...(!wrote && { files: [] }) });
  // Its change was news when it started. It is one change, and it is new until now.
  if (s.news.slice(n).some(x => x[1] === 'edit') && s.news.includes(p.news)) s.news.splice(s.news.indexOf(p.news), 1);
}

function claudeResult(s, t, o, b) {
  const p = s.pending.get(b.tool_use_id); if (!p) return;
  s.pending.delete(b.tool_use_id);
  const r = o.toolUseResult && typeof o.toolUseResult === 'object' ? o.toolUseResult : {}, out = textOf(b.content), bad = b.is_error === true, d = r.bashEditDiff;
  if (p.plan && !bad) plan(s, t, p.tool, p.plan, r.task?.id ?? out.match(/#(\d+)/)?.[1]);
  if (p.files) { if (!bad) edited(s, t, p.t, p.files); }
  else if (p.tool === 'Bash') {
    const code = out.match(/^Exit code (\d+)/)?.[1];
    // Files that the tool itself saw changing. Without that list, the command's own words decide.
    const files = d && !d.unavailable ? changed(d) : undefined;
    if (bad && !code) add(s, { t, kind: 'refused', text: cmdText(p.cmd) });
    else if (r.backgroundTaskId) {
      s.background.set(b.tool_use_id, p); add(s, { t, from: p.t, kind: 'run', text: cmdText(p.cmd, 'In the background: '), ok: true });
      // The same as clear in command(): the check comes after the change, and no other one before it.
      const clear = checksLast(p.cmd) && !FORMATS.test(moreAfter(p.cmd)) && !isCheck(p.cmd.slice(0, Math.max(0, lastChange(p.cmd)))), n = s.news.length;
      const edit = shellEdit(s, { ...p, files, from: p.t, t, ...(clear && { checked: p.t }) }); if (edit) add(s, { ...edit, from: checksLast(p.cmd) ? p.t : t }); p.news = s.news[n];
    } else command(s, { ...p, t, from: p.t, out, failed: !!r.hiddenRunFailure, ok: STOPPED.has(+code) || r.interrupted ? undefined : !bad, files });
  } else {
    if (HELPER.test(p.tool) && (r.isAsync || r.status === 'async_launched')) s.crew.set(b.tool_use_id, p);   // it works on, and reports back later
    add(s, { t, kind: 'tool', text: clean(p.tool, 140), ok: !bad });
  }
  // Only a browser or screen tool makes a snapshot; reading an old image does not.
  const img = Array.isArray(b.content) && b.content.findLast(x => x?.type === 'image' && x.source?.data);
  if (img && /screenshot|browser|computer|preview|simulator/i.test(p.tool || '')) shot(s, t, img.source.media_type, img.source.data);
}
const HELPER = /^(?:Agent|Task|Workflow)$/;
// cut: you stopped it, so its work had not ended properly.
const endTurn = (s, t, cut = false) => { s.pending.clear(); s.ended = true; s.cut = cut; s.over = Math.max(s.over, t); active(s, t); };

export function claudeLine(s, o) {
  const t = when(o.timestamp);
  // Titles repeat through the log and the last one wins. One the owner typed beats a made one.
  if (o.type === 'custom-title' && o.customTitle) { s.named = clean(o.customTitle, 110); s.typedTitle = true; return; }
  if (o.type === 'ai-title' && o.aiTitle) { if (!s.typedTitle) s.named = clean(o.aiTitle, 110); return; }
  if (o.type === 'relocated' && o.relocatedCwd) { s.cwd = s.here = folder(o.relocatedCwd); return; }
  // A resumed or forked session starts with a copy of another one. That work is shown there.
  const own = s.parent ? base(s.parent) : base(s.key);
  if (o.forkedFrom || (o.sessionId && s.key !== s.id && o.sessionId !== own)) { s.seen = true; return; }
  const was = s.here; if (typeof o.cwd === 'string' && o.cwd) { s.cwd ||= o.cwd; s.here = o.cwd; }
  // In these modes nobody is asked, so a slow tool is not waiting for the owner.
  if (o.permissionMode) s.auto = /^(auto|bypassPermissions|dontAsk)$/.test(o.permissionMode);
  if (o.isSidechain) s.helper = true;
  if (o.type === 'queue-operation' && o.operation === 'enqueue') return report(s, t, textOf(o.content));
  if (o.type === 'attachment' && o.attachment?.type === 'queued_command') {
    const q = o.attachment; if (q.origin?.kind === 'human') prompt(s, t, typed(textOf(q.prompt))); else report(s, t, textOf(q.prompt));
    return;
  }
  // The files that changed while a helper worked, whoever changed them.
  const d = o.subtype === 'subagent_file_changes' && o.bashEditDiff, files = d ? changed(d).map(f => full(s, f)).filter(f => needsProof(s, f)) : [];
  if (files.length) {
    const since = Math.min(t, ...[...s.pending.values(), ...s.crew.values()].filter(p => HELPER.test(p.tool) && t - p.t < 12 * 36e5).map(p => p.t));
    return add(s, { t, since, kind: 'edit', shell: true, text: clean(names(files) + ', by a helper', 120), dirs: [], seen: files.map(file => ({ file, helper: true })) });
  }
  if (o.isMeta || o.isCompactSummary || !o.message) return;
  const c = o.message.content, blocks = Array.isArray(c) ? c : [];
  if (o.type === 'assistant') {
    if (o.isApiErrorMessage) { s.stopped = clean(textOf(c), 240) || 'no reason given'; return active(s, t); }
    s.stopped = '';
    for (const b of blocks) {
      if (b.type === 'text' && b.text?.trim()) add(s, { t, kind: 'say', text: clean(b.text) });
      if (b.type !== 'tool_use') continue;
      const i = b.input || {}, file = /^(Edit|MultiEdit|Write|NotebookEdit)$/.test(b.name) && (i.file_path || i.notebook_path || 'file');
      s.pending.set(b.id, { t, tool: b.name, cmd: b.name === 'Bash' ? String(i.command || '') : '', dir: s.here, ...(file && { files: [String(file)] }), ...(PLAN.test(b.name) && { plan: i }), ...(i.questions && { q: asks(i.questions) }) });
      if (HELPER.test(b.name)) s.started.add(b.id);
      s.ended = false; active(s, t);
      // The desktop app's closing question. The next prompt or tool call answers it. A closing note without one asks nothing.
      s.asked = /__wrap_up$/.test(b.name) ? clean(i.ask, 240) : ''; s.askedQ = null; if (s.asked) s.askedAt = t;
      if (s.asked || /^(?:AskUserQuestion|ExitPlanMode)$/.test(b.name)) note(s, t, 'question');
    }
    const stop = o.message.stop_reason;
    if (stop && !/^(tool_use|pause_turn)$/.test(stop) && !blocks.some(b => b.type === 'tool_use')) {
      // The desktop app checks off the last step of its list by itself when the turn ends.
      const last = s.steps.at(-1); if (s.checksOff && last?.state === 'now' && s.steps.every(x => x === last || x.state === 'done')) set(s, t, last, 'done');
      endTurn(s, t);
    }
  } else if (o.type === 'user') {
    s.stopped = '';
    const words = typeof c === 'string' ? c : blocks.filter(b => b.type === 'text').map(b => b.text).join('\n');
    for (const b of blocks) if (b.type === 'tool_result') claudeResult(s, t, o, b);
    // One command moved to another folder while others were waiting: nobody can tell where those run.
    if (s.here !== was) for (const p of s.pending.values()) if (p.tool === 'Bash') p.dir = '';
    if (/^\s*<task-notification>/.test(words)) { report(s, t, words); s.ended = false; active(s, t); }
    else if (/^\[Request interrupted/.test(words)) endTurn(s, t, true);
    else { const said = typed(words); if (said && byOwner(o, said)) { leave(s); prompt(s, t, said); } else if (said) { s.ended = false; active(s, t); } }
    if (o.toolEndsTurn === true || o.mcpMeta?._meta?.['claude/endTurn'] === true) endTurn(s, t);
  }
}

// ---- Codex ----
export const codexSkip = /^\{"timestamp":"[\w:.-]+",(?:"ordinal":\d+,)?"type":"(?:(?:compacted|world_state|token_usage_record|realtime_item)"|response_item","payload":\{"type":"(?:message|reasoning|compaction|additional_tools)"|event_msg","payload":\{"type":"(?:token_count|thread_settings_applied|raw_response_completed)"|event_msg","payload":\{"type":"item_completed","thread_id":"[\w-]+","turn_id":"[\w-]+","item":\{"type":"(?:McpToolCall|Extension|Reasoning|ImageView|SubAgentActivity)")/;
const shellText = c => Array.isArray(c) ? /^(ba|z)?sh$/.test(base(c[0])) ? String(c.at(-1)) : c.join(' ') : String(c ?? '');

// The owner's words, without what the Codex app wraps around them.
function asked(raw) {
  if (/^\s*<\w+_delegation>\s*<source>transcript_tail_flush<\/source>/.test(raw)) return '';   // the voice app's own text
  const x = raw.match(/<\w+_delegation>[\s\S]*?<input>([\s\S]*?)<\/input>/)?.[1] ?? raw.match(/^## My request[^\n]*\n([\s\S]*)/m)?.[1] ?? raw;
  if (/^\s*<send_user_message_question_reply>/.test(x)) return 'Answered: ' + [...x.matchAll(/"answer":"((?:[^"\\]|\\.)*)"/g)].map(m => m[1]).join(', ');
  if (!x.trim() && /^\s*# Files mentioned by the user:/.test(raw)) return 'Sent a file';
  return /^\s*(<(?:\w+_delegation|environment_context|user_instructions|turn_aborted|user_shell_command|subagent_notification|skill)>|# AGENTS\.md)/.test(x) ? '' : x.trim();
}
// Finished work arrives as items: messages, commands with their real exit code, and patches.
function codexItem(s, t, p) {
  const i = p.item || {}, from = Math.min(p.started_at_ms || t, t);
  if (i.type === 'UserMessage') prompt(s, t, asked(textOf(i.content)));
  else if (i.type === 'FunctionCallOutput' && i.kind === 'delegation') prompt(s, t, asked(textOf(i.output)));
  else if (i.type === 'AgentMessage') {
    const words = textOf(i.content), q = i.questions?.[0]; if (words.trim()) add(s, { t, kind: 'say', text: clean(words) });
    if (q) { s.asked = clean(q.title || words, 240) || 'a question'; s.askedAt = t; s.askedQ = asks(i.questions); note(s, t, 'question'); }   // stays until the owner's next message
  } else if (i.type === 'CommandExecution') {
    s.pending.delete(i.id); const cmd = shellText(i.command), code = i.exit_code;
    if (i.status === 'declined') return add(s, { t, kind: 'refused', text: cmdText(cmd) });
    command(s, { t, from, cmd, out: i.aggregated_output, ok: Number.isInteger(code) && !STOPPED.has(code) ? code === 0 : undefined, dir: folder(i.cwd) || s.here || s.cwd, late: true });
  } else if (i.type === 'FileChange') {
    s.pending.delete(i.id); const files = Object.keys(i.changes || {});
    if (i.status === 'completed' && files.length) edited(s, t, Math.min(p.completed_at_ms || t, t), files);
  }
}
// Older Codex versions print the exit code in the output. Take it only from the places Codex writes it.
function exitOf(out) {
  const text = textOf(out); let o = out;
  if (text) try { o = JSON.parse(text); } catch { o = null; }
  const n = o?.exit_code ?? o?.metadata?.exit_code; if (Number.isInteger(n)) return n === 0;
  const m = text.split(/^Output:/m, 1)[0].slice(0, 400).match(/^(?:Process exited with code|Exit code:)\s*(-?\d+)\s*$/m);
  return m ? m[1] === '0' : undefined;
}
export function codexLine(s, o) {
  const t = when(o.timestamp), p = o.payload || {};
  if (o.type === 'session_meta') {
    if (s.start !== undefined) return;   // a helper's log also holds its parent's line
    const by = p.source?.subagent; s.start = p.subagent_history_start_ordinal || 0;
    s.cwd = s.here = folder(p.cwd); if (p.id) s.key = p.id; s.parent = p.parent_thread_id || '';
    s.helper = !!by || p.source === 'exec'; s.ignore = s.seen = by?.other === 'guardian';   // a guardian only approves commands
    if (by) s.title = clean(base(p.agent_path || by.thread_spawn?.agent_path).replace(/_/g, ' '), 110);
    return;
  }
  // Leave out copied parent history, and Claude sessions that the Codex app imported as text.
  if (p.turn_id) s.imported = /^external-import-turn-/.test(p.turn_id);
  if (s.ignore || s.imported || o.ordinal < s.start) { s.seen = true; return; }
  if (o.type === 'turn_context') { s.here = folder(p.cwd) || s.here; s.cwd ||= s.here; s.auto = p.approval_policy === 'never' || !/^(user)?$/.test(p.approvals_reviewer || ''); return; }
  if (o.type === 'event_msg') {
    if (p.type === 'item_completed') return codexItem(s, t, p);
    if (p.type === 'user_message') prompt(s, t, asked(String(p.message || '')));
    if (p.type === 'agent_message' && p.message) add(s, { t, kind: 'say', text: clean(p.message) });
    if (p.type === 'task_started') { leave(s); s.ended = false; s.turn = true; s.stopped = ''; active(s, t); }
    if (p.type === 'task_complete' || p.type === 'turn_aborted') { s.turn = false; s.stopped = clean(p.error?.message, 240); endTurn(s, t); }
    return;
  }
  if (o.type !== 'response_item') return;
  if (p.type === 'function_call' || p.type === 'custom_tool_call') {
    let a = {}; try { a = JSON.parse(p.arguments || '{}') || {}; } catch {}
    const cmd = shellText(a.cmd ?? a.command ?? ''), patch = p.name === 'apply_patch' ? String(p.input || a.input || '') : /\bapply_patch\b[\s\S]*\*\*\* Begin Patch/.test(cmd) ? cmd : '';
    const home = a.workdir ? full(s, folder(a.workdir)) : s.here || s.cwd, dir = patch && cmd ? folderOf(cmd, home, /\bapply_patch\b/) : home;
    const files = patch && [...patch.matchAll(/\*\*\* (?:Update|Add|Delete) File: (.+)/g)].map(m => m[1].trim());
    s.pending.set(p.call_id, { t, tool: String(p.name || 'tool'), cmd: patch ? '' : cmd, dir, ...(patch && { files: files.length ? files : ['file'] }), ...(PLAN.test(p.name) && { plan: a }), ...(a.questions && { q: asks(a.questions) }) });
    if (p.name === 'request_user_input') note(s, t, 'question');
    s.ended = false; active(s, t);
  }
  if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') {
    const w = s.pending.get(p.call_id); if (!w) return;
    s.pending.delete(p.call_id); active(s, t);
    if (w.tool === 'exec' || w.tool === 'wait') return;   // the work inside has its own items
    const ok = exitOf(p.output); if (w.plan && ok !== false && !/^\s*(?:failed to parse|unsupported call|update_plan is\b)/i.test(textOf(p.output))) plan(s, t, w.tool, w.plan);
    if (w.files) { if (ok !== false && !/^apply_patch verification failed/.test(textOf(p.output))) edited(s, t, w.t, w.files, w.dir); }
    else if (w.cmd) command(s, { ...w, t, from: w.t, out: textOf(p.output), ok });
    else add(s, { t, kind: 'tool', text: clean(w.tool, 140), ok: ok !== false });
    // `js` drives the browser and the screen. Images from other tools are files being read.
    const img = w.tool === 'js' && Array.isArray(p.output) && p.output.findLast(x => x?.type === 'input_image')?.image_url, m = img && String(img).slice(0, 40).match(/^data:(image\/\w+);base64,/);
    if (m) shot(s, t, m[1], img.slice(m[0].length));
  }
}

// ---- Inbox ----
// Anything else (Night Shift, a local model) can append plain JSON lines. Its checks are
// its own word, so they show as claims and never earn proof.
export function inboxLine(s, o) {
  const t = when(o.t); s.cwd ||= clean(o.project, 60); s.nameHint ||= clean(o.name, 24);
  if (o.kind === 'ask') return prompt(s, t, String(o.text ?? ''));
  if (o.kind === 'end') return endTurn(s, t);
  if (!['say', 'edit', 'run', 'check'].includes(o.kind)) return;
  s.ended = false;
  add(s, { t, kind: o.kind, text: clean(o.text), ...(o.kind === 'check' && { result: 'claimed' }) });
}
