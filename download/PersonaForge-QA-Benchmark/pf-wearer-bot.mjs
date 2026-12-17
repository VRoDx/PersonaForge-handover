/**
 * PersonaForge QA — wearable cosmetic bot with file-based remote control.
 *
 * The REAL Minecraft client (QAObserver, spectator camera) watches this bot.
 * Control protocol: lines appended to /tmp/pf-wearer/inbox.txt
 *   equip <persona_id>      → oraxen give + mineflayer equip into the intended slot
 *   unequip                 → clear all armor slots
 *   sneak on|off            → toggle sneaking
 *   walk <seconds>          → walk forward (uses bot control)
 *   jump                    → jump once
 *   swing                   → swing arm
 *   hold                    → hold position (stop walking)
 *   status                  → rewrite status.json
 *   quit                    → disconnect and exit
 * Status: /tmp/pf-wearer/status.json  (position, equipped, sneaking)
 */
import mineflayer from 'mineflayer';
import fs from 'fs';
import { execFileSync } from 'child_process';

const HOST = '127.0.0.1';
const RCON_PASS = 'personaforge-test';
// IA mode: the test server runs ItemsAdder instead of Oraxen (swap via the IA_MODE env).
const IA_MODE = process.env.IA_MODE === '1';
const YML = IA_MODE
  ? '/home/z/my-project/mc-test/server-ia/plugins/ItemsAdder/contents/persona/configs/persona_cosmetics.yml'
  : '/home/z/my-project/mc-test/server/plugins/Oraxen/items/persona_cosmetics.yml';
const INBOX = '/tmp/pf-wearer/inbox.txt';
const STATUS = '/tmp/pf-wearer/status.json';
const LOG = '/tmp/pf-wearer/bot.log';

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
  if (IA_MODE) {
    // ItemsAdder: items live under `items:` with ids like arrow_head_hat; hats go on HEAD.
    // Equipment items get their slot detected from the equippable component after /iaget.
    const ids = [];
    const re = /^  ([a-z0-9_]+):\s*$/gm;
    let m;
    const inItems = text.indexOf('items:');
    const body = text.slice(inItems >= 0 ? inItems : 0);
    while ((m = re.exec(body)) !== null) {
      if (m[1] === 'items' || m[1] === 'info') continue;
      ids.push(m[1]);
    }
    return ids.map((id) => ({ id, slot: 'HEAD', ia: true }));
  }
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

/** Detect the armor slot from an item's minecraft:equippable component. */
function slotOfItem(stack) {
  const eq = (stack.components || []).find((c) => c.type === 'equippable' || String(c.type).includes('equippable'));
  if (eq && eq.data && eq.data.slot) {
    const s = String(eq.data.slot).replace('minecraft:', '').toLowerCase();
    if (s === 'head' || s === 'chest' || s === 'legs' || s === 'feet') return s === 'chest' ? 'torso' : s;
  }
  return null;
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
  host: HOST, port: 25565, username: 'PersonaWearer',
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
      if (op === 'equipset') {
        // equip several persona items at once (split cosmetics): clear once, then give+equip each
        // into its own slot — a plain per-item 'equip' would clear the previous item every time.
        const items = parseItems();
        const wanted = args.map((a) => items.find((i) => i.id === a)).filter(Boolean);
        for (const s2 of ['head', 'chest', 'legs', 'feet']) rcon(`item replace entity PersonaWearer armor.${s2} with air`);
        rcon('clear PersonaWearer');
        await sleep(300);
        const results = [];
        for (const item of wanted) {
          const giveOut = IA_MODE ? (bot.chat(`/iaget persona:${item.id}`), 'ia chat: /iaget persona:' + item.id) : rcon(`oraxen give PersonaWearer ${item.id} 1`);
          log('give: ' + giveOut);
          await sleep(900);
          const st = bot.inventory.items().find((s2) => (s2.components || []).some((c) => c.type === 'item_model' && String(c.data).includes(item.id)));
          if (!st) { results.push({ id: item.id, status: 'GIVE_FAILED' }); continue; }
          const dest = IA_MODE ? (slotOfItem(st) ?? DEST[item.slot] ?? 'head') : (DEST[item.slot] || 'head');
          await bot.equip(st, dest);
          results.push({ id: item.id, slot: item.slot, dest, status: 'EQUIPPED' });
        }
        equipped = { set: results };
        writeStatus(bot);
      } else if (op === 'equip') {
        const items = parseItems();
        const item = items.find((i) => i.id === args[0]);
        if (!item) { log('unknown cosmetic ' + args[0]); continue; }
        for (const s of ['head', 'chest', 'legs', 'feet']) rcon(`item replace entity PersonaWearer armor.${s} with air`);
        rcon('clear PersonaWearer');
        await sleep(200);
        const giveOut = rcon(`oraxen give PersonaWearer ${item.id} 1`);
        log('give: ' + giveOut);
        await sleep(700);
        const st = bot.inventory.items().find((s) => (s.components || []).some((c) => c.type === 'item_model' && String(c.data).includes(item.id)));
        if (!st) { equipped = { id: item.id, status: 'GIVE_FAILED' }; writeStatus(bot); continue; }
        const dest = DEST[item.slot] || 'head';
        await bot.equip(st, dest);
        equipped = { id: item.id, slot: item.slot, dest, status: 'EQUIPPED' };
        writeStatus(bot);
      } else if (op === 'unequip') {
        for (const s of ['head', 'chest', 'legs', 'feet']) rcon(`item replace entity PersonaWearer armor.${s} with air`);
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
