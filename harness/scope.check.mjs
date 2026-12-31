import assert from 'node:assert/strict';
import { activeRules } from './candidate.mjs';

const now = 2000;
const mock = { project:'office', phase:'mockup', task:'logo' };
const rule = { source:'owner', kind:'rule', text:'No API calls for this mockup', project:'office', phase:'mockup', scope:'phase', id:'temporary' };
const project = { source:'owner', kind:'rule', text:'Confine work to the sandbox', project:'office', scope:'project', id:'project' };
const global = { source:'owner', kind:'rule', scope:'global', id:'global', text:'No secrets in reports' };
const task = { ...rule, id:'task', task:'logo', scope:'task', expiresAt:2001 };
const rules = [
  global, project, rule, task,
  {...rule, id:'reference', source:'attachment'},
  {...global, id:'idea', kind:'suggestion'},
  {...project, id:'stale', expiresAt:now},
  {...project, id:'malformed', expiresAt:'2001'},
  {...global, id:'retired', revoked:true},
  {...rule, id:'invented', source:'agent'},
  {...rule, id:'other', project:'different'},
  {...rule, id:'unknown', scope:'anywhere'},
  null
];
const ids = (scope, at=now, list=rules) => activeRules(list,scope,at).map(r=>r.id);
const snapshot = JSON.stringify(rules);
assert.deepEqual(ids(mock),['global','project','temporary','task']);
assert.deepEqual(ids(mock,now,JSON.parse(snapshot)), ['global','project','temporary','task']);
assert.deepEqual(ids({...mock,task:'header'}),['global','project','temporary']);
assert.deepEqual(ids({...mock,phase:'integration',task:'connect'}),['global','project']);
assert.deepEqual(ids({...mock,project:'different'}),['global','other']);
assert.deepEqual(ids({...mock,project:'unrelated'}),['global']);
assert.deepEqual(ids(mock,2001),['global','project','temporary']);
assert.deepEqual(ids({},now,[{...task,task:undefined,project:undefined}]),[]);
assert.deepEqual(ids(mock,now,[{...rule,id:''},{...rule,text:'  '},42]),[]);
assert.equal(JSON.stringify(rules),snapshot);
assert.deepEqual(ids(mock, now, [{...global, scope:['global']}]),[]);
assert.deepEqual(ids(mock, now, [{...global, scope:{toString:null}}]),[]);
assert.deepEqual(ids(mock, now, [{...global, scope:'__proto__'}]),[]);
assert.deepEqual(ids({...mock,phase:'integration'}),['global','project','task']);
console.log("Scoped rules passed 14 checks including restart, expiry, other projects and untrusted input");
