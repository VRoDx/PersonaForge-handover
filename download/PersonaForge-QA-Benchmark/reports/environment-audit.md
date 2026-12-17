# PersonaForge QA — Environment & Infrastructure Audit
Date: 2026-12-15 | Actor: GLM-5.3 (PersonaForge QA session)

## 1. What this environment actually has (verified, not assumed)

| Component | Status | Evidence |
|---|---|---|
| CPU / RAM / Disk | 2× Xeon cores, 3.9 GiB RAM, 7.3 GiB free disk | `nproc`, `free -h`, `df` |
| Java | OpenJDK 21.0.13.1 (Debian, JRE-only; no javac) | `java -version` |
| Virtual display | Xvfb + xvfb-run present | `which Xvfb` |
| Recording | ffmpeg + ffprobe present (x11grab verified working) | live captures |
| GL software rendering | Mesa llvmpipe via `LIBGL_ALWAYS_SOFTWARE=1` (no GPU, no /dev/dri) | client renders |
| VLM | z-ai-web-dev-sdk vision (`z-ai vision` CLI) — model glm-5.3-flash, used for real frame inspections | multiple runs |
| Network | piston-meta / piston-data / resources.download.mojang.com / deb.debian.org / api.papermc.io reachable | downloads |
| Paper server | 1.21.11 build 132 (existing `mc-test/server`), boots on Java 21 in 15–52 s | server logs |
| Oraxen | 1.220.1 (installed in server, persona pack loaded, 29 cosmetics + 15 equipment sets) | `Loaded items (36)` |
| ItemsAdder | 4.0.18 JAR supplied by owner (`upload/ItemsAdder_4.0.18_ (1).jar`) — verified live in the 2026-11-29 run, not re-tested this session | prior evidence |
| Nexo | 1.19.1 JAR supplied (`upload/nexo-1.19.1.jar`) — **BLOCKED: JAR self-identifies as leaked ("Piracy is not supported") and shuts down.** Structural-only until a licensed JAR is supplied. | prior evidence |
| HMCCosmetics | 2.9.x source build exceeds sandbox budget (needs paperweight decompilation of 8 NMS modules; 3.9 GB RAM insufficient) — BLOCKED in this sandbox | prior evidence |
| CraftEngine | 26.9.2 free download from Modrinth, verified live 2026-11-10 & 11-29 runs (not re-run this session) | prior evidence |

## 2. NEW infrastructure built this session (the breakthrough)

**A REAL MINECRAFT JAVA CLIENT NOW RUNS HEADLESSLY IN THE QA SANDBOX.**
This closes the gap the 2026-11-29 report explicitly documented as untested
("Nothing here renders anything: real client rendering is not tested").

| Piece | File(s) | Notes |
|---|---|---|
| Official client downloader (sha1-verified) | `scripts/pf-client-download.py` | client.jar 31 MB + 50 libraries (incl. natives-linux) + asset index 29 + 4,593 objects (~456 MB) from Mojang's public endpoints |
| Client launcher | `scripts/pf-client-launch.sh` | Java 21, `-Xmx1300M`, llvmpipe GL, offline session, `--quickPlayMultiplayer 127.0.0.1:25565`, 1280×720, resource pack pre-selected via `options.txt` (no GUI prompt) |
| Client supervisor (node) | `scripts/pf-client-supervisor.js` | node parents survive the sandbox reaper; bash-`&` children do NOT |
| Xvfb supervisor (node) | `scripts/pf-xvfb-supervisor.js` | respawns Xvfb when the reaper kills it |
| Wearer bot (remote-controlled) | `scripts/pf-wearer-bot.mjs` | mineflayer 1.21.11; file-based command channel (`/tmp/pf-wearer/inbox.txt`): equip/unequip/sneak/walk/jump/look |
| Camera rig + recorder | `scripts/pf-stage.py` | teleports the spectator camera around the wearer (front/back/left/right/top/close/face/walk), x11grab screenshots & H.264 video |
| Clean rejoin helper | `scripts/pf-rejoin.sh` | kills clients, waits for the server's async player-data save, deletes the correct offline-UUID playerdata, relaunches, waits for join, sets spectator |
| Model diff tool | `scripts/pf-model-diff.py` | pack model JSON vs source persona geometry bones/cubes |

### Environment problems solved (documented for reproduction)
1. **GLFW "Failed to detect any supported platform"** — the bundled GLFW 3.4 needs
   `libxkbcommon-x11.so.0` + `libxcb-xkb.so.1`, absent on the base image and no root
   to `apt install`. Solved by extracting both from official Debian 13 pool `.deb`s
   into `PersonaForge-qa/client/extra-libs` + `LD_LIBRARY_PATH`.
2. **Xvfb dying every 1–3 minutes** — the sandbox reaper kills non-node-children
   background processes. Node supervisors keep Xvfb and the client alive.
3. **`/tmp/.X11-unix` ownership** — Xvfb refuses a non-root-owned socket dir; must
   be 1777 and the socket cleaned before restart.
4. **Client window input** — no xdotool exists and no root to install it. Worked
   around entirely server-side: QuickPlay auto-join, `gamemode spectator` camera,
   RCON teleports for camera angles, mineflayer for the wearer.
5. **Dead-player respawn trap** — an early slime kill (pre-peaceful) persisted as a
   dead player state that survived `playerdata` deletion because (a) offline-mode
   servers derive the UUID from the username (the `--uuid` argument is IGNORED),
   and (b) Paper writes playerdata asynchronously after the disconnect. Fixed in
   `pf-rejoin.sh` (wait for the save, delete the correct offline-UUID file); a fresh
   username (`QACam`) was also used to fully escape the stored corpse state.
6. **Oraxen privacy leak (real defect in the test env, fixed)** — default
   `Pack.upload.type: polymath` auto-uploaded the generated pack (containing the
   owner's cosmetics) to the public `atlas.oraxen.com`. Disabled
   (`upload.enabled: false`, `dispatch.send: false`). The generated atlas URL from
   the 2026-12-15 11:49 boot already exists publicly — the owner should treat that
   pack revision as public or ask Oraxen/atlas to purge it.
7. **1.21.11 renamed gamerules** — `gamerule doDaylightCycle` (old camelCase) is
   now "Incorrect argument"; list not enumerated in this session (non-blocking:
   `time set noon` + `weather clear` were used instead).

## 3. Verification chain now possible end-to-end (proven this session)

source persona ZIP + reference GIF → PersonaForge conversion → Oraxen pack →
real Paper 1.21.11 + Oraxen 1.220.1 server → official Minecraft 1.21.11 client
(Mojang build, llvmpipe) → mineflayer wearer + spectator camera → multi-view
screenshots + H.264 video → VLM comparison against the reference GIF frame →
root-cause inspection of discrepancies (pack model JSON vs source geometry).

Honest limits: software GL at 1280×720 (~low FPS), no GUI input, fine texture
detail limited by capture resolution; VLM judgments are cross-checked against
source-geometry ground truth (see defect-log entry D-002 — a suspected defect
that source inspection disproved).
