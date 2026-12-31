import { plan } from './candidate.mjs';
import assert from 'node:assert/strict';
const now = 1800000000000;
const minutes = 60000;
const five_hour = { status:'allowed', utilization:0.1, resetsAt: now + 187.5*minutes };
const seven_day = { ...five_hour, resetsAt:now+3600*minutes };
const windows = { five_hour, seven_day };
const defaults = { now, windows, history:[], promptBytes:300, spent:4000, cap:10000, reserved:0, observedAt:now };
const run = extra => plan({...defaults,...extra});
const boundary = run({});
assert.equal(boundary.tokens,2500);
assert.equal(boundary.allowed,true, 'Exactly 65% committed at 112.5 minutes fits');
assert.equal(run({reserved:1}).allowed,false);
assert.equal(run({observedAt:now-16*minutes}).allowed,false);
assert.equal(run({windows:null}).allowed,false);
for(const w of [{utilization:.8},{utilization:'1'}, {status:'rejected'}, {status:'other'}, {resetsAt:now}, {resetsAt:now+16*minutes}]) {
  assert.equal(run({windows:{five_hour:{...five_hour,...w},seven_day}}).allowed,false);
}
assert.equal(run({windows:{five_hour,seven_day:{...seven_day,utilization:.90}}}).allowed,false);
assert.equal(run({history:[{outputTokens:670,durationMs:84000}]}).tokens,1970);
assert.equal(run({spent:8200}).allowed,false);
console.log('Pacing passed 14 checks covering quota windows, staleness, reservation and exact threshold');
