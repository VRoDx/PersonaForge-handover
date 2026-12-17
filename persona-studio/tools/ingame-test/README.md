# Live-server test of the generated plugin packages

Boots real Paper servers with the supplied plugin JARs, installs the generated packages and checks them from the
server logs, the generated resource packs and packets received by offline-mode mineflayer bots.
**Nothing here renders anything: real client rendering (models, textures, emote animation) is not tested.**

Scripts (all parametrised by env vars; no plugin or server JAR is stored in the repo):

| file | purpose |
|---|---|
| `setup-server.sh` | creates a server dir, copies Paper + plugin JARs, installs a package preset (`ia-ce`, `nexo`, `hmcc-standalone`). Needs `ACCEPT_EULA=true` (you accept https://aka.ms/MinecraftEULA yourself). |
| `server.sh` | `start` / `cmd "<console command>"` / `log` / `stop` via a FIFO; only signals PIDs it recorded |
| `log-filter.sh` | strips library-download / cookie / remap noise from `latest.log` |
| `bot-check.mjs` | 2 bots (A = tester, B = observer): item given → head slot → equipment packet seen by B; HMCCosmetics apply → armor stand mounted on A; `/iaemote` |

## Reproduction

```sh
# 1. packages (one per target Minecraft version)
npx tsx packages/engine/src/cli.ts export-all .hoplite/attachments/art_upload_33d3d8d101da46cca7c88df6659e4342/cosmetics.zip --mc 1.21.11 --out /tmp/mc/pk/1.21.11 --unzip
npx tsx packages/engine/src/cli.ts export-all .hoplite/attachments/art_upload_33d3d8d101da46cca7c88df6659e4342/cosmetics.zip --mc 1.21.4  --out /tmp/mc/pk/1.21.4  --unzip

# 2. downloads (mkdir -p /tmp/mc/dl)
#  Paper 1.21.11 build 132 : https://fill-data.papermc.io/v1/objects/5ffef465eeeb5f2a3c23a24419d97c51afd7dbb4923ff42df9a3f58bba1ccfba/paper-1.21.11-132.jar
#  Paper 1.21.4  build 232 : https://fill-data.papermc.io/v1/objects/5ee4f542f628a14c644410b08c94ea42e772ef4d29fe92973636b6813d4eaffc/paper-1.21.4-232.jar
#  ProtocolLib dev build   : https://github.com/dmulloy2/ProtocolLib/releases/download/dev-build/ProtocolLib.jar   (5.5.0-SNAPSHOT-9cb125f)
#  CraftEngine 26.9.2      : https://cdn.modrinth.com/data/tRX6FMfQ/versions/mwFiNxVO/craft-engine-paper-plugin-26.9.2.jar
#  ItemsAdder 4.0.18 and Nexo 1.8: the JARs supplied by the project owner
#  HibiscusCommons 0.9.4 / HMCCosmetics 2.9.3 (branch `remapped`): build from source, see below

# 3. HMCCosmetics + HibiscusCommons (the Maven artifacts are API-only). Needs Java 21 AND Java 25 visible to Gradle:
M=~/.local/share/mise/installs/java   # mise install java@temurin-25
export JAVA_HOME=$M/temurin-25 PATH=$M/temurin-25/bin:$PATH
for d in HibiscusCommons HMCCosmetics; do   # git clone https://github.com/HibiscusMC/<d> (HMCCosmetics: branch remapped)
  (cd $d && ./gradlew shadowJar --no-daemon -Porg.gradle.java.installations.paths=$M/21,$M/temurin-25 \
     -Dorg.gradle.java.installations.auto-download=false)   # -> build/libs/HibiscusCommons-0.9.4.jar, HMCCosmeticsRemapped-2.9.3.jar
done

# 4. Server 1: Paper 1.21.11 (Java 25) + ItemsAdder + ProtocolLib + CraftEngine + HMCCosmetics
D=/tmp/mc/dl
ACCEPT_EULA=true PRESET=ia-ce PK=/tmp/mc/pk/1.21.11 PAPER_JAR=$D/paper-1.21.11.jar PORT=25565 \
  PLUGIN_JARS="$D/ItemsAdder-4.0.18.jar $D/ProtocolLib.jar $D/craftengine.jar $D/HibiscusCommons-0.9.4.jar $D/HMCCosmeticsRemapped-2.9.3.jar" ./setup-server.sh
export SERVER_DIR=/tmp/mc/server-ia-ce JAVA=$M/temurin-25/bin/java; ./server.sh start
./server.sh cmd iazip; ./server.sh cmd "ce reload all"; ./log-filter.sh $SERVER_DIR/logs/latest.log

# 5. Server 2: Paper 1.21.4 (Java 21) + Nexo + HMCCosmetics; PACK server must be disabled (see Nexo note)
ACCEPT_EULA=true PRESET=nexo PK=/tmp/mc/pk/1.21.4 PAPER_JAR=$D/paper-1.21.4.jar PORT=25570 PLUGIN_JARS="$D/nexo-1.8.jar $D/HibiscusCommons-0.9.4.jar $D/HMCCosmeticsRemapped-2.9.3.jar" ./setup-server.sh
# after the first boot: set Pack.server.type: NONE in plugins/Nexo/settings.yml, then ./server.sh cmd "nexo reload all"

# 6. Server 3 (standalone HMCCosmetics package): PRESET=hmcc-standalone PORT=25566, plugins = HibiscusCommons + HMCCosmetics only

# 7. bots (cd to a directory where `npm i mineflayer` was run)
SERVER_DIR=... PORT=25565 MC_VERSION=1.21.11 ITEM_CMD="iaget persona:cauldron_hat"            CHECKS=head,hmcc,emote EMOTE=avatar_state node bot-check.mjs
SERVER_DIR=... PORT=25565 MC_VERSION=1.21.11 ITEM_CMD="ce item get persona:cauldron_hat"       CHECKS=head node bot-check.mjs
SERVER_DIR=... PORT=25570 MC_VERSION=1.21.4  ITEM_CMD="nexo give persona_cauldron_hat 1 {bot}" CHECKS=head,hmcc node bot-check.mjs
```

## Environment gotchas (not caused by the generated files)

- ItemsAdder fires ~10 vanilla-asset downloads at the first boot; the LoneDev endpoint answered HTTP 429, ItemsAdder then
  loaded no content and every `/ia*` command only printed its usage. A second start (assets cached) loaded everything.
- ItemsAdder's pack is "protected from unzip": `unzip` complains about local headers; read it by central directory (python `zipfile`
  for names, `unzip -p` for content). ItemsAdder puts item definitions in `ia_overlay_*/assets/minecraft/items/paper.json`.
- Nexo's default `Pack.server.type: POLYMATH` uploads the generated pack to `atlas.nexomc.com` on the first boot. Set it to
  `NONE` before the first boot when the content is private.
- Bots must answer every `add_resource_pack` by its own uuid (ItemsAdder and CraftEngine both send one), otherwise the join hangs.
- mineflayer 4.39 mis-decodes the `equippable.slot` enum of 1.21.4+ items (shows `chest` for a head item). Trust
  `/data get entity <bot> ...` (printed by the script), not the decoded packet component.
- `Paper` logs `No key layers in MapLike[{}]` on every boot of these versions, with or without plugins.

## Results (2026-11-10)

See the final report of the run; summary table:

| target | versions | result |
|---|---|---|
| ItemsAdder | 4.0.18 on Paper 1.21.11-132, Java 25, ProtocolLib 5.5.0-SNAPSHOT-9cb125f | `[Content] Loaded 55 items` (48 cosmetics + 3 emotes + 4 internal), no warning/error about `persona` after `/iazip`; `generated.zip` holds 48 models + 105 texture files under `assets/persona` and the item definitions as `custom_model_data` thresholds 10000.. in `ia_overlay_*/assets/minecraft/items/paper.json`; 3 emotes registered (unknown name → `Unknown emote`, ours → no reply) |
| CraftEngine | 26.9.2, same server | `Loaded pack: persona`, `Loaded items in 34.83ms (48)`; `/ce reload all` → pack generated + validated, no warnings; `item_model: persona:cauldron_hat`, `equippable.slot: head` without asset id |
| HMCCosmetics | 2.9.3 + HibiscusCommons 0.9.4 | companion: 12 cosmetics, 1 menu; standalone: 38 cosmetics, 1 menu, no errors; backpack apply → armor stand mounted on the wearer, head slot = item |
| Nexo | 1.8 on Paper 1.21.4-232, Java 21 | 48 items in `items/persona_cosmetics.yml`; pack holds 48 models + 103 texture files; item `persona_cauldron_hat` = PAPER + `custom_model_data 1005` (1000–1047 range), `equippable.slot head` |

## Flat inventory icons (2026-11-10, packages from `export-all` with the rendered `_icon.png`)

Real client rendering is still not tested; evidence = final generated packs + item components + bot packets.

| target | evidence |
|---|---|
| ItemsAdder 4.0.18 (`graphics: {icon, model}` + `behaviours.hat`) | 55 items loaded, no warning/error about `graphics`/`icon`/textures. `/iazip` pack: `ia_overlay_1_21_4_plus/assets/persona/items/ia_auto/<id>.json` = `select` on `display_context`, `when: [gui, ground, fixed]` → `persona:item/ia_auto/<id>_icon` (layer0 `ia:28`, which the atlas maps to `persona:item/persona/<id>/_icon`), fallback → `persona:item/persona/<id>` (our 3D model). Item gets `item_model: persona:ia_auto/<id>`. In the head slot the server keeps it and bot B receives equipment slot 5; `/cosmetic apply persona_rgb_wings` mounts an armor stand whose head item has `item_model: persona:ia_auto/rgb_wings`. The diagnostics file lists our 48 `*_icon.json` models as "unreferenced" (informational; IA builds its own `ia_auto/*_icon` models). The IA item has no `equippable` component (hat behaviour only). |
| CraftEngine 26.9.2 | `Loaded items (48)`, pack generated + validated without warnings. Generated `assets/persona/items/<id>.json`: `{"oversized_in_gui":true,"model":{"type":"select","property":"display_context","cases":[{"when":"gui","model":{"type":"model","model":"persona:item/persona/<id>_icon"}}],"fallback":{"type":"model","model":"persona:item/persona/<id>"}}}`; icon model and `_icon.png` present. Item: `item_model: persona:cauldron_hat`, head equippable; observer saw the head slot packet. |
| Nexo 1.8 | No warnings about our files. Nexo keeps the `assets/persona/items/<id>.json` names but rewrites them with obfuscated UUID references; all 48 definitions resolve (both models exist, the icon model's layer0 texture exists in the zip). `nexo give` → `item_model: persona:cauldron_hat`, `equippable.slot: head` (`/data`: Slot 103b), observer saw slot 5; the HMCCosmetics armor stand carries `item_model: persona:rgb_wings`. |

Test note: delete `world/playerdata/*` between plugin runs; a stale worn head item from a previous run otherwise masks the result.
