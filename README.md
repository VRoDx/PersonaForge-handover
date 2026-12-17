# PersonaForge / Persona Studio — Full Handover Repository

**What:** a real conversion pipeline that turns Minecraft **Bedrock Character Creator (persona)** cosmetics into working **Java Edition** cosmetics for 5 server plugins (**ItemsAdder, Oraxen, HMCCosmetics, Nexo, CraftEngine**) — engine + web studio + QA harness + real-client Minecraft test environment. Not a file renamer: geometry, textures and animations are parsed into one IR, positioned with the official client's own transform constants, and exported as installable packages per plugin.

**Status (2026-12-15 full benchmark, 29/29 cosmetics, verified on a real Paper 1.21.11 server + official Java client):** **9 PASS / 20 PARTIAL / 0 FAIL**. Engine tests 35/35 green.

**الملخص بالعربية:** أداة تحوّل كوزماتيك البيدروك (persona ZIPs) إلى كوزماتيك جافا لخمس بلوجنات، بيثبت وتختبر على سيرفر وكلاينت حقيقيين. الحالة: 9 PASS / 20 PARTIAL / 0 FAIL. المهمة القادمة والقواعد الصارمة كلها في وثيقة التسليم.

## START HERE — master handoff document

**[`HANDOFF/HANDOFF.md`](HANDOFF/HANDOFF.md)** — architecture, how to run everything, defect log (D-001..D-009), the next task spec (**P1–P12**), standing rules, open questions for the owner.
Companion: [`HANDOFF/PROMPTS.md`](HANDOFF/PROMPTS.md) · For AI agents: [`AI_ONBOARDING_PROMPT.md`](AI_ONBOARDING_PROMPT.md)

## Repository map

| Path | What it is |
|---|---|
| `persona-studio/` | The tool: `packages/engine/` (parsers, IR, converters, exporters, validator, renderer), `apps/server/` (Fastify :3000), `apps/web/` (React + three.js), `docs/` (research reports), tests |
| `scripts/` | 60+ QA/repair scripts: launchers, wearer bot, client supervisors, VLM drivers, `start-studio.sh` |
| `PersonaForge-qa/` | Real-client QA: per-cosmetic evidence (`qa/cosmetics/<slug>/`), reports (`qa/reports/final-report.md`, `defect-log.json`, `full-test-matrix.json`) |
| `mc-test/` | Paper 1.21.11 test server (Oraxen 1.220.1 + generated pack, worlds, configs) + ItemsAdder server plugins. Jars/`libraries/`/`cache/`/`versions/` excluded — re-downloadable |
| `download/` | Deliverables: 5 plugin export ZIPs, `PersonaForge-QA-Benchmark/` harness, `regression-matrix/` (audit with file:line root causes), reference profiles, videos |
| `upload/` | **Owner-supplied irreplaceable sources:** `cosmetics.zip` (29 reference personas), original ZIPs, plugin jars |
| `work/` | Extracted per-cosmetic sources + last conversion run exports |
| `HANDOFF/` | This handover documentation |

## Quick start

```bash
# Web studio (Persona Studio)
cd persona-studio
npm install            # Node 22+ required
npm run build
bash ../scripts/start-studio.sh        # → http://localhost:3000 (health: /api/health)

# Engine CLI
npm run convert -- export bundle.zip --plugin itemsadder --mc 1.21.4 --out out

# Engine tests
npm test
```

## Critical rules for anyone (or any AI) working on this repo

1. Read `HANDOFF/HANDOFF.md` **fully** before changing anything.
2. Root-cause, general-purpose engine fixes only — **no cosmetic-specific hacks**.
3. **Regression rule: Arrow Head Hat must remain PASS** — re-run its capture after every engine change.
4. Every fix is verified through the **real client** chain and green tests before being claimed.
5. **Never re-enable** Oraxen pack CDN auto-upload (defect D-001).
6. Honest statuses only (PASS/PARTIAL/FAIL with evidence) — no marketing inflation.

## Next task

Spec Edition 3 — *"CRITICAL VISUAL FIDELITY REPAIR, GEOMETRY RECONSTRUCTION & ANIMATION COMPLETION"* (P1–P12). P1 (wings invisible from the front, math-correct repair, no hacks) and P2 (black fallback blocks, 7-class semantic geometry taxonomy) are known; **P3–P12 content was lost in session transfer — ask the owner to re-paste the full spec before executing.** See `HANDOFF/HANDOFF.md` §7 and §9.
