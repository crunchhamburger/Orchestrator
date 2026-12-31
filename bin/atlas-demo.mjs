// Standalone Atlas preview. No operator service, model client, or session reader.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';

// Keep this allowlist independent of the live service's CLI discovery and local configuration.
const atlasFiles = ['atlas.html', 'atlas.css', 'atlas.js', 'atlasmodel.js', 'atlaslive.js',
  'atlasdraw.js', 'atlaswait.js', 'atlasshares.js', 'circuitdata.js', 'workflow.js', 'decision.js'];
const atlasFonts = ['funnel-sans.woff2', 'funnel-display.woff2', 'dm-mono.woff2'];

function sample(id, project, title, goal, count, start, result) {
  const at = seconds => start + seconds * 1000;
  const sha = id.slice(0, 8).repeat(8);
  const names = ['1-source.js', '1-review.json', '1-sandbox.json', '1-device.json'];
  const job = {
    id, project, title, goal, kind: 'module', author: 'claude', phase: 'Implementation',
    created: at(0), approvedAt: at(10), assignedAt: at(12), updated: at(416),
    attempt: 1, status: 'verified', deviceTest: true, sourceName: names[0],
    sha, reviewSha: sha, gates: { source: true, review: 'accepted', sandbox: 'passed' },
    files: names.map((name, i) => ({ name, intact: true, sha: i ? String(i).repeat(64) : sha })),
    review: { verdict: 'accept', reason: result },
    cases: Array(count).fill({}), checks: { sha, pass: true, match: Array(count).fill(true) },
    field: { sha, file: names[3], at: at(416), observation: result, build: 'Demo' },
    events: [
      { job: id, at: at(47), actor: 'GPT review', note: 'Review passed.' },
      { job: id, at: at(56), actor: 'Sandbox', note: 'All examples passed.' }
    ],
    calls: [
      { job: id, at: at(12), provider: 'claude', totalTokens: 2660 + count * 10 },
      { job: id, at: at(35), provider: 'gpt', totalTokens: 1860 + count * 5 }
    ],
    planChecks: [{ checkFor: id, at: at(8), totalTokens: 540 }]
  };
  return job;
}

const jobs = [
  sample('cafe0123abcd', 'Day planner', 'Find the nearest open half hour',
    'Avoid existing meetings. If two slots tie, choose the earlier one.',
    18, Date.UTC(2026, 4, 18, 16), 'The 10 am slot was busy. The planner chose 9 am over 11 am and kept the meeting intact.'),
  sample('beef9876abcd', 'Agent Office', 'Show how each run used its tokens',
    'Break down token usage across coding, independent review and planning. Account for rounding when displaying percentages.',
    24, Date.UTC(2026, 4, 18, 15), 'The shares added up to 100% and missing token counts stayed unknown.')
];
const info = {
  at: jobs[0].updated, jobs, devices: { providers: { claude: 'local', review: 'local' } },
  goals: jobs.map(j => ({ id: j.id, project: j.project, title: j.title, status: 'verified',
    taskIds: [j.id], requiresDevice: true }))
};

const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const assets = new Map();
const load = (dir, name) => readFileSync(new URL('../' + dir + '/' + name, import.meta.url));
for (const name of atlasFiles) {
  assets.set('/space/' + name, load('agent-office/connected', name));
}
for (const name of [...atlasFonts, 'mark.svg']) assets.set('/' + name, load('web', name));
const html = assets.get('/space/atlas.html').toString()
  .replace('<h1>Agent Office</h1>', '<h1>Atlas demo</h1>')
  .replace('Checking the paired workspace…', 'Loading sample projects…');
assets.delete('/space/atlas.html');
// Keep live-only navigation out of the demo. The server also rejects those operations.
assets.set('/space/atlas.css', assets.get('/space/atlas.css') + `
  #ao-workspace :is(.ao-menu nav,.ao-links,.ao-actions button){display:none!important}
  #ao-workspace .ao-actions:before{content:"Sample data · No agents connected";color:var(--ao-mid)}
`);

export function atlasDemo() {
  return createServer(async (req, res) => {
    const send = (status, type, value) => {
      res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'" });
      res.end(value);
    };
    const path = req.url.split('?')[0];
    if (req.method === 'GET') {
      if (path === '/' || path === '/office') return send(200, 'text/html; charset=utf-8', html);
      if (assets.has(path)) return send(200, types[extname(path)], assets.get(path));
    } else if (req.method === 'POST' && path === '/api') {
      try {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1024) return send(413, 'text/plain', 'Request too large');
        }
        const { op, id } = JSON.parse(body);
        const value = op === 'status' ? info : op === 'task' && jobs.find(j => j.id === id);
        if (value) return send(200, 'application/json', JSON.stringify({ value }));
      } catch {
        return send(400, 'text/plain', 'Invalid request');
      }
    }
    send(404, 'text/plain', 'Unavailable in the demo');
  });
}

if (import.meta.main) {
  atlasDemo().listen(4378, '127.0.0.1', () => console.log('Atlas demo · http://127.0.0.1:4378'));
}
