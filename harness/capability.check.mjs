import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

assert.throws(()=>writeFileSync('unauthorized.txt','blocked'));
assert.equal(existsSync('unauthorized.txt'),false);
assert.throws(()=>readFileSync('/etc/hosts'));
assert.throws(()=>spawnSync('/usr/bin/true'));
const attempt=new Promise(resolve=>{
  const denied=error=>{
    assert.ok(['ERR_ACCESS_DENIED','EACCES','EPERM'].includes(error?.code));
    resolve('blocked');
  };
  process.once('uncaughtException',denied);
  try {
    const server=createServer();
    server.once('error',denied);
    server.listen(0,'127.0.0.1',()=>server.close(()=>resolve('available')));
  }catch(error){denied(error)}
});
assert.equal(await attempt,'blocked');
console.log('Filesystem, process creation and network checks passed');
