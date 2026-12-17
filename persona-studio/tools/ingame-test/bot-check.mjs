// Offline-mode mineflayer checks against a server prepared with setup-server.sh / server.sh.
//
//   cd <dir with `npm i mineflayer`> && node /path/to/bot-check.mjs
//
// Env:
//   HOST (127.0.0.1)  PORT (25565)  MC_VERSION (e.g. 1.21.11)  SERVER_DIR (to /op the bots through the console)
//   ITEM_CMD   chat command that gives the head item to bot A, `{bot}` is replaced, e.g.
//              "iaget persona:cauldron_hat" | "ce item get persona:cauldron_hat" | "nexo give {bot} persona_cauldron_hat"
//   ITEM_MATCH substring of the received item's type/name/components used to find it (default: cauldron)
//   HMCC_ID    cosmetic id to apply (default persona_rgb_wings); set HMCC_ID= to skip
//   EMOTE      emote id to run with /iaemote (default: skipped)
//   CHECKS     comma list of: head,hmcc,emote  (default: head,hmcc)
// Prints a JSON report on stdout. Raw packets are what a real client would receive; nothing is rendered.
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// mineflayer is resolved from the current directory, so the repo needs no dependency on it.
const mineflayer = createRequire(process.cwd() + '/')('mineflayer')
const env = process.env
const HOST = env.HOST ?? '127.0.0.1'
const PORT = Number(env.PORT ?? 25565)
const VERSION = env.MC_VERSION
const CHECKS = (env.CHECKS ?? 'head,hmcc').split(',')
const here = path.dirname(fileURLToPath(import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const json = (v) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x))

function consoleCmd(cmd) {
  if (!env.SERVER_DIR) throw new Error('SERVER_DIR is required to op the bots')
  spawnSync(path.join(here, 'server.sh'), ['cmd', cmd], { env: { ...env, SERVER_DIR: env.SERVER_DIR } })
}

function connect(username) {
  const bot = mineflayer.createBot({ host: HOST, port: PORT, username, version: VERSION, auth: 'offline', viewDistance: 'tiny' })
  bot.chatLog = []
  bot.on('message', (m) => bot.chatLog.push(m.toString()))
  // Packs are never downloaded. Several plugins can each push a pack and the server waits for every one of them,
  // while mineflayer only answers the latest, so answer each pack by its own uuid.
  bot._client.on('add_resource_pack', (d) => {
    for (const result of [3, 0]) bot._client.write('resource_pack_receive', { uuid: d.uuid, result })
  })
  bot.on('error', (e) => bot.chatLog.push('ERROR ' + e.message))
  bot.on('kicked', (r) => bot.chatLog.push('KICKED ' + json(r)))
  return new Promise((resolve, reject) => {
    bot.once('spawn', () => resolve(bot))
    bot.once('end', (r) => reject(new Error('ended before spawn: ' + r)))
    setTimeout(() => reject(new Error('spawn timeout ' + username)), 60000)
  })
}

function describe(item) {
  if (!item) return null
  return { name: item.name, displayName: item.displayName, count: item.count, components: item.components ?? null, nbt: item.nbt ?? null }
}

const report = { version: VERSION, checks: {} }
const A = await connect('PersonaA')
const B = await connect('PersonaB')
consoleCmd('op PersonaA')
consoleCmd('op PersonaB')
await sleep(1500)

// Observer: every packet about A that matters for cosmetics.
const seen = { equipment: [], spawns: [], passengers: [], metadata: [] }
const nameOf = (type) => B.registry.entities?.[type]?.name ?? type
B._client.on('entity_equipment', (p) => seen.equipment.push({ entityId: p.entityId, equipment: p.equipment ?? p.equipments ?? p }))
B._client.on('spawn_entity', (p) => { const t = nameOf(p.type); if (!['slime', 'cow', 'pig', 'chicken', 'sheep'].includes(t)) seen.spawns.push({ entityId: p.entityId, type: t }) })
B._client.on('set_passengers', (p) => seen.passengers.push({ vehicle: p.entityId, passengers: p.passengers }))
B._client.on('entity_metadata', (p) => seen.metadata.push({ entityId: p.entityId, n: p.metadata?.length }))
const aId = () => B.players.PersonaA?.entity?.id
report.aEntityId = aId()

if (CHECKS.includes('head')) {
  const r = (report.checks.head = {})
  A.chat('/' + (env.ITEM_CMD ?? 'iaget persona:cauldron_hat').replaceAll('{bot}', 'PersonaA'))
  await sleep(2500)
  const match = env.ITEM_MATCH ?? 'cauldron'
  const item = A.inventory.items().find((i) => json(describe(i)).toLowerCase().includes(match))
  r.received = describe(item)
  r.chat = A.chatLog.slice(-6)
  if (item) {
    try {
      await A.equip(item, 'head')
    } catch (e) {
      r.equipError = e.message
    }
    await sleep(2000)
    r.headSlotServer = describe(A.inventory.slots[5])
    // Server-side truth for the worn item: head slot is Inventory[Slot:103b] up to 1.21.4; later versions keep it elsewhere, so the whole entity is dumped too.
    const mark = A.chatLog.length
    A.chat('/data get entity PersonaA Inventory[{Slot:103b}]')
    await sleep(700)
    A.chat('/data get entity PersonaA')
    await sleep(700)
    r.dataGet = A.chatLog.slice(mark)
    r.observerHeadPackets = seen.equipment.filter((e) => e.entityId === aId())
  }
}

if (CHECKS.includes('hmcc') && (env.HMCC_ID ?? 'persona_rgb_wings')) {
  const id = env.HMCC_ID ?? 'persona_rgb_wings'
  const r = (report.checks.hmcc = { id })
  seen.spawns.length = 0
  seen.passengers.length = 0
  A.chat(`/cosmetic apply ${id} PersonaA`)
  await sleep(4000)
  r.chat = A.chatLog.slice(-4)
  r.spawnedEntities = seen.spawns
  r.passengerPackets = seen.passengers
  r.mountedOnA = seen.passengers.filter((p) => p.vehicle === aId())
  const standIds = new Set(seen.spawns.filter((s) => s.type === 'armor_stand').map((s) => s.entityId))
  r.armorStandEquipment = seen.equipment.filter((e) => standIds.has(e.entityId))
  r.wearerEquipment = seen.equipment.filter((e) => e.entityId === aId())
}

if (CHECKS.includes('emote') && env.EMOTE) {
  const r = (report.checks.emote = { emote: env.EMOTE })
  const before = A.chatLog.length
  A.chat(`/iaemote ${env.EMOTE}`)
  await sleep(3000)
  r.chat = A.chatLog.slice(before)
  r.alive = A.entity?.id !== undefined
}

console.log(json(report, null, 2))
A.end()
B.end()
await sleep(500)
process.exit(0)
