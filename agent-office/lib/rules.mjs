// What counts as a check, whether it passed, which commands change code, and what must never reach the page.
import os from 'node:os'; import path from 'node:path';

// Only what the shell would run. Text in quotes, in a comment or on its way into a file can name a
// check without running it, so it becomes dots. `sh -c '…'` is opened up, because that text does run.
// The length never changes, so a place in here is the same place in the command.
// In a container or on another computer it runs in a folder that cannot be known here, so there it stays text.
const cut = cmd => String(cmd || '').slice(0, 1e5), dots = s => '.'.repeat(s.length);
const AWAY = /\b(?:docker|podman|kubectl|ssh|vagrant|limactl|devcontainer)\b[^\n;&|]*$/;
const bare = cmd => cut(cmd)
  .replace(/(?<!<)(<<(?!<)-?[ \t]*(['"]?)([A-Za-z_]\w*)\b\2[^\n]*)(\n(?:[\s\S]*?\n)??[ \t]*\3[ \t]*(?=\n|$)|\n[\s\S]*|$)/g, (_, head, quote, word, body) => head + dots(body))
  .replace(/((?<![\w.-])(?:ba|z)?sh(?:\s+-[\w-]+)*\s+-\w*c\s+)(?:'([^']*)'|"([^"\\]*(?:\\[\s\S][^"\\]*)*)")/g, (all, head, a, b, i, cmd) => AWAY.test(cmd.slice(Math.max(0, i - 300), i)) ? all : head + '(' + (a ?? b) + ')')
  .replace(/\\[\s\S]|'[^']*'|"[^"\\]*(?:\\[\s\S][^"\\]*)*"|(?<![^\s;&|(])#[^\n]*/g, m => m === '\\\n' || m[0] === '#' ? ' '.repeat(m.length) : dots(m));

// A script such as `box.sh DIR npm test` runs the check it is given.
const START = String.raw`(?:^|[;&|\n(]|\b(?:do|then|else)\s)[^\S\n]{0,99}(?:[A-Za-z_]\w*=[^\s;&|]{0,999}\s+|env\s+(?:-\S+\s+)*|time\s+|timeout\s+[\w.]+\s+|npx\s+(?:-\S+\s+)*|(?:pnpm|yarn|npm)\s+exec\s+(?:--\s+)?|uv run\s+|poetry run\s+)*(?:[\w.~/{}$@+-]+\.sh\s+(?<arg>[^-\s;&|(][^\s;&|]*\s+)?)?`;
const FLAGS = String.raw`(?:(?:-s|--silent|--(?:prefix|cwd)[= ]\S+|-w[= ]?[^\s=]\S*|--workspace[= ]\S+|-C\s+\S+)\s+)*`;
const TOOLS = String.raw`(?:(?:npm|pnpm|yarn|bun)\s+${FLAGS}(?:run\s+${FLAGS})?(?<script>(?:test|lint|build|typecheck|check|e2e)\b[\w:.-]*)|(?:python3?\s+-m\s+)?(?<tool>node\s+--test\b|(?:pytest|unittest|vitest|jest|mocha|eslint(?!\s+-v\b)|mypy|pyright|tsc(?!\s+-v\b))(?![\w-])|ruff\s+check\b|swiftc\s+-typecheck\b|playwright\s+test\b|cargo\s+(?:test|check|clippy)\b|go\s+(?:test|vet)\b|swift\s+test\b|xcodebuild\s+test\b|make\s+(?:test|check)\b))`;
// Asking a tool for its version, its help or its list of tests checks nothing.
const CHECK = new RegExp(START + TOOLS + String.raw`(?![^\n;&|]{0,999}\s--?(?:version|help|h|V|list|listTests|collect-only|co|no-run|clearCache|showConfig|init|if-present|dry-run)\b)`, 'gm');
const checksIn = sh => [...sh.matchAll(CHECK)], ONE = new RegExp(TOOLS, 'g');
const MANY = 100;   // nobody types more checks than this in one command, and reading them all takes long

export const isCheck = cmd => checksIn(bare(cmd)).length > 0;
const count = (re, s) => (s.match(re) || []).length;
// The name of a check, once for each time it runs: `test:ui` for `npm run test:ui`, else the tool's own name.
// `for t in ui app; do npm run test:$t` runs test:ui and test:app. A name that only the shell knows ends in *.
// loop: where a loop with a plain list begins. many: it runs in a loop, and nobody can tell how often.
function called(m, sh, raw) {
  const { script, tool } = m.groups, stop = m.index + m[0].length, before = sh.slice(0, stop), end = stop + sh.slice(stop).match(/^[^\s;&|()<>]*/)[0].length;
  const word = tool ? tool.replace(/\s+/g, ' ') : raw.slice(stop - script.length, end).replace(/["'\\]/g, '');
  const deep = count(/\bdo\s/g, before) - count(/\bdone\b/g, before), out = { end, many: deep > 0, loop: undefined, v: '', items: [] };
  const head = deep === 1 && [...before.matchAll(/\bfor\s+(\w+)\s+in\s([^;\n]*)[;\n]\s*do\s/gd)].pop();
  if (head && !/\bdo\s/.test(before.slice(head.index + head[0].length))) {
    const items = raw.slice(...head.indices[2]).trim().split(/\s+/);
    if (items.length <= MANY && items.every(x => /^(["']?)[\w.:@%+,\/-]+\1$/.test(x))) Object.assign(out, { many: false, loop: head.index, v: head[1], items: items.map(x => x.replace(/["']/g, '')) });
  }
  const fill = x => word.replace(new RegExp(`\\$(?:${out.v}(?!\\w)|\\{${out.v}\\})`, 'g'), () => x);
  return { ...out, names: (out.items.length ? out.items.map(fill) : [word]).map(n => n.replace(/\$.*$/, '*').replace(/[:.]$/, '')) };
}
export const kindsOf = cmd => { const sh = bare(cmd); return [...new Set(checksIn(sh).slice(0, MANY).flatMap(m => called(m, sh, cut(cmd)).names))]; };

// ---- Where a command runs ----
// One round asks about the same few folders many thousands of times, so these two remember their answers. An answer depends on
// the name alone and never on the disk, so it cannot go out of date.
const once = fn => { const had = new Map(); return f => { let v = had.get(f); if (v === undefined) { v = fn(f); if (had.size >= 20000) had.clear(); had.set(f, v); } return v; }; };
export const real = once(f => f.replace(/^\/private(?=\/(?:tmp|var)(?:\/|$))/, '').replace(/(?<=[^\/])\/+$/, ''));   // two names for the same folder
// A worktree lies inside its project's folder, but it is a separate copy.
const tree = once(f => f.match(/^.*\/\.?worktrees\/[^\/]+/)?.[0] || '');
export function inside(file, dir) {
  const f = real(file), d = real(dir); return (f === d || f.startsWith(d === '/' ? d : d + '/')) && tree(f) === tree(d);
}
// These two name the folder the command is in, or one above it. They become a variable of the same length.
const HERE = /\$\((?:git rev-parse --show-toplevel|pwd)(?: 2>\/dev\/null)?\)/g;
// So does a new folder that mktemp makes among the temporary files.
const MKTEMP = /\$\(mktemp(?:\s+-[dqu]*(?:t(?:\s+[\w.][\w.-]*)?)?)*(?:\s+"?(?:\/private)?(?:\/tmp\/|\$\{?TMPDIR\b)[^()"]*"?)?\)/g;
const PART = /'([^']*)'|"((?:[^"\\]|\\[\s\S])*)"|\\([\s\S])|([^\s;&|()<>'"\\]+)/gy;
// Follows cd and simple variables through a command. at(i) is the folder at place i, or '' when the
// command does not say it clearly.
function follow(cmd, dir) {
  const same = x => m => '$' + x.repeat(m.length - 1), raw = cut(cmd).replace(HERE, same('Q')).replace(MKTEMP, same('T')), sh = bare(raw), seen = [], back = [];
  const finds = /\bCDPATH=/.test(raw);
  let now = dir || '', vars = new Map([['HOME', os.homedir()], ['TMPDIR', '/tmp']]), from = 0, steps = 0, list = now, or = false;
  // The first word as the shell reads it. undefined when only the shell can know it.
  const word = (s, globs) => {
    let out = '', known = /^(?:[^"]|"(?:[^"\\]|\\[\s\S])*")/.test(s = s.trimStart()) || !s;   // not when a quote never closes
    const get = n => /^(?:Q{4,}|PWD)$/.test(n) ? now : /^T{8,}$/.test(n) ? '/tmp/made' : vars.get(n);
    const fill = x => x.replace(/\$(?:\{(\w+)\}|(\w+))/g, (_, a, b) => { const v = get(a || b); if (!v) known = false; return v || ''; });
    if (/^~(?=[/\s;&|)]|$)/.test(s)) { out = os.homedir(); s = s.slice(1); }
    for (const [, one, two, next, plain] of s.matchAll(PART)) {
      const x = one ?? next ?? fill(two ?? plain); if (one === undefined && next === undefined && (/[$`]/.test(x) || (plain && !globs && /[*?{[]/.test(x)))) known = false;
      out += x;
    }
    return known ? out : undefined;
  };
  const go = (at, w) => w === undefined || w === '-' ? '' : path.isAbsolute(w) ? path.resolve(w) : at && path.resolve(at, w);
  const step = end => {
    const s = sh.slice(from, end), text = raw.slice(from, end), cd = s.match(/^\s*(?:(?:if|while|then|do|else|[{!])\s+)*(?:[A-Za-z_]\w*=\S*\s+)*(?:builtin\s+|command\s+)?(cd|pushd|popd)(?![\w-])(?:\s+(?:-[LPe]+|--)(?=\s|$))*/);
    if (cd) {
      // With CDPATH set, a plain name can lie anywhere.
      const to = text.slice(cd[0].length), w = word(to), next = cd[1] === 'popd' ? '' : !to.trim() ? os.homedir() : finds && w && !/^\.{0,2}(?:\/|$)/.test(w) ? '' : go(now, w);
      // `cd a || cd b` and `if …; then cd a; else cd b; fi`: only the shell knows which one it did.
      now = (or || /^\s*else\b/.test(s)) && next !== now ? '' : next;
    }
    else if (/^\s*eval\b/.test(s) && /\b(?:cd|pushd|popd)\b/.test(text)) now = '';
    else if (/^\s*(?:(?:export|local|readonly)\s+)?(?:[A-Za-z_]\w*=\S*(?:\s+|$))+$/.test(s))
      for (const m of s.matchAll(/(?<!\S)([A-Za-z_]\w*)=/g)) { const v = text.slice(m.index + m[0].length); vars.set(m[1], /^\S/.test(v) ? word(v) : ''); }
    seen.push([end, now]);
  };
  for (const m of sh.matchAll(/&&|\|\||[;&|\n()]/g)) {
    if (++steps > 1000) break;   // nobody types this many: from here on the folder counts as not known
    const sign = m[0], alone = sign === '&' && !/[<>|]/.test(sh[m.index - 1] || '') && sh[m.index + 1] !== '>';
    step(m.index); from = m.index + sign.length; or = sign === '||';
    // What stands before a single & runs apart, so a cd in there moves nothing that comes after it.
    if (alone) { now = list; seen.push([m.index, now]); }
    if (sign === '(') { back.push([now, vars, list]); vars = new Map(vars); }
    else if (sign === ')' && back.length) { [now, vars, list] = back.pop(); seen.push([from, now]); }
    if (alone || /[;\n(]/.test(sign)) list = now;
  }
  if (steps > 1000) { seen.push([from, '']); vars.clear(); } else step(sh.length);
  return { raw, sh, word, go, at: i => { let a = dir || ''; for (const [end, x] of seen) { if (end > i) break; a = x; } return a; } };
}
// The folder in which a word of the command runs.
export const folderOf = (cmd, dir, word) => { const f = follow(cmd, dir); return f.at(Math.max(0, f.sh.search(word))); };
// Options that name the project a check looks at. For pytest a root is only a setting, and for vitest and
// playwright a "project" is a name.
const brief = o => o.length < 3 ? o : o.replace(/-/g, '').toLowerCase();
const moves = (o, tool) => /^(?:-C|prefix|cwd|packagepath|manifestpath)$/.test(o) || (/^root(?:dir)?$/.test(o) && !/pytest|unittest/.test(tool))
  || (/^(?:-[pb]|project|build|workspace)$/.test(o) && /^(?:tsc|pyright|xcodebuild)/.test(tool));
// Options that only say where output goes, or that take a pattern which can look like a path.
const ASIDE = /^(?:-[okgtIFL]|output|out(?:put)?file|outdir|junitxml|basetemp|cache(?:dir|directory|location)|coveragedirectory|coverage\.reportsdirectory|cov(?:report|config)|logfile|reportlog|jsonreportfile|targetdir|buildpath|scratchpath|deriveddatapath|resultbundlepath|clonedsourcepackagesdirpath|modulecachepath|sdk|tsbuildinfofile|ignore|ignorepath|\w*ignorepatterns?|test(?:path|name|skip)patterns?|exclude|grep|base(?:url|href|path)?|publicpath|(?:test)?reporter(?:destination)?|envfile|\w*profile)$/;
// What starts a tool that is installed only in the project.
const LAUNCH = /(?:npx\s+(?:-\S+\s+)*|(?:pnpm|yarn|npm)\s+exec\s+(?:--\s+)?|(?:uv|poetry) run\s+)+$/;
// Cuts whole paths down to the folder that the check runs in. '' when a path to somewhere else is left.
function short(line, dir) {
  const here = new RegExp(`(?<=[\\s"'=]|\\s-\\w)${dir.replace(/[^\w/]/g, '\\$&')}(?:(/)(?=[^\\s"'])|/?(?=["'\\s]|$))`, 'g'), s = dir === '/' ? line : line.replace(here, (_, more) => more ? '' : '.');
  return /(?:^|[\s"'=:,@{\[]|\s["']?-\w)[~/]/.test(s) || (dir !== '/' && s.includes(dir)) ? '' : s;
}
// Every place in a command where a check runs, with the folder it judges: the one it runs in, or the project that
// an option names. '' when anything it is given lies outside that folder, because then nobody can tell.
function runsOf(cmd, dir) {
  const f = follow(cmd, dir), found = checksIn(f.sh), home = os.homedir();
  const runs = found.slice(0, MANY).map(m => {
    const run = called(m, f.sh, f.raw), text = f.raw.slice(m.index), end = run.end - m.index, tool = m.groups.tool || '', given = [];
    let at = f.at(m.index), last = '';
    // `box.sh DIR npm test`, `npm --prefix DIR test` and `env --chdir=DIR npm test` run it in DIR.
    const box = m.groups.arg && !/^(?:\d[\w.]*|npx|env|time|uv|poetry|node|python3?)\s/.test(m.groups.arg) && m[0].match(/\.sh\s+/), moved = [...m[0].matchAll(/\s(?:--(?:prefix|cwd)[= ]|--chdir=|-C\s*)/g)];
    for (const x of [...moved, box].filter(Boolean).sort((a, b) => a.index - b.index)) at = f.go(at, f.word(text.slice(x.index + x[0].length)));
    const words = f.sh.slice(run.end).match(/^(?:[^;&|\n()<>$]+|[<>]&|&>|\$\([^()\n]*\)|[<>$])*/)[0], all = m[0] + words.split(/\s--(?=\s|$)/)[0];
    // One package of several, by its name. The name does not say where it lies.
    if (m.groups.script ? /\s(?:-w|-F|--workspace|--filter)(?![\w-])/.test(all) : /^cargo/.test(tool) && /\s(?:-p|--package)(?![\w-])/.test(all)) at = '';
    let base = at;   // where its words are read from
    const ran = at, begin = [...m[0].matchAll(ONE)].pop()?.index ?? 0, front = m[0].slice(0, begin), call = m[0].slice(begin), kept = [];
    for (const a of words.matchAll(/\S+/g)) {
      let own = text.slice(end + a.index, end + a.index + a[0].length).replace(/\\(?=["'])/g, ''), name = last; last = '';
      if (/[<>]/.test(a[0])) { if (/[<>]$/.test(a[0])) last = '>'; continue; }
      if (name === '>') continue;
      kept.push(text.slice(end + a.index, end + a.index + a[0].length));
      const option = own.match(/^["']?(--?[A-Za-z](?:[\w-]|\.(?![./]))*)(=?)/);
      if (option) {   // `--root DIR`, `--root=DIR` and `-cFILE`
        name = option[1]; own = own.slice(option[0].length);
        if (/^["']?(?:\s|$)/.test(own)) { if (!option[2]) last = name; continue; }
      }
      const o = brief(name), to = moves(o, tool);
      if (!to && (ASIDE.test(o) || !/^["']?(?:[/~$]|[^\s"']*worktrees\/|[^\s"']*\.\.(?:\/|["']?(?:\s|$)))/.test(own))) continue;
      const p = f.go(base, f.word(own, true)), up = path.dirname(p || '/');
      if (to) {   // a setup file speaks for its own folder, and one in `config/` for the folder around it
        at = !p ? '' : !/\.(?:json|toml|xcodeproj|xcworkspace)$/i.test(p) ? p : /\/\.?(?:ts)?configs?$/i.test(up) && base && inside(up, base) ? base : up;
        if (/^(?:-C|prefix|cwd)$/.test(o)) base = at;
      } else if (p || !name || /conf|root|dir|path|file|project|^-[cs]$/.test(o)) given.push(p);
    }
    if (given.some(p => !p || (at && !inside(p, at) && !inside(at, p)))) at = '';
    // Your home folder, and what lies above it, is no project, unless the session itself works there.
    if (at && inside(home, at) && real(at) !== real(dir || '')) at = '';
    // line, in: the words that run this check again, and the folder to run them in. '' when they cannot be told, or are not safe to show.
    // A script runs without its options, so it is the whole of it, unless they named other packages or another folder.
    // Other tools need theirs, such as `tsc --noEmit`, and what starts them, such as `npx`. What a wrapper script does, nobody knows.
    const name = run.names.length === 1 && !/[*$`]/.test(run.names[0]) ? run.names[0] : '', wide = /\s--?(?:workspaces|ws)\b/.test(all);
    // A variable set for it, such as `PYTHONPATH=src pytest`, can decide the result, and its value may be a secret.
    const env = [...front.matchAll(/(?<![\w-])([A-Za-z_]\w*)=/g), ...[...f.sh.slice(0, m.index).matchAll(/(?<![\w-])export\s+([^;&|\n]*)/g)].flatMap(x => [...x[1].matchAll(/(?<!\S)([A-Za-z_]\w*)=/g)])].some(x => !/^(?:CI|NO_COLOR|FORCE_COLOR|TERM|PATH)$/.test(x[1]));
    const again = !name || !at || env ? '' : m.groups.script ? wide || at !== base ? '' : `${call.match(/^\w+/)[0]} ${/^\w+\s[^\n]*\brun\s/.test(call) ? 'run ' : ''}${name}`
      : !ran || /\.sh\s/.test(front) || moved.length ? '' : short([text.slice(begin - (front.match(LAUNCH)?.[0].length ?? 0), end).trim(), ...kept].join(' ').replace(/[ \t]+/g, ' '), ran);
    const line = again.length <= 160 && !/[$`\n\\]/.test(again) && clean(again, 200) === again ? again : '';
    // by: what starts the check, such as `timeout` or `npx`.
    return { ...run, line, in: m.groups.script ? at : ran, index: m.index, at, wide, by: m[0].slice(0, -(m.groups.script || m.groups.tool).length).split(/[^\w.-]+/) };
  });
  return { raw: f.raw, sh: f.sh, runs, more: found.length > MANY };
}
// Every check in a command, by name, with the folder it judges.
export const checksOf = (cmd, dir) => isCheck(cmd) ? [...new Map(runsOf(cmd, dir).runs.flatMap(r => r.names.map(name => [`${name}\n${r.at}`, { name, at: r.at }]))).values()] : [];

// Documents need no check. These two kinds of text file do: they steer a build.
export const isNote = file => /\.(?:md|txt)$/i.test(file) && !/(?:^|[\\/])(?:requirements[^\\/]*|CMakeLists)\.txt$/i.test(file);
// Temporary files, unless the session itself works there, and what tools keep for themselves.
const TEMP = /^\/(?:tmp|var\/folders)\/|\/\.claude\/jobs\/[^/]+\/tmp\//;
export const temp = (cwd, file) => TEMP.test(real(file)) && !(cwd && real(file).startsWith(real(cwd) + '/'));
export const MADE = /(?:^|\/)(?:node_modules|__pycache__|\.(?:cache|git|impeccable|next|pytest_cache|venv))(?:\/|$)/;
// Which kind of work a changed file belongs to.
const PAPER = /\.(?:docx?|pptx?|xlsx?|pdf|csv|tex|rtf|pages|key|numbers)$/i, LOOKS = /\.(?:css|scss|less|html?|svg|png|jpe?g|webp|gif|ico|icns|glb|blend|fig|sketch|psd|ai)$/i;
export const jobOf = file => isNote(file) || PAPER.test(file) ? 'writer' : LOOKS.test(file) ? 'designer' : 'builder';

// Shell commands that clearly write a code file outside temporary folders. Others are missed.
const EXT = String.raw`\.(?:[cm]?[jt]sx?|css|scss|html?|vue|svelte|astro|py|rb|go|rs|swift|sh|zsh|sql)`;
const CODE = String.raw`(?!(?:/private)?/(?:tmp|var)/)[\w@.~/*{},-]*[\w*}-]${EXT}\b`;
const IN_PLACE = new RegExp(String.raw`\b(?:sed|perl)\b(?=([^\n;|&]{0,999}?\s-\w*i\b))\1[^\n;|&]{0,9999}?\s${CODE}`, 'g');
const REDIRECT = new RegExp(String.raw`(?<![<>=&-])>{1,2}[ \t]*${CODE}`, 'g');
const PROGRAM = /(?<![.\w])open\((?:(?!\bopen\()[^\n]){0,200}?,\s*(?:mode\s*=\s*)?["'][wax][bt+]{0,2}["']|\.write_text\(|\bwriteFile(?:Sync)?\(/g;
const NAMED = new RegExp('["\'`]' + CODE + '["\'`]');
const lastAt = (re, s) => [...s.matchAll(re)].pop()?.index ?? -1;
function lastWrite(cmd) {
  const raw = cut(cmd), sh = bare(raw);
  return Math.max(lastAt(IN_PLACE, sh), lastAt(REDIRECT, sh), NAMED.test(raw) ? lastAt(PROGRAM, raw) : -1);
}
export const writes = cmd => lastWrite(cmd) >= 0;
const STEP = /(?:[^&|;\n]|(?<!&)&(?!&)|(?<!\|)\|(?!\|))+/g;   // one step of a command, with its pipes
// A step that only shows something changes nothing, such as `echo "exit $?"` or `tail -3 log`.
const shows = (s, raw) => !/>(?!&|\s*\/dev\/null)/.test(s) && s.split('|').every(x => HARMLESS.test(x) || /^\s*(?:e?grep|rg)\b/.test(x)) && !/(?:\$\(|`)(?!\s*(?:date|cat|head|tail|wc|ls|grep|pwd|basename)\b)/.test(raw);
// The place of the last change that a command makes. If its words do not show one, any other step that is not a check may be it.
export function lastChange(cmd) {
  const at = lastWrite(cmd), raw = cut(cmd); if (at >= 0) return at;
  const steps = [...bare(raw).matchAll(STEP)].filter(m => m[0].trim()).reverse();
  const i = steps.slice(0, MANY).findIndex(m => !isCheck(m[0]) && !shows(m[0], raw.slice(m.index, m.index + m[0].length)));
  return i >= 0 ? steps[i].index : steps[MANY]?.index ?? -1;
}
// Does the last check come after the last change?
export function checksLast(cmd) { const check = checksIn(bare(cmd)).pop(); return !!check && lastChange(cmd) < check.index; }
// The steps after the last check that maybe change files, such as a formatter, as text. '' if there are none.
export function moreAfter(cmd) {
  const raw = cut(cmd), sh = bare(raw), from = checksIn(sh).pop()?.index ?? sh.length;
  return [...sh.slice(from).matchAll(STEP)].slice(0, MANY).filter(m => !isCheck(m[0]) && !KEEPS.test(m[0]) && !shows(m[0], raw.slice(from + m.index, from + m.index + m[0].length))).map(m => m[0]).join('\n');
}
// Steps whose job is to rewrite code files.
export const FORMATS = /(?<![\w./-])(?:format|fmt|prettier|biome|black|isort|gofmt|rustfmt|swiftformat)(?![\w-]|:check|[^\n]{0,300}?\s--(?:check|list-different)\b)|\s--(?:fix|write)(?![\w-])/;
// Is its last step the one that writes? Then a command in the background was writing until it ended.
export const writesLast = cmd => lastWrite(cmd) > ([...bare(cmd).trimEnd().matchAll(/&&|\|\||[;\n](?!$)/g)].pop()?.index ?? -1);
// The names that a program writes to, each with its place in the command: what it gives to open(…, 'w'), to
// writeFile(…) or to Path(…).write_text. Other names in its text may only be read, or be part of a
// replacement. undefined when only the program can know the name.
const inQuotes = s => s.trim().match(/^[frbu]{0,2}(["'`])([^"'`\n]*)\1$/)?.[2];
function targets(raw) {
  const out = [], known = new Map();
  // Every name that a variable is given: `p = 'a.js'`, `p = Path('a.js')`, `for p in ['a.js', 'b.js']`.
  const valuesOf = v => {
    if (known.has(v)) return known.get(v); const list = [];
    for (const m of raw.matchAll(new RegExp(String.raw`(?<![.\w])${v}(?:[ \t]*=(?![=>])|[ \t]+(?:in|of)[ \t])[ \t]*(?:(?:\w+\.)?Path\()?(?:([frbu]{0,2}(["'\x60])[^"'\x60\n]{0,300}\2)\)?[ \t]*(?=[;\n:,#)]|$)|[\[(]([^\])]{0,2000})[\])])?`, 'g'))) {
      const all = m[3]?.match(/(["'`])[^"'`\n]*\1/g);
      if (m[1]) list.push(inQuotes(m[1])); else if (all && !m[3].replace(/(["'`])[^"'`\n]*\1|[\s,]/g, '')) list.push(...all.map(inQuotes)); else list.push(undefined);
    }
    known.set(v, list.length ? list : [undefined]); return known.get(v);
  };
  for (const m of raw.matchAll(PROGRAM)) {
    if (out.length > 200) { out.push([m.index, undefined]); break; }
    const before = raw.slice(Math.max(0, m.index - 300), m.index);
    const arg = (m[0][0] === '.' ? before.match(/\bPath\(([^()\n]*)\)$/)?.[1] ?? before.match(/(?<![.\w)\]])\w+$/)?.[0] : raw.slice(m.index + m[0].indexOf('(') + 1).match(/^[^,)\n]{0,300}/)[0])?.trim() || '';
    for (const x of /^\w+$/.test(arg) ? valuesOf(arg) : [inQuotes(arg)]) out.push([m.index, x]);
  }
  return out;
}
// The code files that a command writes, as far as its words tell. file is '' when its name is not clear, for
// example `{B}/a.html` or `*.js`. dir is the folder of the change, or the one that the command ran in when no
// folder is named. A folder that nobody named must never appear here, because no check could ever run in it.
export function writesIn(cmd, dir) {
  const f = follow(cmd, dir), out = [], code = new RegExp(`^${CODE}$`), ends = new RegExp(EXT + '$', 'i');
  const add = (i, p, name) => {
    const up = p ? path.dirname(p) : f.at(i), open = p ? up.search(/\/[^/]*[*?{]/) : -1;
    out.push({ file: /[*?{]/.test(p) ? '' : p, dir: open < 0 ? up : up.slice(0, open) || '/', name });
  };
  for (const m of f.sh.matchAll(IN_PLACE)) for (const w of f.sh.slice(m.index).match(/^[^;&|\n]*/)[0].split(/[\s<>()]+/)) if (code.test(w)) add(m.index, f.go(f.at(m.index), f.word(w, true)), w);
  for (const m of f.sh.matchAll(REDIRECT)) { const w = m[0].replace(/^>+[ \t]*/, ''); add(m.index, f.go(f.at(m.index), f.word(w, true)), w); }
  if (NAMED.test(f.raw)) for (const [i, name] of targets(f.raw)) {
    if (name === undefined || /[{}$*]/.test(name)) add(i, '', name || 'code'); else if (ends.test(name)) add(i, f.go(f.at(i), name), name);
  }
  return out;
}

// A line for one passed test, a test's name, or a commit. Its text may say "3 failed".
const GOOD_LINE = /^[ \t]*(?:✔|✓|√|ok \d|# Subtest:|\[[^\]\n]* [0-9a-f]{7,40}\] |[0-9a-f]{7,40} )[^\n]*/gm;
// Counts that a test runner prints. The same words right after a quote are source code being shown.
const PASSED = /(?<![^\s:(])(?:(?:#|ℹ) pass [1-9]|[1-9]\d* pass(?:ed|ing)\b)/g;
const NO_FAILS = /(?<![^\s:(])(?:(?:#|ℹ) fail 0\b|0 fail(?:ed|ing|ures?)\b)/g;
const FAILED = /(?<![^\s:(])(?:(?:#|ℹ) (?:fail|cancelled) [1-9]|[1-9]\d* (?:tests? )?fail(?:ed|ing|ures?)?\b|[1-9]\d* errors? in [\d.]+s)|^[ \t]*not ok\b(?!.*# (?:TODO|SKIP))|^FAIL(?:ED)?\b|^[ \t]*✘ Test run with \d+ tests?\b.* failed\b|error TS\d|npm ERR!|npm error/m;
const NOTHING_RAN = /(?:#|ℹ) pass 0\b|\b0 pass(?:ed|ing)\b|\b(?:Ran|Executed) 0 tests\b|\bno tests? (?:files )?(?:found|to run|ran|specified)\b|\[no test files\]|^make: (?:Nothing to be done for )?.(?:test|check)\b|\b[1-9]\d* skipped\b/im;
const RAN = /\b(?:Ran|Executed|test run with) [1-9]\d* tests?\b|^ok[ \t]+\S+[ \t]+(?:\(cached\)|[\d.]+s)(?!.*\[no tests)/im;
// A crash. Asked last, because passing tests can print errors too.
const CRASHED = /^\w*(?:Error|Exception)(?: \[\w+\])?:(?! [Nn]o tests? (?:files )?(?:found|specified)\b)|^Traceback \(|^Node\.js v\d|^ +operator: '|\b[1-9]\d* (?:previous )?errors?\b(?! \(\d+ fixed, 0 remaining)|:\d+:\d+: (?:fatal )?error: |^error\[E\d+\]: |^error: could not compile\b/m;
// What else prints a failure: a linter, a compiler, and npm, which also names the script that failed.
const LINT_LINE = /^.*(?:✖ \d+ problems?\b|\berror TS\d|\bFound \d+ errors?\b(?! \(\d+ fixed, 0 remaining)).*$/gm, NPM_LINE = /^npm (?:error|ERR!).*$/gm, BLAMED = /^npm (?:error|ERR!) .*\bscript [`"']([\w:.-]+)[`"'] failed/gm;
// Why a check never ran: its script or its program is not there. The name tells which one.
const MISSING = /\b(?:missing script:?|couldn't find a script named|error command|script not found)\s+["'`]?([\w:.-]+)|(?<![\w.-])([\w.-]+): command not found(?![:\w])|\bcommand not found: ([\w.-]+)|\bno module named '?(\w+)/gi;
const SCRIPT = /^(?:test|lint|build|typecheck|check|e2e)\b/;
// A line of the program's own log, such as "upload: 2 failed, trying again", and not one of a test runner.
const LOGGED = /^(?![ \t=✘]*(?:tests?\b|\d|fail)).*(?<![^\s:(])[1-9]\d* (?:tests? )?fail/i;
// The changed lines that `git diff` shows. They can hold any text. The head of a hunk tells how many old and new lines
// follow. What comes after those stays, because the numbers of a test runner can begin with a space too.
const HUNK = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@.*((?:\n[ +\\-].*)*)/gm;
const unhunk = (_, before = 1, after = 1, body) => {
  const lines = body.split('\n'); let i = 1, old = +before, now = +after;
  for (; i < lines.length && (old > 0 || now > 0 || lines[i][0] === '\\'); i++) { if (/^[ -]/.test(lines[i])) old--; if (/^[ +]/.test(lines[i])) now--; }
  return lines.slice(i).map(l => '\n' + l).join('');
};
// The numbers that a test runner prints at its end, in this order. When the order starts again, another run has ended.
// join: one `cargo test` prints several "test result" lines, so those next to each other count as one end.
const NUMBERS = ['tests', 'suites', 'pass', 'fail', 'cancelled', 'skipped', 'todo', 'duration_ms'];
const NUMBER_LINE = /^[ \t]*(?:#|ℹ) (tests|suites|pass|fail|cancelled|skipped|todo|duration_ms)\b.*|^[ \t=]*(?:Tests:?[ \t]+|test result: \w+\. |Executed (?=\d))?\d+ (passing|failing|passed|failed|skipped|tests?,)(?![\w-]).*/gm;
function endings(text, join = false) {
  const out = []; let last = 99, cargo = false;
  for (const m of text.matchAll(NUMBER_LINE)) {
    const n = m[1] ? NUMBERS.indexOf(m[1]) + 1 : m[2] === 'passing' ? 1 : m[2] === 'failing' ? 2 : 0, was = cargo; cargo = /^[ \t]*test result:/.test(m[0]);
    if (n <= last && !(join && was && cargo)) out.push({ to: 0, bad: false });
    const e = out.at(-1); e.to = m.index + m[0].length; e.bad ||= FAILED.test(m[0]); last = n || 99;
  }
  return out;
}

// Exit codes of a command that was stopped, by you, by `timeout` or by the end of a pipe. It has not failed.
export const STOPPED = new Set([124, 130, 137, 141, 143, 144]);
// Does a pass of check o also stand for check k? Only the same check clears its own failure,
// so a passing lint cannot hide failing tests.
export const covers = (o, k) => k === o || k.startsWith(o + ':') || (o === 'test' && k === 'node --test');
const clears = (x, y) => covers(x.name, y.name) && (y.at === x.at || !!(x.at && y.at && inside(y.at, x.at)));   // in the same folder, or below
// Where a list of commands ends: `a && b | c` is one list, also over several lines.
const LONE = /(?<![<>&|])&(?![&>\d])/, STOP = new RegExp(String.raw`;|\n(?<!(?:&&|\||\n)[^\S\n]*\n)|` + LONE.source);
const ASKS = /[;&|\n][ \t]*(?:git\s+)?(?:e?grep|rg|diff|cmp)\b[^;&|\n]*$/;   // these also end with 1 when they find nothing, or a difference
const HARMLESS = /^\s*(?:echo|printf|true|date|pwd|cat|head|tail|wc|ls|:)(?![\w-])/;
// Steps that print nothing which looks like the error of a check, and those that hardly ever fail.
const OPENS = String.raw`^\s*(?:(?:if|then|else|elif|do|while|until|time|!)\s+|[({]\s*)*`, SETS = String.raw`(?:[A-Za-z_]\w*=\S*\s+)*[A-Za-z_]\w*=(?:\S*|\$\((?:cat|date|git|grep|head|ls|mktemp|pwd|tail|wc|basename|dirname)\b[^\n]*)\s*$|[)}]|$`;
const QUIET = new RegExp(OPENS + String.raw`(?:(?:cd|pushd|popd|set|export|unset|local|source|sleep|wait|git|cp|mv|rm|mkdir|touch|sed|kill|for|done|fi|esac|exit|break|continue|read|command|which|type|cargo\s+fmt)(?![\w-])|(?:\.|\[\[?|test)(?=\s)|${SETS})`);
const SAFE = new RegExp(OPENS + String.raw`(?:(?:cd|pushd|popd|set|export|unset|sleep|echo|printf|true|date|pwd|mkdir|touch|rm)(?![\w-])|:(?=\s)|${SETS})`);
const PIPED_TO = /^\s*(?:&\s*)?(?:e?grep|rg|head|tail|tee|sed|awk|sort|uniq|cut|cat|wc|less|tr|fold|xcpretty)\b/;
// Steps that change no file of the work, and those that show the text of files.
const KEEPS = new RegExp(OPENS + String.raw`(?:(?:cd|pushd|popd|set|export|unset|sleep|wait|p?kill|exit|rm|fi|done|esac|sed\s+-n|ps|lsof|awk|jq|diff|cmp|which|type|command\s+-v|du)(?![\w-])|git\s+(?:-C\s+\S+\s+)?(?:status|diff|log|show|add|commit|push|fetch|branch)\b|[)}]|$)`);
const VIEWS = new RegExp(OPENS + String.raw`(?:cat|head|tail|e?grep|rg|sed\s+-n)(?![\w-])`), GIT_TEXT = new RegExp(OPENS + String.raw`git\s.{0,200}?\b(?:diff|show|log|blame|grep)\b`);

// `npm test > log 2>&1; echo "exit $?"` prints the exit code of the list before it, and `code=$?; …; echo "$code"`
// does so later on. This gives the pattern of that line, or '' if there is none. Its one group is the code.
// The pattern is read on every line of the output, so each part of it has a limit, and it holds one unknown part at most.
const GAP = '[ \\t]{1,40}', ANY = '.{0,200}?';
function printed(r, sh, raw, item) {
  const s = sh.slice(r.stop), t = raw.slice(r.stop), kept = s.match(/^[;\n]\s*(\w+)=\$\?(?=[\s;]|$)/), v = kept?.[1]; let said = s.match(/^[;\n]\s*echo\s+([^;&|\n()<>]*)/d);
  if (kept) {
    const again = s.slice(kept[0].length).search(new RegExp(`\\b${v}=`));
    said = [...s.matchAll(/(?:[;\n&|({]|\b(?:then|do|else)\s)[ \t]*echo\s+([^;&|\n()<>]*)/gd)].find(m => m.index >= kept[0].length && (again < 0 || m.index < kept[0].length + again) && new RegExp(`\\$\\{?${v}\\b`).test(t.slice(...m.indices[1])));
  }
  // After a pipe, $? is the code of its last part. PIPESTATUS still holds the first one.
  const code = kept ? !r.piped && new RegExp(`^\\$(?:${v}(?!\\w)|\\{${v}\\})`) : r.piped ? /^\$\{?(?:PIPESTATUS\[0\]|pipestatus\[1\])\}?/ : /^\$(?:\?|\{\?\})/;
  if (!said || !code) return '';
  const a = t.slice(...said.indices[1]).replace(/^(?:-[neE]+\s+)+/, ''), plain = x => x.replace(/[^\w\s]/g, '\\$&').replace(/\s+/g, GAP);
  let line = '', known = '', loose = 0, quote = '';
  const put = x => { line += x; if (line.endsWith(GAP + GAP)) line = line.slice(0, -GAP.length); };
  for (let i = 0; i < a.length;) {
    const c = a[i], more = a.slice(i), hit = quote !== "'" && more.match(code);
    if (hit) {
      if (!line) return /^["'\s]*$/.test(more.slice(hit[0].length)) ? '^[ \\t]*(\\d{1,3})[ \\t]*$' : '';
      return loose > 1 || (loose && !/[A-Za-z]{2}/.test(known)) ? '' : `^${line.startsWith(ANY) ? '' : '[ \\t]{0,9}'}${line}(\\d{1,3})(?![\\d.])`;
    }
    if (c === '"' && quote !== "'" || c === "'" && quote !== '"') { quote = quote ? '' : c; i++; continue; }
    if (c === '\\' && quote !== "'" && !/[nt]/.test(a[i + 1])) { put(plain(a[i + 1] || '')); i += 2; continue; }
    if (c === '\\' && /[nt]/.test(a[i + 1])) { if (a[i + 1] === 'n') { line = known = ''; loose = 0; } else put(GAP); i += 2; continue; }
    const name = quote !== "'" && more.match(/^\$(?:(\w+)|\{(\w+)\})/), other = quote !== "'" && more.match(/^(?:\$(?:\w+|\{[^}]*\}|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))|`[^`]*`)/);
    if (name && r.v && (name[1] || name[2]) === r.v) { put(plain(item)); known += item; i += name[0].length; }
    else if (other) {
      if (!kept && /\$\((?!\()|`/.test(other[0])) return '';   // `echo "$(date) exit $?"`: by then, $? is the code of date
      if (line.endsWith(ANY + GAP)) line = line.slice(0, -GAP.length);
      if (!line.endsWith(ANY)) { line += ANY; loose++; }
      i += other[0].length;
    }
    else { const w = more.match(/^(?:\s+|[^\s"'\\$`]+|[\s\S])/)[0]; put(plain(w)); known += w; i += w.length; }
  }
  return '';
}

// `npm run check` may run tests as well. Beside another test run, nobody can tell whose numbers these are.
const counts = x => x.test || /^(?:make )?check\b/.test(x.name), mixes = list => list.some(x => x.test) && list.some(x => !x.test && counts(x));
// What one text shows. need: how many checks wrote it. shared: npm's own lines may be about another check.
// noisy: other programs wrote into it too. other, foreign: it holds text of other files, or a log from elsewhere.
// sure: a failure in there is certainly one of these checks.
function read(t, x, need, shared, { noisy, other, foreign }) {
  const o = t.replace(GOOD_LINE, ''), own = o.replace(NPM_LINE, ''), said = shared ? own : o, passes = count(PASSED, o), ends = endings(o), bad = FAILED.test(said);
  const logged = bad && (!counts(x) || other || ends.length > 0) && !ends.some(e => e.bad) && !FAILED.test(said.split('\n').filter(l => !LOGGED.test(l)).join('\n'));
  const older = foreign && ends.some(e => e.bad) && ends.some(e => !e.bad);   // one of these ends is that log's
  return { bad, good: counts(x) && Math.min(passes, count(NO_FAILS, o)) >= need, crash: CRASHED.test(o) && (!x.test || (passes < need && !(need < 2 && RAN.test(o)))), none: NOTHING_RAN.test(o) && !passes && !RAN.test(t),
    late: ends.length > 0 && CRASHED.test(o.slice(ends.at(-1).to)), sure: !logged && !older && (!noisy || (x.test ? FAILED.test(own) : t.search(LINT_LINE) >= 0)) };
}
const several = list => new Set(list.filter(x => x.test).map(x => x.name)).size > 1;
// Which words of a text are about which check, or null where nobody can tell. alone: no other check can have written them.
// doubt: good numbers in there may still be those of another check.
function parts(list, text) {
  if (list.length < 2) return list.map(() => ({ t: text, alone: true }));
  // npm names each script before it runs it.
  const heads = [...text.matchAll(/^> \S+@\S+ ([\w:.-]+)/gm)].filter(h => list.some(x => x.name === h[1]));
  if (heads.length === list.length && heads.every((h, i) => h[1] === list[i].name)) return heads.map((h, i) => ({ t: text.slice(i && h.index, heads[i + 1]?.index), alone: true }));
  // Else each test run has numbers at its end, if there are as many as runs. Only a linter or a compiler counts problems.
  const tests = list.filter(x => x.test), others = list.length - tests.length, left = others ? text.replace(LINT_LINE, '') : text, ends = endings(left, several(list)), mixed = mixes(list);
  const doubt = mixed || (tests.length > 1 && CRASHED.test(left.replace(GOOD_LINE, '')));   // after a crash, one run may have printed no numbers, and another one twice
  const cuts = ends.length === tests.length ? ends.map((e, i) => ({ t: left.slice(i && ends[i - 1].to, ends[i + 1] && e.to), alone: !others && !(i && ends[i - 1].bad), doubt, mixed })) : tests.length === 1 ? [{ t: left, alone: false, doubt, mixed }] : null;
  const lint = others === 1 ? { t: (text.match(LINT_LINE) || []).join('\n'), alone: true } : null;
  return list.map(x => x.test ? cuts && cuts[tests.indexOf(x)] : lint);
}
// `npm test 2>&1 | sed 's/^/unit: /'`: the label that the command itself puts before every line of this check. '' if
// other lines may begin like that too, or if errors may come without it.
function labelOf(r, raw) {
  const pipe = r.rest.split(/&&|\|\|/)[0], at = pipe.search(/\|\s*sed\s/);
  if (at < 0 || r.names.length > 1 || r.many || r.loop !== undefined || !/^[^|]*(?:2>&1|2>\s*\/dev\/null|\|&)/.test(pipe) || /[)}]/.test(pipe.slice(0, at)) || />(?!&|\s*\/dev\/null)/.test(pipe.slice(at))) return '';
  const label = raw.slice(r.end + at, r.end + at + 200).match(/^\|\s*sed\s+(['"])s([\/|,#])\^\2([^\n\\&$'"`]*)\2\1/)?.[3] || '';
  return /\w/.test(label) && raw.split(label.trim()).length === 2 ? label : '';
}
// Steps that put the changes of a session away for a while, or bring them back.
const PUT = /\bgit\s+(?:-C\s+\S+\s+)?(?:stash\b(?!\s+(?:list|show|drop|clear)\b)|apply\b|am\b|(?:checkout|switch)\s+(?!\s|-[bBcC]\b|--(?:create|orphan)\b)|restore\b|reset\s+--hard\b)/g;
const RETURN = /\bgit\s+(?:-C\s+\S+\s+)?(?:apply|am|checkout|switch|restore|reset\s+--hard|cherry-pick|stash\s+(?:pop|apply))\b/, BACK = /^git\s+(?:-C\s+\S+\s+)?(?:stash\s+(?:pop|apply)|apply|am|(?:checkout|switch)\s+-(?=\s|$))/;
// A hook that runs before a commit can print the failure of a check of its own.
const COMMITS = /\bgit\s+(?:-C\s+\S+\s+)?(?:commit|push|merge|rebase)\b/, HOOK = /^husky - |^\[STARTED\] |^- hook id: /m;
const groups = (list, key) => { const out = new Map(); for (const x of list) { const k = key(x); out.has(k) ? out.get(k).push(x) : out.set(k, [x]); } return out; };

// What each check of a command gave: [{ name, at, i, result }], where i is its place in the command.
//   pass, fail   for certain
//   one          one of the checks marked so has failed, but the log does not tell which
//   maybe        something looks like a failure, but it is not certain. No proof, and no alarm either
//   unclear      nothing to go by
// A check's own exit code decides. Only when it is hidden, its text has to tell. If a check runs twice, the last run counts.
// ok is true or false when the tool gave an exit code, else undefined. failed: the tool itself noticed a hidden failure.
export function resultsOf(cmd, output, ok, dir, failed = false) {
  if (!isCheck(cmd)) return [];
  const { raw, sh, runs, more } = runsOf(cmd, dir), text = String(output || '').replace(UNSEEN, '').replace(HUNK, unhunk), back = LONE.test(sh), asks = ASKS.test(sh);
  // Each time that a check ran, in this order.
  const all = runs.flatMap(r => r.names.map((name, turn) => ({ r, name, at: r.at, turn, i: r.index, key: '', test: /test|e2e|jest|mocha/.test(name) })))
    .sort((a, b) => (a.r.loop ?? a.i) - (b.r.loop ?? b.i) || a.turn - b.turn || a.i - b.i);
  if (more || all.length > MANY) for (const x of all) x.result = 'unclear'; else decide();
  const out = new Map(); let over = false;
  for (const x of all) {
    const k = `${x.name}\n${x.at}`, was = out.get(k)?.result;
    if (!x.result) { if (!was) out.set(k, { ...x, result: 'unclear' }); continue; }   // it did not get its turn
    if (x.result === 'pass') for (const [o, y] of out) if (clears(x, y)) { over ||= y.result === 'one'; out.delete(o); }
    out.set(k, x.result === 'unclear' && /^(?:fail|one|maybe)$/.test(was) ? { ...x, result: 'maybe' } : x);
  }
  const list = [...out.values()], ones = list.filter(x => x.result === 'one');
  for (const x of ones) x.result = over ? 'maybe' : ones.length > 1 ? 'one' : 'fail';
  if (failed && !all.some(x => /^(?:fail|one)$/.test(x.result))) {
    const free = x => !x.mark && !x.skip, n = all.filter(free).length, open = list.filter(free); for (const x of open) x.result = n === 1 ? 'fail' : open.length === n ? 'one' : 'maybe';
  }
  // lines: `node --test a.mjs && node --test b.mjs` is one result, but two tests have passed.
  const lines = (name, at) => [...new Map(all.filter(y => y.name === name && y.at === at && y.r.line).map(y => [y.r.line, y.result]))].filter(([, result]) => result === 'pass').map(([line]) => line);
  // `pytest a.py && pytest b.py` failed, and nobody can tell in which of the two: then no line is named, or it blames the wrong one.
  const vague = ({ name, at, i, result, r }) => result !== 'pass' && all.some(y => y.i !== i && y.name === name && y.at === at && y.r.line !== r.line && (y.result === 'one' || (result === 'maybe' && y.result === 'fail')));
  return list.map(x => { const { name, at, i, result, r } = x, many = result === 'pass' ? lines(name, at) : []; return { name, at, i, result, line: vague(x) ? '' : r.line, in: r.in, ...(many.length > 1 && { lines: many }) }; });

  function decide() {
    const steps = [...sh.matchAll(STEP)], missing = [...text.matchAll(MISSING)], words = missing.map(m => m[1] ? `script ${m[1]}` : `tool ${m[2] ?? m[3] ?? m[4]}`);
    // `./make && npm test`: the first step may be the one that failed. After `set -e`, so may any step before.
    const led = (from, r) => sh.slice(from, r.index + 1).split(STOP).pop().split('&&').slice(0, -1).some(s => !isCheck(s) && !SAFE.test(s.slice(s.lastIndexOf('(') + 1)));
    const quiet = m => m[0].split(LONE).every(s => !s.trim() || isCheck(s) || QUIET.test(s) || shows(s.replace(/\d?>{1,2}(?!&)\s*\S+/g, ''), raw.slice(m.index, m.index + m[0].length)));
    for (const r of runs) {
      const end = sh.slice(r.end).search(STOP), before = sh.slice(0, r.end), flat = before.replace(/\|\|\s+/g, '||'); r.stop = end < 0 ? sh.length : r.end + end; r.rest = sh.slice(r.end, r.stop);
      r.last = sh[r.stop] !== '&' && /^[\s;)}]*$/.test(sh.slice(r.stop));   // then the command's exit code is that of this list
      r.piped = /(?<!\|)\|(?!\|)/.test(r.rest) && !/\bpipefail\b/.test(before.replace(/\([^()]*\)/g, ''));
      // It may not have run, or something else ran instead: `a || b`, `a || (b; c)`, `a || { b; c; }`.
      const block = flat.lastIndexOf('||{');
      r.either = r.rest.includes('||') || flat.slice(Math.max(flat.lastIndexOf(';'), flat.lastIndexOf('\n')) + 1).includes('||') || /\|\|\(/.test(flat.slice(flat.lastIndexOf(')') + 1)) || (block >= 0 && !/[\s;]\}/.test(flat.slice(block)));
      const open = Math.max(before.lastIndexOf('$('), before.lastIndexOf('<('), before.lastIndexOf('>(')); r.caught = open >= 0 && !before.includes(')', open);   // in $(…). `x=$(npm test)` still passes its code on
      r.filed = /(?:^|[^<>&\d])[&1]?>{1,2}(?!&)/.test(r.rest.split(/&&|\|/)[0]);
      r.strict = /\bset\s+-[a-z]*e/.test(before);
      r.label = labelOf(r, raw);
      // A run while the changes were put away says nothing about them, whether it passed or failed.
      const puts = [...before.matchAll(PUT)], away = m => !!m && !BACK.test(m[0] + before.slice(m.index + m[0].length).match(/^[^;&|\n]*/)[0]);
      r.away = away(puts.findLast(m => /stash$/.test(m[0]))) || (away(puts.at(-1)) && RETURN.test(sh.slice(r.end)));
    }
    // Text of other files in the output: a diff, some code, or (foreign) a log that no step here has written.
    const nameOf = w => path.basename(w.replace(/[{}]/g, '')), made = new Set([...raw.matchAll(/(?:>[ \t]*|\btee\s+(?:-a\s+)?)["']?([^\s"'<>|;&()]+)/g)].map(m => nameOf(m[1])));
    let other = false, foreign = false;
    for (const m of steps.slice(0, 1000)) {
      if (GIT_TEXT.test(m[0])) other = true;
      if (!VIEWS.test(m[0]) || />(?!&|\s*\/dev\/null)/.test(m[0])) continue;
      for (const [w] of raw.slice(m.index, m.index + m[0].length).matchAll(/(?<![^\s"'])[^\s"'|<>()-][^\s"'|<>()]*/g)) {
        if (!/[./]/.test(w) || w === '/dev/null' || made.has(nameOf(w)) || (made.size && w.includes('*'))) continue;
        other = true; foreign ||= /\.(?:log|txt|out)$|^(?:\/private)?\/(?:tmp|var\/folders)\//.test(w);
      }
    }
    // What other programs print can look like the failure of a check.
    const noisy = foreign || steps.length > 1000 || !steps.every(quiet) || runs.some(r => r.rest.split(/&&|\|\|/)[0].split('|').slice(1).some(p => p.trim() && !PIPED_TO.test(p))), around = { noisy, other, foreign };
    // `timeout 60 npm test` where there is no `timeout`: the shell says so once for each list of commands.
    const idOf = x => SCRIPT.test(x.name) ? `script ${x.name}` : `tool ${x.name.split(' ')[0]}`, lost = missing.map(m => m[2] ?? m[3]).filter(Boolean);
    const stuck = new Set([...new Set(lost)].filter(w => lost.filter(l => l === w).length >= new Set(runs.filter(r => r.by.includes(w)).map(r => r.stop)).size));
    for (const x of all) { const id = idOf(x), n = words.filter(w => w === id).length; x.gone = (n > 0 && n >= all.filter(y => idOf(y) === id).length) || x.r.by.some(w => stuck.has(w)); x.skip = x.gone || x.r.away; }
    // The exit codes that the command itself printed.
    const lines = new Map(), codes = new Map(), typed = cut(cmd);
    for (const x of all) {
      x.key = `${x.r.stop}:${x.turn}`; if (x.r.caught && !/(?:^|[\s;&|(])\w+=\$\($/.test(sh.slice(0, x.i + 1))) continue;
      const p = printed(x.r, sh, typed, x.r.items[x.turn] || ''); if (p) lines.set(p, (lines.get(p) || new Map()).set(x.key, x.r));
    }
    for (const [p, keys] of lines) {
      const hits = [...text.matchAll(new RegExp(p, 'gm'))], list = hits.map(h => +h[1]), n = keys.size, rs = [...keys.values()]; if (!hits.length) continue;
      const alike = list.every(c => !c === !list[0] && STOPPED.has(c) === STOPPED.has(list[0])), same = new Set(rs.map(r => `${r.names}\n${r.at}`)).size < 2, one = rs.filter(r => r.many).length < 2;
      // The lines of a loop come in turns, if all its checks stand side by side in there.
      const turns = !back && hits.length % n === 0 && !/\b(?:do(?:ne)?|else|elif|fi|esac|continue|break)\b/.test(sh.slice(rs[0].stop, rs.at(-1).stop));
      [...keys].forEach(([key, r], i) => {
        let k;
        // More lines than runs, or runs side by side: then they have to agree.
        if (!r.many) k = (hits.length === n && (n < 2 || (!back && one))) || (hits.length >= n && alike) ? i : undefined;
        else if (same || turns) {   // the same check again and again: the last run counts. Else any failure does
          const mine = [...list.keys()].filter(j => same || j % n === i), again = !back && r.at && !r.names.some(x => x.includes('*'));
          k = (again ? undefined : mine.find(j => list[j] && !STOPPED.has(list[j]))) ?? mine.at(-1);
        }
        if (k !== undefined) codes.set(key, { code: list[k], from: hits[k].index, to: hits[k].index + hits[k][0].length });
      });
    }
    for (const x of all) {
      const p = x.mark = codes.get(x.key), own = p || !x.r.piped; x.ok = p ? (STOPPED.has(p.code) ? undefined : p.code === 0) : x.r.last && !x.r.caught ? ok : undefined;
      x.pass = !!own && x.ok === true && !x.r.either; x.fail = !!own && x.ok === false;
    }
    // Printed codes divide the text. A check that writes into a file is shown after its code, if at all.
    const area = (x, i) => {
      if (back) return x.mark ? [0, 0] : [0, text.length];
      const lo = Math.max(0, ...all.slice(0, i).map(y => y.key !== x.key && y.mark?.to || 0)), hi = Math.min(...all.slice(i + 1).map(y => y.key !== x.key && y.mark ? y.mark.from : text.length), text.length);
      return !x.mark ? [lo, hi] : x.r.filed ? [x.mark.to, hi] : [lo, x.mark.from];
    };
    all.forEach((x, i) => { x.area = area(x, i); });
    // If a check of the last list has failed, the command's exit code says nothing about the lists before it.
    const told = ok === true || (ok === false && all.some(x => x.r.last && !x.mark && x.fail));
    // `sort | uniq -c` puts a count before each line. There, each run shows "fail 0" once at most.
    const tidy = s => /\|\s*sort\s*\|\s*uniq\s+-c\b/.test(sh) ? s.replace(/^[ \t]*\d+ (?=[#ℹ] )/gm, '') : s;
    for (const list of groups(all, x => `${x.mark ? x.key : ''} ${x.area}`).values()) {
      const t = text.slice(...list[0].area), two = list.length > 1, labelled = two && list.every(x => x.r.label && !x.fail), blamed = [...t.matchAll(BLAMED)].map(m => m[1]), hook = HOOK.test(t);
      // Where each check has a label of its own, only the lines with that label are about it.
      const own = (l, test) => ({ t: t.split('\n').filter(s => s.startsWith(l)).map(s => s.slice(l.length)).join('\n'), alone: !test });   // a passing test may print an error too
      const cut = labelled ? list.map(x => own(x.r.label, x.test)) : two && back ? list.map(() => null) : parts(list, t);
      list.forEach((x, i) => {
        x.part = cut[i]; x.own = labelled; x.see = cut[i] && read(cut[i].t, x, 1, two && !labelled, around);
        if (x.part?.doubt) x.see.good = false;
        if (x.part?.mixed || (x.see && hook && COMMITS.test(sh.slice(x.r.end)))) x.see.sure = false;
        const times = blamed.filter(n => n === x.name).length; if (times && times === list.filter(y => y.name === x.name).length) x.see = { ...x.see, bad: true, sure: true };
      });
      const vague = list.filter(x => !x.see), sum = vague.length ? read(t, { test: vague.every(x => x.test) }, vague.length, true, around) : null;
      const hidden = vague.filter(x => !x.pass && !x.fail && !x.gone), kinds = new Set(hidden.map(x => x.name + '\n' + x.at)).size;
      for (const x of list) {
        const { r, see } = x, plain = told && !r.many && !r.wide && r.loop === undefined;   // how often a loop ran cannot be seen in its text
        if (r.away) { x.result = 'unclear'; x.fail = false; }
        else if (x.pass) x.result = r.many || (see || sum).none ? 'unclear' : (see ? (x.mark ? endings(x.part?.t || '').at(-1)?.bad : see.bad && see.sure) : sum.bad && sum.sure && vague.every(y => y.pass)) ? 'maybe' : 'pass';
        else if (x.fail) continue;
        else if (x.gone) x.result = 'unclear';
        else if (see) x.result = see.bad ? (see.sure ? 'fail' : 'maybe') : see.good ? (plain && !see.late ? 'pass' : 'unclear') : see.crash && ok !== undefined ? (x.part?.alone && see.sure ? 'fail' : 'maybe') : ok === false && r.last && !asks ? 'maybe' : 'unclear';
        else if (sum.bad || (sum.crash && ok !== undefined)) x.result = !sum.sure || vague.some(y => y.fail) ? 'maybe' : kinds === hidden.length ? 'one' : kinds === 1 && endings(t).at(-1)?.bad ? 'fail' : 'maybe';
        else x.result = sum.good && !mixes(list) && endings(tidy(t), several(list)).length >= vague.length && vague.every(y => y.test) && !CRASHED.test(t.replace(GOOD_LINE, '')) && plain ? 'pass' : 'unclear';
      }
    }
    // A list that failed: `a && b` stops at the first check that fails, so those before it have passed.
    for (const list of groups(all.filter(x => x.fail), x => x.key).values()) {
      const { r } = list[0], rest = list.at(-1).r.rest, passed = x => x.r.either ? 'unclear' : 'pass';
      // It never ran, or it found nothing to run. That is no failed check.
      const none = list.findIndex(x => x.gone || (list.length < 2 && x.see?.none && !x.see.bad && !x.see.crash)), bad = none >= 0 ? none : list.findIndex(x => x.see?.sure && (x.see.bad || (!x.test && x.see.crash && x.part?.alone)));
      if (bad >= 0) { list.forEach((x, i) => { x.result = i < bad ? passed(x) : i > bad ? '' : none >= 0 ? 'unclear' : 'fail'; }); continue; }
      // `npm test && git push`: a later step may be the one that failed.
      const later = rest.split('&&').slice(1).some(s => s.trim() && !HARMLESS.test(s)) || /(?<!\|)\|(?!\|)\s*(?:e?grep|rg|diff|cmp)\b/.test(rest);
      // Good numbers in a file that was shown after a failed code are from an older run.
      const shown = list.findLastIndex(x => x.see?.good && !(x.r.filed && x.mark)), left = list.slice(shown + 1), last = left.at(-1);
      const early = !!last && (led(shown < 0 ? 0 : list[shown].r.index, last.r) || (shown < 0 && r.strict && (noisy || all[0].key !== list[0].key)));
      if (!left.length && !later) left.push(list.at(-1));   // it printed no failure, and still ended with one
      for (const x of list) x.result = !left.includes(x) ? (left.length === 1 && !later ? passed(x) : 'unclear') : (early && !(x.see?.crash && x.see.sure && x.part?.alone)) || (later && !(x.see?.crash && x.see.sure)) ? 'maybe' : left.length > 1 ? 'one' : 'fail';
    }
    // Two labels are two different runs, so a pass there clears nothing that came before. If it was the same check again,
    // it may have been a second try.
    all.forEach((x, i) => {
      if (x.own && x.result === 'pass') for (const y of all.slice(0, i)) if (y.result !== 'pass' && clears(x, y)) {
        x.result = ''; if (!back && y.name === x.name && y.at === x.at && /^(?:fail|one)$/.test(y.result)) y.result = 'maybe';
      }
    });
  }
}
// One word for a whole command.
export const sumUp = list => list.some(r => r === 'fail' || r === 'one') ? 'fail' : list.length && list.every(r => r === 'pass') ? 'pass' : 'unclear';
export const outcome = (cmd, output, ok) => sumUp(resultsOf(cmd, output, ok).map(x => x.result));

// Colour codes, control characters, and marks that hide or turn around text.
const UNSEEN = /\u001b\[[\d;]*[A-Za-z]|[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g;
const SECRETS = [
  /\b(?:sk|pk|rk)(?:-|_(?:live|test)_)[\w-]{12,}/g, /\b(?:gh[pousr]_|github_pat_|glpat-|xox[abcdeprs]-|xapp-|whsec_)[\w-]{10,}/g,
  /\b(?:hf|gsk|npm|sk)_[A-Za-z0-9]{30,}/g, /\bA(?:KIA|SIA)[A-Z0-9]{16}\b/g, /\bAIza[\w-]{30,}/g,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{5,}/g, /-----BEGIN[\s\S]*?(?:-----END[^-]*-----|$)/g,
];
// Values hidden because of the label before them. After a space only if there is a digit: "token refresh" is plain text.
const LABELLED = [
  /(\bauthorization[\\"']*\s*[:=]\s*[\\"']*)(?:(?:bearer|basic|token|digest)\s+)?[^\s"',;\\]{6,}/gi,
  /(\bbearer\s+)[^\s"',;\\]{8,}/gi,
  /((?:[?&]key|api[ _-]?key(?:_\w+)?|(?:access|secret|private)[_-]?key(?:_\w+)?|token|secret|password|passwd|passphrase|_pass(?==))[\\"']*(?:\s*[:=]\s*|\s+(?:is\s+)?(?=[^\s"',;]{0,80}\d)))(?!(?:string|number|boolean|undefined|required)\b)(?:\\*"[^"\\]*\\*"|'[^'\\]*'|[\\"']*[^\s"',;\\]{6,})/gi,
  /(\b\w{1,20}:\/\/[^\s:\/@]{0,100}:)[^\s@\/]+(?=@)/g,
];
const TYPED = [];
/* Passwords on a command line that carry no label. Hiding a little too much is better than showing one. The pieces:
 TEXT2, TEXT1   what stands between two quotes
 END, OPENS     what follows a quote or ` that closes the text around it, as in ssh host "mysql -psecret" --more; any other one opens
 BARE           a piece of a shell word without quotes: $(…) and `…` are one piece, and ; & | ( ) < > belong to it only inside a word
 QUOTED         a word that begins with a quote. When the text was cut before the closing one, it goes on to the end.
 COLON, REST    the colon with the quoted password right after it, and how a word goes on
 DONE           a value that is hidden already */
{
  const raw = String.raw, TEXT2 = raw`(?:[^"\\]|\\.)*`, TEXT1 = raw`[^']*`, AFTER = raw`["'](?:[\s;&|)\],}>]|$)`;
  const END = raw`(?:[\s;&|)\],}<>]|[.:!?](?:\s|$)|${AFTER}|$)`, OPENS = `(?!${END})`, DONE = raw`\[hidden\]:?["'\x60]?${END}`;
  const CLOSED = raw`(?!\s|[.,:;!?)\]}]+(?:[\s"']|$)|${AFTER}|$)`, SECOND = raw`(?!\s*(?:&&|\|\|?|;|\d?>)\s|[.,:;!?)\]}]+(?:[\s"']|$))`;
  const BARE = raw`(?:\$\([^()]*\)|\$(?!\([^()]*\))|\x60${OPENS}(?:[^\x60]*\x60|(?![^\x60]*\x60))|\\.|(?!(?<=["']),[\s"'])[^\s"'\\:$\x60;&|<>()]|(?<!["'])[;&|<>()]+(?![;&|<>()\s"']|$))`;
  const QUOTED = raw`(?:"(?:${CLOSED}${TEXT2}"|${OPENS}${TEXT2}\\?$)|'(?:${CLOSED}${TEXT1}'|${OPENS}${TEXT1}$))`;
  const COLON = raw`:(?:"(?:${SECOND}${TEXT2}"|${OPENS}${TEXT2}\\?$)|'(?:${SECOND}${TEXT1}'|${OPENS}${TEXT1}$))?`;
  const MORE = raw`(?:"${OPENS}${TEXT2}"|'${OPENS}${TEXT1}')`, REST = raw`(?:${MORE}|${COLON}|${BARE})*`, USER = raw`(?:-\w{0,9}[uU]|--(?:proxy-)?user(?![\w-]))`;
  /* What may stand before the option is read twice. First a quoted text counts as a whole, so that a ; in it does not end the command.
   Then quotes mean nothing, because one apostrophe is enough to pair them wrongly; an & before "name=" belongs to an address. */
  for (const ahead of [raw`(?:["']|(?!["']))(?:"${TEXT2}"|'${TEXT1}'|\\"[^"\\]*\\"|\\(?!"[^"\\]*\\").|[^|;&\n"'\\]){0,400}?[\s,]`, raw`(?:[^|;&\n]|&(?=[\w.%\[\]-]+=)){0,400}?[\s,]`]) TYPED.push(
    // curl -u name:password, also as a list: "-u", "name:password". A name alone is none: curl asks for the password then.
    new RegExp(raw`(\bcurl\b${ahead}(?:(?<q>["'])${USER}\k<q>,?\s*|["']?${USER}[\s=]*))(?![\s=]|${DONE}|[A-Za-z]+:(?:\s|$))(?:${QUOTED}|${BARE}*(?:${COLON}|${MORE}))${REST}`, 'gs'),
    // mysql -ppassword, but not the options of other tools that begin with p, nor the port of a container called mysql
    new RegExp(raw`(\b(?:mysql|mysqldump|mysqladmin|mariadb|mariadb-dump)\b${ahead}["']?-p)(?!${DONE}|[;&|<>()]|[.,:!?\]}]+(?:\s|$)|(?:rint[0f]?|ath|erm|rune|arallel|rotocol|rofile|roject)(?=[\s=]|$)|(?:[\d.]+:)+\d+(?:-\d+)?(?:/\w+)?(?=\s|$))(?:${QUOTED}|${COLON}|${BARE})${REST}`, 'gs'));
  TYPED.push(new RegExp(raw`(\bsshpass\s+-p\s*)(?![\s;&|<>()]|${DONE})(?:${QUOTED}|${COLON}|${BARE})${REST}`, 'gs'));
  // A plain net under the finer rules above: whatever has the form name:password after the option goes, up to the next space or quote
  TYPED.push(/(\bcurl\b[^|;&\n]{0,400}?\s(?:-\w{0,9}[uU]|--(?:proxy-)?user(?![\w-]))[\s=]*)(?![\s=])[^\s"':]+:[^\s"']+/g);
}
// A line that goes on after a backslash is one line
const GOES_ON = /\\\r?\n[^\S\n]*/g;
export function clean(s, max = 220) {
  let t = String(s ?? '').slice(0, 4000).replace(UNSEEN, '').replace(GOES_ON, ' ');
  for (const r of SECRETS) t = t.replace(r, '[hidden]');
  for (const r of LABELLED) t = t.replace(r, '$1[hidden]');
  // One command can hold two passwords, and each round finds the first one that still stands there
  for (const r of TYPED) for (let n = 0, was; n < 5 && was !== t; n++) t = (was = t).replace(r, '$1[hidden]');
  t = t.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}
/* A command as the page gets it, 140 characters. A folder that it goes to first does not count, or a long one would leave no room for
 the rest. Everything goes on one line, so a new line after that folder becomes ";", which means the same. */
const FIRST = /^\s*cd\s(?:"(?:[^"\\\n]|\\.)*"|'[^'\n]*'|`[^`\n]*`|\$\([^()\n]*\)|\\.|[^\n"'`\\;&|()#]|&(?=\d)|\|\|)*?(&&|;|\n)\s*/;
export function cmdText(cmd, before = '') {
  const s = String(cmd ?? '').slice(0, 4000).replace(GOES_ON, ' '), m = s.slice(0, 600).match(FIRST);
  return clean(before + (m?.[1] === '\n' ? m[0].trim() + '; ' + s.slice(m[0].length) : s), 140 + Math.min(160, m?.[0].length || 0));
}
