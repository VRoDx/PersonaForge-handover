// PersonaForge QA — Xvfb supervisor: the sandbox reaps X-server processes after a
// short time (same class of problem the Paper supervisor works around). A node
// parent survives the reaper, so we respawn Xvfb whenever it dies.
const { spawn } = require('child_process');
const fs = require('fs');

const STATUS = '/home/z/my-project/PersonaForge-qa/xvfb98-status.json';
let child = null;
let boots = 0;
let lastBoot = null;
let lastExit = null;

function status(alive) {
  try {
    fs.writeFileSync(STATUS, JSON.stringify({
      alive, boots, lastBoot, lastExit, pid: child ? child.pid : null,
      ts: new Date().toISOString(),
    }));
  } catch (e) { /* ignore */ }
}

function boot() {
  boots += 1;
  lastBoot = new Date().toISOString();
  child = spawn('Xvfb', [':98', '-screen', '0', '1280x720x24', '-nolisten', 'tcp'], {
    detached: false,
    stdio: ['ignore', fs.openSync('/tmp/xvfb98-sup.log', 'a'), fs.openSync('/tmp/xvfb-sup.log', 'a')],
  });
  status(true);
  console.log(`[${lastBoot}] Xvfb boot #${boots} pid=${child.pid}`);
  child.on('exit', (code, sig) => {
    lastExit = new Date().toISOString();
    status(false);
    console.log(`Xvfb exited code=${code} sig=${sig}; respawning in 1s`);
    setTimeout(boot, 1000);
  });
}

process.on('SIGTERM', () => { if (child) child.kill(); process.exit(0); });
boot();
setInterval(() => status(child ? !child.killed : false), 5000);
