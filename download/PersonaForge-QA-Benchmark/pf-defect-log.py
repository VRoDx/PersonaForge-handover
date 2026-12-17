#!/usr/bin/env python3
"""PersonaForge QA — final defect log (auto-generated from the session's findings)."""
import json
import os

QA = '/home/z/my-project/PersonaForge-qa/qa'

DEFECTS = [
    {
        'id': 'D-001', 'severity': 'HIGH (privacy)', 'status': 'FIXED (previous session, verified still fixed this session)',
        'component': 'test-environment Oraxen settings',
        'description': 'Oraxen default Pack.upload.type=polymath auto-uploaded the generated resource pack to the public CDN. Re-verified this session: upload.enabled=false, dispatch.send=false; no uploads on 3 pack reloads.',
    },
    {
        'id': 'D-002', 'severity': 'NONE (methodology)', 'status': 'CLOSED — pattern enforced 3 more times this session',
        'component': 'QA process',
        'description': 'Single-pass VLM verdicts produce false defect claims. This session the protocol (source cross-check before filing) caught: (a) Six Seven Wings "missing wing panels" = the player\'s own body between the digits; (b) Mermaid Tail "hangs at lower back" = jeans pixels contaminating the teal mask (placement actually correct, verified with the model-overlay predictor); (c) Golden King / Hazmat Boots / RGB Tattoo "cosmetic absent" = montage resolution + false color priors (hazmat boots are navy in the SOURCE texture; rgb_tattoo bands are thin cyan).',
    },
    {
        'id': 'D-006', 'severity': 'HIGH (widespread visual loss)', 'status': 'FIXED — engine convert/equipment.ts, verified on real client',
        'component': 'conversion engine — armor-layer baker',
        'description': 'Equipment-layer baking skipped every cube face whose plane lies INSIDE the limb volume, so interior structure (RGB Spectral Top\'s 16 neon panels behind garment holes) never painted onto the worn overlay. Fix: two-pass painting (interior faces first, surface faces after); paintRect keeps interior art where the garment is transparent. Evidence: worn layer neon pixels 0 -> 9 per body region (pack texture verified in client zip + server zip; renders in-game).',
    },
    {
        'id': 'D-007', 'severity': 'CRITICAL (whole garment missing)', 'status': 'FIXED — engine source/inspect.ts + convert/pipeline.ts, verified on real client',
        'component': 'conversion engine — skin-piece reconstruction/split',
        'description': 'Cosmetics shipped as face+body texture pairs with no geometry (Wow Frog Hoodie, Shadow Crown Duke, OG Green) reconstructed ONLY the head shell: the face-layer loop created a reconstructed model, then the body-layer loop saw models.length>0 and wrongly skipped body reconstruction. The body garment never rendered. Fix: reconstructed models no longer count as "original geometry"; persona_skin and persona_hood added to BODY_LIMB_ZONES. Result: wow_frog_hoodie -> helmet+chest+legs items, shadow_crown_duke -> head+top+legs, og_green -> helmet+top+legs (44 wearable items total, was 36).',
    },
    {
        'id': 'D-008', 'severity': 'HIGH (body paint lost on hood pieces)', 'status': 'FIXED — engine convert/pipeline.ts, verified on real client',
        'component': 'conversion engine — part split',
        'description': 'Head-geometry pieces with body-paint textures (Ribbit, Plague Doctor Coat) exported only the head item; the painted torso/arms garment was dropped (no body-zone bones -> no split). Fix: convertCosmeticParts now bakes a chest "— Body" companion item from the body-layer texture when the head part is head_slot and a body layer exists (ribbit_body, plague_doctor_coat_body with their own equipment assets).',
    },
    {
        'id': 'D-009', 'severity': 'MEDIUM (fidelity)', 'status': 'FIXED — engine source/inspect.ts (face-shell inflation)',
        'component': 'conversion engine — face-layer shell',
        'description': 'The reconstructed face-layer shells inflated 0.55/0.8 px, enveloping head geometry that Bedrock leaves visible (crown spikes). Bedrock paints face layers on the head skin itself (+0.25 overlay); the shells were reduced to 0.25/0.5 to match. Golden King crown spikes now partially visible (gold faces ~3px above the head); full prominence is additionally limited by the source\'s own opaque head cube — documented as a fidelity gap, not a defect.',
    },
    {
        'id': 'D-010', 'severity': 'CRITICAL (test harness)', 'status': 'FIXED — wearer bot + capture rig, all affected cosmetics re-tested',
        'component': 'QA pipeline',
        'description': 'Two harness bugs invalidated evidence: (a) the wearer bot cleared ALL armor slots on every equip command, so multi-item cosmetics only ever wore the LAST part (12 split cosmetics affected); fixed with the equipset command (single clear, per-item give+equip). (b) the left/right camera views had crossed position/yaw and photographed empty world; fixed (left = east looking west, right = west looking east). All 12 multi-item cosmetics re-captured and re-verified.',
    },
    {
        'id': 'D-011', 'severity': 'NONE (platform limits, documented)', 'status': 'DOCUMENTED — not fixable at the converter level',
        'component': 'platform constraints',
        'description': '(a) Java armor equipment layers cannot animate (direct texture binding, not an atlas sprite): animated limb garments (RGB Spectral Top, End Pyro Pants, Robot Gloves, RGB Tattoo, etc.) render frame 0 when worn; the 3D item model keeps full animation in GUI/hand. (b) 3D models cannot attach to chest/legs/feet slots (Minecraft limit, confirmed by Oraxen docs) — protruding 3D parts of limb garments ship on the display model only. (c) The GIF showcases contain marketing motion (wing flapping, digit orbiting, tail curling) that exists in NO source animation data — the ZIPs contain zero animation JSON; converted cosmetics cannot and should not reproduce it. (d) GIF-apparent "missing arrows/wings/panels" repeatedly traced to source geometry proving the parts are painted flat panels.',
    },
    {
        'id': 'D-012', 'severity': 'LOW (tooling)', 'status': 'FIXED',
        'component': 'QA pipeline — VLM montages',
        'description': 'View montages initially too wide (player <15% of tile) and later too tight (wings cropped out of frame). Fixed with a player-region crop calibrated by nametag position (520,350,800,600); wide-cosmetic verification additionally uses full-frame deterministic diffs.',
    },
    {
        'id': 'D-013', 'severity': 'LOW (rate limiting)', 'status': 'MITIGATED',
        'component': 'QA pipeline — VLM driver',
        'description': 'Burst VLM calls hit provider rate limits (11/29 reports failed with parse errors). Mitigated with a slow retry driver (one call at a time, 20-120s backoff).',
    },
    {
        'id': 'D-005', 'severity': 'MEDIUM (blocked feature verification)', 'status': 'OPEN — unchanged from previous session',
        'component': 'third-party licensing / build constraints',
        'description': 'Nexo 1.19.1 supplied jar shuts itself down (self-identifies as leaked) — cannot be tested legitimately without a licensed jar. HMCCosmetics 2.9.x source build requires paperweight NMS decompilation exceeding the 3.9 GB sandbox RAM. Both remain structurally verified only. The Oraxen benchmark (this session) is complete.',
    },
]

os.makedirs(os.path.join(QA, 'reports'), exist_ok=True)
with open(os.path.join(QA, 'reports', 'defect-log.json'), 'w') as f:
    json.dump({'schema': 'PersonaForge QA defect log', 'session': '2026-12-15 full cosmetic benchmark', 'entries': DEFECTS}, f, indent=1)
print(f'defect log: {len(DEFECTS)} entries')
for d in DEFECTS:
    print(f"  {d['id']}: {d['status'][:60]}")
