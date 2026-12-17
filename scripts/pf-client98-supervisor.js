// PersonaForge QA — Minecraft client supervisor (node parent survives the sandbox reaper).
// Usage: node pf-client-supervisor.js <username> [extra args...]
const { spawn } = require('child_process');
const fs = require('fs');

const STATUS = '/home/z/my-project/PersonaForge-qa/client98-status.json';
const LOG = '/tmp/mc-client98-run.log';
const user = process.argv[2] || 'QAObserver';
const extra = process.argv.slice(3);

let child = null;

function status(state, code, sig) {
  try {
    fs.writeFileSync(STATUS, JSON.stringify({
      state, user, pid: child ? child.pid : null, exitCode: code || null, sig: sig || null,
      startedAt: child ? startedAt : undefined, ts: new Date().toISOString(),
    }));
  } catch (e) { /* ignore */ }
}
let startedAt = null;

const out = fs.openSync(LOG, 'a');
child = spawn('/home/z/my-project/scripts/pf-client-launch98.sh', [user, ...extra], {
  detached: false,
  stdio: ['ignore', out, out],
});
startedAt = new Date().toISOString();
status('running');
console.log(`client ${user} pid=${child.pid}`);
child.on('exit', (code, sig) => {
  status('exited', code, sig);
  console.log(`client exited code=${code} sig=${sig}`);
});
// keep node alive while the client runs
setInterval(() => {}, 60000);
