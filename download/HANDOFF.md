# PersonaForge / Persona Studio — MASTER HANDOFF PACKAGE

**Date:** 2026-12-17 | **Prepared by:** outgoing AI agent session (Z.ai / GLM sandbox) | **Recipient:** successor AI agent + owner

---

## 0. الملخص التنفيذي (بالعربية)

المشروع اسمه **Persona Studio / PersonaForge**: أداة تحوّل كوزماتيك ماينكرافت بيدروك (Character Creator / persona ZIPs) إلى كوزماتيك تشتغل على ماينكرافت جافا مع 5 بلوجنات (ItemsAdder، Oraxen، HMCCosmetics، Nexo، CraftEngine). الأداة عبارة عن موقع ويب + محرك تحويل حقيقي (مش مجرد إعادة تسمية ملفات): بيقرأ الجيومتري والتكستشر والأنيميشن، ويحطها على اللاعب بإحداثيات كلاينت الجافا الرسمي، ويطلع حزمة تثبيت جاهزة لكل بلوجن.

**الحالة الحالية:** كل الـ 29 كوزماتيك المرجعية اتحولت واتثبتت على سيرفر حقيقي (Paper 1.21.11 + Oraxen 1.220.1) واتختبنت على **كلاينت ماينكرافت جافا حقيقي** (مش محاكاة). النتيجة الصادقة: **9 PASS / 20 PARTIAL / 0 FAIL**، مع 6 عيوب محرك جوهرية اتصححت من الجذر (D-001..D-009) — التفاصيل في §6.

**المهمة القادمة (اللي الـ AI الجديد لازم يكملها):** المستخدم راجع النتائج بنفسه مقابل فيديوهات اللعب و**ما هو راضيش عن الجودة البصرية**، وبعت مواصفات نسخة تالتة اسمها:
**"CRITICAL VISUAL FIDELITY REPAIR, GEOMETRY RECONSTRUCTION & ANIMATION COMPLETION"**
فيها 12 أولوية (P1–P12). للأسف **النص الكامل للمواصفات اتضاعف فقده أثناء نقل الجلسة** — المعلوم بدقة عندي:
- **P1:** الجنحان (الجناح) مش باينة من الأمام — الإصلاح لازم يكون رياضي صحيح من مستوى الجيومتري/النورمال/السُمك/المحور/التحويلات. **ممنوع** الحلول التافهة (إزاحة للأمام عشوائي، تفليط، billboard مزيف).
- **P2:** بلوكات سوداء احتياطية بتملا الفتحات — لازم تصنيف جيومتري دلالي من 7 فئات، مع الاحتفاظ بقاعدة D-006 لكن منع إساءة استخدامها.
- **P3–P12:** **مفقودة** — لازم تطلب من المستخدم يعيد لصق المواصفات كاملة قبل ما تبدأ. متتخترعش.

**قاعدة الانحدار (Regression):** Arrow Head Hat لازم تفضل PASS — كل أدوات إعادة التحقق موجودة في الحزمة.

**ملحوظات مهمة عن البيئة:** الساندبوكس بيعاد تدويره بين الرسايل، وده بيمسح `node_modules` ومجلد داتا الموقع (`apps/server/data`) أحياناً — إجراء الإعادة في §4. ملف `.env` فيه `DATABASE_URL` بأوراق اعتماد — **مش متضمن في الضغط لأسباب أمنية**. قاعدة بيانات مشاريع الموقع ضاعت في تدوير 2026-12-17، لكن المصادر كلها موجودة في `upload/cosmetics.zip` و`work/references/` فمينفعش تفقد حاجة — بس لازم إعادة استيراد.

---

## 1. Project identity & goal

**Persona Studio** (folder `persona-studio/`, product/marketing name **PersonaForge**) converts Minecraft **Bedrock Character Creator (persona)** cosmetics into working **Java Edition** cosmetics for five server plugins: **ItemsAdder, Oraxen, HMCCosmetics, Nexo, CraftEngine**.

It is a real asset pipeline, not a file renamer: persona ZIPs are parsed into one intermediate model, positioned on the Java player with the vanilla client's own transform constants (read from the decompiled official client), converted to Java item models that obey the target client's rotation rules, and written out as an installable package per plugin, with editable Blockbench projects (`.bbmodel`), inventory icons, a validation report and install instructions.

Pipeline:
```
persona ZIP → inspection → geometry/texture/animation parsing → universal IR → classification + attachment
           → Java model (per MC version) / ItemsAdder emote → plugin exporter → validation → install ZIP
```

Source material (user-supplied): **53 persona ZIPs** (see `persona-studio/docs/asset-inventory.md`); the 29-cosmetic reference bundle used for the benchmark lives in `upload/cosmetics.zip`, extracted per-cosmetic under `work/references/<Cosmetic Name>/`.

## 2. Architecture

| Layer | Location | Contents |
|---|---|---|
| **Engine** | `persona-studio/packages/engine/src/` | Parsers (`source/`: bedrockGeometry, bedrockAnimation, inspect, javaPack, textures, png), IR (`ir/types.ts`), classification (`analysis/classify.ts`), converters (`convert/`: pipeline, javaModel, equipment, bbmodel), animation (`animation/`: synth, rig, molang, iaPlayerAnimations, itemsadderEmote), exporters (`exporters/`: itemsadder, oraxenNexo, hmccCraftEngine — covers all 5 plugins), validator (`validate/exportValidator.ts`), software renderer (`render/`: icon, rasterizer, mannequin), CLI |
| **API server** | `persona-studio/apps/server/` | Fastify on :3000 (configurable `PORT`/`HOST`, `DATA_DIR` default `apps/server/data`): projects, uploads, previews, attachment overrides, queued export jobs |
| **Web studio** | `persona-studio/apps/web/` | React + three.js: dashboard, upload, library, asset inspector, 3D editor, animation studio, icon studio, validation centre, export centre |
| **Docs** | `persona-studio/docs/` | RESEARCH_REPORT.md (what every claim rests on + unproven list), asset-inventory.md, blockbench-validation.md, research/ (plugin studies, six-repos-study.md) |

Key IR conventions (must not be broken): Blockbench space, **Y up**, player faces **−Z**, **+X = player's right**, feet at Y = 0. Bedrock→IR: X negated (`from.x = -(origin.x + size.x)`), rotation `[-x,-y,z]`, position `[-x,y,z]`, up/down face UVs rotated 180°. `medium` variant (head 24..32 px) is the exported variant.

## 3. Environment & how to run

### 3.1 The web tool (Persona Studio)
```bash
cd persona-studio
npm install            # Node 22+ required (developed on Node 24)
npm run build          # type-checks engine + builds web app
npm start              # API + web studio (start-studio.sh uses PORT=3000 HOST=0.0.0.0)
```
Production launcher: `bash scripts/start-studio.sh` (kills old instance, starts via nohup, logs to `scripts/server-3000.log`, health at `/api/health`). Development: `npm run dev:server` (API :8787) + `npm run dev:web` (Vite :5173, proxies `/api`).

CLI:
```bash
npm run convert -- inspect       bundle.zip
npm run convert -- export        bundle.zip --plugin itemsadder --mc 1.21.4 --out out
npm run convert -- export-all    bundle.zip --mc 1.21.11 --out out --unzip
```
Tests: `npm test` (engine; **35/35 green** at last verification). Note: historical audit found `equipment.test.ts` reads `/tmp/ref/cosmetics/*.zip` with no skip guard — verify on fresh checkout before trusting test results.

### 3.2 Minecraft test environment (`mc-test/`)
- **Server:** Paper **1.21.11 build 132**, port 25565, **online-mode=false**, MOTD "PersonaForge Isolated Test Server". Plugins: **Oraxen 1.220.1** (+ spark, bStats). Located `mc-test/server/`.
- **EXCLUDED from this zip (re-downloadable):** `paper-1.21.11.jar` (53 MB), `libraries/` (76 MB), `cache/` (54 MB), `versions/` (29 MB). Restore via PaperMC API (io.papermc.paper:paper-api 1.21.11-R0.1 build 132 → paper-1.21.11.jar) + `java -jar` first run recreates libraries/cache/versions. Everything else (configs, plugins incl. the Oraxen-generated pack state, worlds) is included.
- **ItemsAdder server:** `mc-test/server-ia/` (plugins only — 86 MB incl. generated packs; jars/libs excluded same way).
- **Real client:** official Minecraft Java 1.21.11 (Mojang build) run headless under **Xvfb** with **llvmpipe**. Supervisors: `scripts/pf-xvfb98-supervisor.js` (Xvfb + client), `scripts/pf-client98-supervisor.js` (node parent survives sandbox reaper; writes `PersonaForge-qa/client98-status.json`), lean launcher `scripts/pf-client-lean.js` + `pf-client-lean-launch.sh`.
- **Wearer bot:** `scripts/pf-wearer-bot2.mjs` (mineflayer bot wearing cosmetics; file-based remote control — lines appended to `/tmp/pfw2/inbox.txt`: `equip <persona_id>`, `unequip`, `sneak on|off`, plus equipset multi-item support).
- **Camera:** spectator client account `QACam2` with RCON-driven camera positioning.

### 3.3 QA harness (`download/PersonaForge-QA-Benchmark/` + `scripts/`)
Full repeatable chain (convert → install → `oraxen reload` → client render → wearer bot → spectator camera → recordings → analysis):
`pf-batch-qa.py` (batch driver), `pf-matrix.py`, `pf-defect-log.py`, `pf-final-reports.py`, `pf-frame-correspondence.py` (per-frame phase verification), `pf-vlm-driver.py` + `pf-vlm-verify.py` (slow-retry VLM inspection; the exact VLM prompts are reproduced in `HANDOFF/PROMPTS.md` §7).

## 4. Sandbox operational caveats (CRITICAL)

1. **The sandbox is recycled between messages/periods.** Running processes die. Observed wipes (2026-12-16 08:04 and 2026-12-17 ~20:00): `persona-studio/node_modules/` and `persona-studio/apps/server/data/` disappeared. **Restart procedure:**
   ```bash
   cd /home/z/my-project/persona-studio && npm install --no-audit --no-fund
   bash /home/z/my-project/scripts/start-studio.sh
   curl -sf http://127.0.0.1:3000/api/health   # expect {"ok":true}
   ```
2. **Watchdog cron — STOPPED at the owner's request (2026-12-17 ~20:30).** Scheduler Job ID **527080** (every 5 minutes) was deleted by the owner because its replies were spamming the chat. Its verbatim prompt is preserved in `PROMPTS.md` §5 — recreate the job with the scheduler only if the owner asks.
3. **Do not re-enable Oraxen pack upload** (defect D-001): `upload.enabled=false`, `dispatch.send=false` — prevents auto-publishing generated packs to a public CDN. Re-verified fixed; keep it fixed.
4. `.env` at repo root contains a `DATABASE_URL` variable (credentials). It is **intentionally excluded** from this zip — regenerate locally if the web app needs a DB.
5. **Lost to the 2026-12-17 recycle:** the studio project DB (`apps/server/data`, project `d8abb098` with its exports). Everything is re-importable from `upload/cosmetics.zip` + `work/references/` + the five plugin export zips in `download/` (`persona-{itemsadder,oraxen,nexo,hmccosmetics,craftengine}-1.21.4.zip`).

## 5. Verification methodology & current honest status

**REAL_CLIENT chain (the standard of proof for every claim):**
persona ZIP → engine convert → install into Oraxen → `oraxen reload` → official 1.21.11 client under Xvfb → mineflayer wearer bot equips item → spectator camera → **7 standardized views + gameplay recording** per cosmetic → deterministic animation analysis (hue+brightness v3, bare-diff masking) → per-frame correspondence verification → model-overlay predictor (audits `display.head` placement in the player frame) → VLM inspection with source cross-check.

**Current matrix (2026-12-15 full benchmark, 29/29 cosmetics):** **PASS 9 / PARTIAL 20 / FAIL 0.**
- Full per-cosmetic table: `PersonaForge-qa/qa/reports/final-report.md`; raw evidence per cosmetic: `PersonaForge-qa/qa/cosmetics/<slug>/{screenshots,recordings,animation-analysis,frame-comparisons,reports,source-analysis,original}`; machine-readable: `qa/reports/full-test-matrix.json`, `test-results.json`, `visual-comparison.json`, `animation-verification.json`.
- Animation fidelity: 16/16, 8/8, 32/32 frame coverage achieved on animated items; armor-overlay pieces (tops/trousers/boots) necessarily show frame 0 when worn (**vanilla limit**, item models keep full animation in GUI/hand); near-static atlases (inter-frame diff < 0.2) are detected static — that is the source, not a defect.
- **All 29 ZIPs contain zero animation JSON** — the marketing GIFs' wing-flap motion does not exist in the source data; the honest conversion is static geometry + texture flipbook. (The engine has an ambient animation synth — commit `cadc469` "ambient animation synthesis for engine-driven back pieces (flap/sway)" — reachable in bbmodel/preview/emote paths, NOT worn in-game: no target plugin supports bone animation for worn items.)

**D-002 methodology rule (enforced, permanent):** a single-pass VLM verdict is not evidence. Every claimed defect must be cross-checked against the source ZIP before filing (three false claims caught this way in the last session: "missing wing panels" = player's own body between digits; "tail at lower back" = jeans pixels contaminating the color mask; "cosmetic absent" = montage resolution + false color priors).

## 6. Engine defects found & fixed (root-cause, general-purpose)

Full machine-readable log: `PersonaForge-qa/qa/reports/defect-log.json`.

| ID | Severity | Component | Fix (verified on real client) |
|---|---|---|---|
| D-001 | HIGH (privacy) | Test-env Oraxen config | Pack CDN auto-upload disabled (`upload.enabled=false`, `dispatch.send=false`); re-verified over 3 pack reloads |
| D-002 | methodology | QA process | Source cross-check protocol before any defect filing (see §5) |
| D-006 | HIGH (widespread visual loss) | `convert/equipment.ts` armor baker | Equipment-layer baking skipped every cube face INSIDE the limb volume → interior structure invisible. Fix: two-pass painting (interior faces first, then surface); paintRect keeps interior art where the garment is transparent. Evidence: worn-layer neon pixels 0 → 9 per body region |
| D-007 | CRITICAL (whole garment missing) | `source/inspect.ts` + `convert/pipeline.ts` | Face+body texture pairs with no geometry reconstructed ONLY the head shell (body loop wrongly skipped when any model existed). Fix: reconstructed models no longer count as "original geometry"; `persona_skin`/`persona_hood` added to BODY_LIMB_ZONES. Result: hoodie/suit/robe → head+body+legs wearables (44 wearable items, was 36) |
| D-008 | HIGH (body paint lost) | `convert/pipeline.ts` | Head-geometry pieces with body-paint textures dropped the torso garment. Fix: bake a chest "— Body" companion item from the body layer (`ribbit_body`, `plague_doctor_coat_body`) |
| D-009 | MEDIUM (fidelity) | `source/inspect.ts` face-shell | Reconstructed face shells inflated 0.55/0.8 px enveloping visible head geometry. Reduced to **0.25/0.5** to match Bedrock's own overlay offsets (Golden King crown spikes now visible; full prominence still limited by the source's opaque head cube — documented fidelity gap) |

(D-003/004/005 predate the benchmark session and were fixed before the audit baseline; their root causes are documented line-precisely in the audit report, §7.)

## 7. Earlier audit — line-precise root causes (STILL THE MAP FOR THE NEXT TASK)

`download/regression-matrix/AUDIT_REPORT.md` (Phase-1 audit, git tag `audit-baseline`, commit `337a5bd`) contains the confirmed root causes of every user-reported bug, with file:line references. **The next task's P1 (wings invisible from the front) maps directly to BUG D:**

- **BUG D — Wings invisible from the front** (the P1 starting point):
  1. `fillDeadFaces` (`convert/pipeline.ts` L103–131) only auto-duplicates opposite faces on planes **thinner than 2 px**, requires the opposite face's region to be empty on **every** frame, and `faceRegionIsEmpty` (L71–90) **ignores grid-column offsets** (uses `fy = f*frameHeight` only) → wrong region checked on grid sheets → fill skipped → wing front faces stay dead.
  2. Java UV export (`convert/javaModel.ts` L296–300) clamps out-of-frame rects to the frame edge: a fully-outside rect collapses to **zero area** → invisible face instead of Bedrock edge-clamp behaviour.
- **BUG A — animations dropped for wearables** (`convertCosmetic()` reads animations only for `category === 'emote'`; exporters ship no wearable animation artifact; frame-count detection misses non-vertical strips). Relevant to "ANIMATION COMPLETION" in the next spec.
- **BUG B — boots spreading over the body** (`equipmentSlotFor` feet selection too narrow; texture-only reconstruction offers all zones; unmatched bones default to zone 'top' → phantom chest items).
- **BUG C — right-side garments vanish/distort** (`LIMB_IR` places the player's **right** limbs at **−X**, contradicting the IR convention +X = right; single highest-leverage sign error inherited by B/C/D).
- **BUG E — Oraxen menu pages** (multi-job/namespace merge risk; sub-GUI cap 45 items/page — 29 cosmetics fit one page).
- **BUG F — test infrastructure** (equipment tests need `/tmp/ref` fixtures; missing regression tests for animation artifacts, wing front-visibility, slot fidelity).

## 8. Platform limits (documented — NOT converter defects, do not "fix")

1. **Armor layers cannot animate when worn** (vanilla limit). Item models keep the full animation in GUI/hand.
2. **3D models cannot attach to chest/legs/feet slots** (those slots take painted armor layers only).
3. **Nexo BLOCKED:** the supplied jar (`upload/nexo-1.19.1.jar`) self-identifies as leaked and shuts down — a licensed jar is required from the owner.
4. **HMCCosmetics BLOCKED:** source build (paperweight NMS) exceeded the 3.9 GB sandbox budget. Config/yml adapters verified structurally.
5. **ItemsAdder 4.0.18 / CraftEngine 26.9.2:** structural passes done (live server 2026-11-29: items load, packs generate, equipment packets seen by bots); **real-client passes still pending**.

## 9. THE NEXT TASK — Spec Edition 3 (what the successor AI must execute)

**Title (verbatim):** `CRITICAL VISUAL FIDELITY REPAIR, GEOMETRY RECONSTRUCTION & ANIMATION COMPLETION`

**Origin:** the owner personally reviewed the converted results against the in-game recordings (2026-12-16) and is **not satisfied with visual quality**. He issued a new spec with **12 numbered priorities (P1–P12)** demanding a serious engineering & quality pass.

**What is reliably known (carried from the outgoing session):**

- **P1 — Wings invisible from the front.** The repair must be **mathematically correct** at the geometry / normals / thickness / pivot / transform level. **Explicitly forbidden hacks:** random forward-offsetting of the model, flattening the model, fake billboard planes. Start from audit BUG D (§7): `fillDeadFaces` (<2 px threshold + every-frame-empty requirement + `faceRegionIsEmpty` grid-column bug) and `javaModel.ts` UV clamp-to-zero-area. Affected: Ash Wings, Magic Butterfly Wings, Six Seven Wings, cursed-wings exports (`download/persona-studio-exports-wing/`).
- **P2 — Black fallback blocks filling holes.** Build a **7-class semantic geometry taxonomy**; keep the D-006 interior-face rule but **prevent its abuse** (the interior-compositing path must never paint solid black fallback blocks into holes).
- **P3–P12 — CONTENT LOST.** The spec message was truncated in the session transfer. **The successor AI MUST ask the owner to re-paste the full spec before executing. Do NOT invent or guess priorities 3–12.**

**Standing rules from the owner (apply to every fix):**
1. Root-cause, general-purpose engine fixes only — **no cosmetic-specific hacks** (this rule produced D-006..D-009).
2. Mathematically correct geometry/transform reasoning; no visual cheating.
3. Honest statuses only (PASS/PARTIAL/FAIL with evidence); no marketing inflation.
4. Every fix re-verified through the **real client** chain (§5) and engine tests green (35/35).
5. **Regression rule: Arrow Head Hat must remain PASS.** Re-run its capture + analysis after every engine change.
6. Never re-enable pack CDN upload (D-001).

**Suggested execution order for P1 (from the audit map):** fix `faceRegionIsEmpty` grid-column offset → relax `fillDeadFaces` per-frame-empty requirement → decide thickness/duel-face policy per the 7-class taxonomy → fix `javaModel.ts` zero-area clamp → re-run wing captures + model-overlay predictor → verify from front/back/left/right.

## 10. Handoff file map

**DELIVERY FORMAT (updated 2026-12-17):** the original single 870 MB zip was too large to download, so the handover is delivered as **multiple parts under `download/handover-split/`**, each ≤ 90 MB. Every part is a plain zip whose entries recreate the original project tree relative to the project root — restore with:
```bash
mkdir PersonaForge && cd PersonaForge
for f in /path/to/PersonaForge_Handover_Part*.zip; do unzip -q "$f"; done
```
`MANIFEST.md` next to the parts lists every part, its contents and SHA256. `work/references/` is NOT re-packed (its 29 persona ZIPs + GIFs are already inside `download/PersonaForge-QA-Benchmark/cosmetics/<slug>/original/` and `upload/cosmetics.zip`); `node_modules/`, `.git/`, `.env` and `skills/` are excluded as before.

| Path | What it is |
|---|---|
| `HANDOFF/HANDOFF.md`, `HANDOFF/PROMPTS.md` | This document + compiled prompts/specs |
| `persona-studio/` | The tool + site (engine, server, web, docs, tests). `node_modules` excluded → run `npm install` |
| `scripts/` | 60+ QA/repair scripts: launchers, wearer bot, VLM drivers, geometry probes (`check-wing-fixed*.mts`, `dump-wing-tex.mts`…), `start-studio.sh`, server logs |
| `PersonaForge-qa/` | Real-client QA: `qa/cosmetics/<slug>/` (per-cosmetic screenshots, recordings, animation-analysis, frame-comparisons, reports), `qa/reports/` (final-report.md, defect-log.json, full-test-matrix.json, compatibility-report.md), `qa/screenshots/`, `qa/plugins/itemsadder/`, client supervisors + status JSONs |
| `mc-test/` | Paper 1.21.11 server (configs, Oraxen 1.220.1 + generated pack, worlds, logs), ItemsAdder server plugins, bot client. Paper jar + `libraries/`/`cache/`/`versions/` excluded (re-downloadable) |
| `download/` | Deliverables: 5 plugin export ZIPs (`persona-*-1.21.4.zip`), `PersonaForge-QA-Benchmark/` (harness + phase captures), `regression-matrix/` (audit + export matrix), `reference_profiles/`, `videos/`, `visual-comparisons/`, `persona-studio-sample-exports/`, wing exports |
| `upload/` | **Owner-supplied sources (irreplaceable):** `cosmetics.zip` (29 reference personas), `cosmetics1.zip`, `waw-hoplite-oropos-31d45331.zip`, `Six Seven Wings (persona).zip`, ItemsAdder 4.0.18 jar, nexo jar, reference screenshots + phone recordings |
| `work/` | `references/<29 cosmetic names>/` (extracted sources per cosmetic), `exports/` (5 plugin zips from the last conversion run) |
| `logs/` | Minecraft client run logs (2026-12-15/16) |
| `tool-results/` | Agent tool-output dumps (marginal, kept for completeness) |

**Excluded from the zip (and why):** `node_modules/` (restore: `npm install`), `persona-studio/apps/server/data/` (already lost to recycle — re-import), `mc-test/server/{paper-1.21.11.jar,libraries,cache,versions}` (re-downloadable binaries), `.git/` (stale history to 2026-11-28, 293 MB — current work is uncommitted on top), `.env` (contains `DATABASE_URL` credentials), `skills/` (agent-internal tooling, not project content).

## 11. Quick reference — key paths

- Engine converters: `persona-studio/packages/engine/src/convert/{equipment,pipeline,javaModel}.ts` — P1/P2 battleground
- Source parsers / zones: `persona-studio/packages/engine/src/source/{inspect,bedrockGeometry,bedrockAnimation,textures}.ts`
- IR conventions: `persona-studio/packages/engine/src/ir/types.ts` (+X = player right, Y up, feet Y=0)
- Audit with line numbers: `download/regression-matrix/AUDIT_REPORT.md`
- Defect log: `PersonaForge-qa/qa/reports/defect-log.json` | Final benchmark: `.../final-report.md` | Plugin compat: `.../compatibility-report.md`
- Regression evidence for every cosmetic: `PersonaForge-qa/qa/cosmetics/<slug>/`
- Studio launcher: `scripts/start-studio.sh` (+ log `scripts/server-3000.log`)
- Wearer-bot inbox protocol: `/tmp/pfw2/inbox.txt` (`equip <persona_id>` / `unequip` / `sneak on|off`)

## 12. Open questions for the owner (successor AI: ask these first)

1. **Re-paste Spec Edition 3 in full** (P3–P12 are lost). This is the blocker for the current task.
2. Should the pending **real-client passes for ItemsAdder and CraftEngine** happen before or after the P1–P12 fidelity work?
3. Can you supply a **licensed Nexo jar** (the supplied one refuses to run) and lift the HMCCosmetics build-budget limit, or keep both BLOCKED?
4. Any **new persona ZIPs** to add beyond the 29-cosmetic benchmark set?
