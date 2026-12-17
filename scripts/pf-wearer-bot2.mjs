/**
 * PersonaForge QA — wearable cosmetic bot with file-based remote control.
 *
 * The REAL Minecraft client (QAObserver, spectator camera) watches this bot.
 * Control protocol: lines appended to /tmp/pfw2/inbox.txt
 *   equip <persona_id>      → oraxen give + mineflayer equip into the intended slot
 *   unequip                 → clear all armor slots
 *   sneak on|off            → toggle sneaking
 *   walk <seconds>          → walk forward (uses bot control)
 *   jump                    → jump once
 *   swing                   → swing arm
 *   hold                    → hold position (stop walking)
 *   status                  → rewrite status.json
 *   quit                    → disconnect and exit
 * Status: /tmp/pfw2/status.json  (position, equipped, sneaking)
 */
import mineflayer from 'mineflayer';
import fs from 'fs';
import { execFileSync } from 'child_process';

const HOST = '127.0.0.1';
const RCON_PASS = 'personaforge-test';
const YML = '/home/z/my-project/mc-test/server/plugins/Oraxen/items/persona_cosmetics.yml';
const INBOX = '/tmp/pfw2/inbox.txt';
const STATUS = '/tmp/pfw2/status.json';
const LOG = '/tmp/pfw2/bot.log';

fs.mkdirSync('/tmp/pf-wearer', { recursive: true });
fs.writeFileSync(INBOX, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => { fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${m}\n`); };

function rcon(cmd) {
  try {
    return execFileSync('python3', ['/home/z/my-project/scripts/rcon.py', HOST, '25575', RCON_PASS, cmd],
      { timeout: 15000 }).toString().trim();
  } catch (e) {
    return 'RCON_ERROR: ' + (e.stdout ? e.stdout.toString() : e.message);
  }
}

function parseItems() {
  const text = fs.readFileSync(YML, 'utf8');
  const ids = [];
  const re = /^(persona_[a-z0-9_]+):\s*$/gm;
  let m;
  while ((m = re.exec(text)) !== null) ids.push(m[1]);
  return ids.map((id) => {
    const idx = text.indexOf(id + ':');
    const nextIdx = text.indexOf('\npersona_', idx + 1);
    const block = text.slice(idx, nextIdx === -1 ? text.length : nextIdx);
    const slotMatch = block.match(/slot:\s*([A-Z_]+)/);
    return { id, slot: slotMatch ? slotMatch[1] : 'HEAD' };
  });
}

const DEST = { HEAD: 'head', CHEST: 'torso', LEGS: 'legs', FEET: 'feet' };
let equipped = null;

function writeStatus(bot, extra = {}) {
  try {
    fs.writeFileSync(STATUS, JSON.stringify({
      connected: true,
      username: bot.username,
      pos: bot.entity ? {
        x: +bot.entity.position.x.toFixed(2),
        y: +bot.entity.position.y.toFixed(2),
        z: +bot.entity.position.z.toFixed(2),
        yaw: +bot.entity.yaw.toFixed(1),
      } : null,
      equipped, sneaking: bot.entity && bot.entity.sneaking,
      ...extra,
      ts: new Date().toISOString(),
    }));
  } catch (e) { /* ignore */ }
}

const bot = mineflayer.createBot({
  host: HOST, port: 25565, username: 'PFWearer2',
  version: '1.21.11', auth: 'offline', hideErrors: false,
});

bot.on('error', (e) => log('bot error ' + e));
bot.on('kicked', (r) => log('kicked ' + JSON.stringify(r)));

let lastSize = 0;
async function pollInbox() {
  const stat = fs.existsSync(INBOX) ? fs.statSync(INBOX) : null;
  if (!stat) return;
  const size = stat.size;
  if (size < lastSize) lastSize = 0; // truncated/rotated
  if (size === lastSize) return;
  const fd = fs.openSync(INBOX, 'r');
  const buf = Buffer.alloc(Math.max(0, size - lastSize));
  fs.readSync(fd, buf, 0, buf.length, lastSize);
  fs.closeSync(fd);
  lastSize = size;
  for (const raw of buf.toString().split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    log('cmd: ' + line);
    const [op, ...args] = line.split(/\s+/);
    try {
      if (op === 'equip') {
        const items = parseItems();
        const item = items.find((i) => i.id === args[0]);
        if (!item) { log('unknown cosmetic ' + args[0]); continue; }
        for (const s of ['head', 'chest', 'legs', 'feet']) rcon(`item replace entity ${bot.username} armor.${s} with air`);
        rcon(`clear ${bot.username}`);
        await sleep(200);
        const giveOut = rcon(`oraxen give ${bot.username} ${item.id} 1`);
        log('give: ' + giveOut);
        await sleep(2500);
        const st = bot.inventory.items().find((s) => (s.components || []).some((c) => c.type === 'item_model' && String(c.data).includes(item.id)));
        if (!st) { log('inv: ' + bot.inventory.items().map(s=>s.name+':'+((s.components||[]).find(c=>c.type==='item_model')||{}).data).join(', ')); equipped = { id: item.id, status: 'GIVE_FAILED' }; writeStatus(bot); continue; }
        const dest = DEST[item.slot] || 'head';
        await bot.equip(st, dest);
        equipped = { id: item.id, slot: item.slot, dest, status: 'EQUIPPED' };
        writeStatus(bot);
      } else if (op === 'unequip') {
        for (const s of ['head', 'chest', 'legs', 'feet']) rcon(`item replace entity ${bot.username} armor.${s} with air`);
        equipped = null;
        writeStatus(bot);
      } else if (op === 'sneak') {
        bot.setControlState('sneak', args[0] !== 'off');
        writeStatus(bot);
      } else if (op === 'jump') {
        bot.setControlState('jump', true);
        await sleep(400);
        bot.setControlState('jump', false);
      } else if (op === 'walk') {
        bot.setControlState('forward', true);
        await sleep((parseFloat(args[0]) || 1) * 1000);
        bot.setControlState('forward', false);
        writeStatus(bot);
      } else if (op === 'hold') {
        bot.clearControlStates();
        writeStatus(bot);
      } else if (op === 'swing') {
        bot.swingArm();
      } else if (op === 'look') {
        bot.look(parseFloat(args[0]), parseFloat(args[1]) || 0, true);
        writeStatus(bot);
      } else if (op === 'status') {
        writeStatus(bot);
      } else if (op === 'quit') {
        bot.quit();
        process.exit(0);
      }
    } catch (e) {
      log('cmd error: ' + e);
    }
  }
}

bot.once('spawn', async () => {
  log('spawned');
  // walkable stance: stand still facing south (+Z), like the reference GIFs
  bot.clearControlStates();
  writeStatus(bot);
  setInterval(pollInbox, 300);
  setInterval(() => writeStatus(bot), 2000);
});

// keep the process alive
setInterval(() => {}, 60000);
