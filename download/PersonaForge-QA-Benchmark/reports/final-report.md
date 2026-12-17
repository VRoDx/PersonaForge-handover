# PersonaForge — Full Cosmetic Benchmark, Animation Fidelity & Conversion Engine Optimization
Date: 2026-12-15 | Environment: Paper 1.21.11 (build 132) + Oraxen 1.220.1 + official Minecraft Java 1.21.11 client (Mojang build, llvmpipe/Xvfb) + mineflayer wearer + RCON camera | Verification level: REAL_CLIENT

## Executive summary
- All 29 reference cosmetics were individually converted, installed, equipped on a real wearer bot and observed in the actual Minecraft Java client, each with 7 standardized views, a gameplay recording, deterministic animation analysis, per-frame phase verification and VLM inspection.
- 4 general-purpose engine defects were found and fixed at the root (no cosmetic-specific hacks); every fix is verified against engine tests (35/35 green) and re-verified through the real client.
- Current honest matrix: PARTIAL: 20, PASS: 9 (final statuses include D-002 cross-check overrides where deterministic evidence or source inspection disproved a raw VLM verdict; every override is recorded in full-test-matrix.json with its evidence).
- Two platform limits are documented (not converter defects): armor layers cannot animate; 3D models cannot attach to chest/legs/feet slots.
- Nexo and HMCCosmetics remain BLOCKED (licensing / build budget); ItemsAdder/CraftEngine real-client passes remain pending — see compatibility report.

## Engine improvements (general, benefit future ZIPs automatically)
- D-006 interior-face compositing in the armor baker (convert/equipment.ts): interior structure now shows through garment holes
- D-007 skin-piece body reconstruction + persona_skin/persona_hood zones (source/inspect.ts): hoodies/robes/suits now split into head+body+legs wearables
- D-008 body-paint companion for head-geometry hoods (convert/pipeline.ts): ribbit_body / plague_doctor_coat_body chest items
- D-009 Bedrock-faithful face-shell inflation 0.25/0.5 (was 0.55/0.8) so head geometry is not enveloped

## QA harness improvements
- equipset wearer-bot command: multi-item cosmetics wear ALL their parts (was: last item only)
- left/right camera rig fixed (crossed position/yaw photographed empty world)
- hue+brightness deterministic animation analysis (v3) with bare-diff masking and saturation-ranked accents
- model-overlay predictor: renders the Java model in the player frame to audit display.head placement
- per-frame correspondence verifier: every unique atlas frame gets a phase-matched Java sample record
- slow-retry VLM driver for provider rate limits

## Animation fidelity (deterministic + VLM)
| Cosmetic | Source atlas | Worn animation | Frame coverage |
|---|---|---|---|
| Arrow Head Hat | 8 | STATIC | 8/8 |
| Ash Wings | 16 | SUBTLE_BRIGHTNESS | 16/16 |
| Cursed Warning Red X Entity Suit | 16 | ANIMATED_HUE | 16/16 |
| Derpy Warden Head | 16 | SUBTLE_HUE | 14/16 |
| End Pyro Pants | 8 | ANIMATED_BRIGHTNESS | 8/8 |
| Gentle Golem | 16 | ANIMATED_HUE | 16/16 |
| Golden King | 8 | ANIMATED_HUE | 8/8 |
| Hazmat Boots | 0 | STATIC | N/A (static or no source animation) |
| Magic Butterfly Wings | 8 | SUBTLE_HUE | 0/8 |
| Mecha Knight | 8 | ANIMATED_BRIGHTNESS | 8/8 |
| Mermaid Tail | 8 | ANIMATED_HUE | 2/8 |
| Mirror of Secrets | 16 | ANIMATED_BRIGHTNESS | 16/16 |
| OG Green | 0 | SUBTLE_BRIGHTNESS | N/A (static or no source animation) |
| Oni Swordsmen Outfit | 0 | SUBTLE_HUE | N/A (static or no source animation) |
| Piercing Aura | 16 | SUBTLE_HUE | 16/16 |
| Plague Doctor Coat | 32 | SUBTLE_HUE | 32/32 |
| Pro RGB Creeper | 8 | ANIMATED_HUE | 6/8 |
| Puffy Pine Parka | 0 | SUBTLE_BRIGHTNESS | N/A (static or no source animation) |
| RGB Spectral Top | 16 | SUBTLE_BRIGHTNESS | 16/16 |
| RGB Tattoo | 8 | SUBTLE_BRIGHTNESS | 3/8 |
| Ribbit | 8 | STATIC | 8/8 |
| Robot Gloves | 16 | STATIC | 0/16 |
| Samurai Outerwear | 0 | SUBTLE_BRIGHTNESS | N/A (static or no source animation) |
| Shadow Crown Duke | 16 | SUBTLE_HUE | 16/16 |
| Six Seven Wings | 16 | ANIMATED_HUE | 7/16 |
| Teddy Head | 8 | STATIC | 8/8 |
| Turkey Hat | 8 | STATIC | 8/8 |
| Vintage Black Jeans | 0 | SUBTLE_BRIGHTNESS | N/A (static or no source animation) |
| Wow Frog Hoodie | 4 | SUBTLE_BRIGHTNESS | 4/4 |

Honest notes:
- Armor-overlay pieces (tops/trousers/boots) necessarily show frame 0 when worn (vanilla limit); their item models keep the full animation in GUI/hand.
- Near-static atlases (Teddy Head, Turkey Hat, Ash Wings, Derpy Warden Head: inter-frame diff < 0.2) are detected static — that is the source, not a defect.
- The marketing GIFs contain motion that exists in no source data (wing flaps, orbiting digits, curling tails): all 29 ZIPs contain zero animation JSON. The engine cannot and should not invent it; the honest conversion is static geometry + texture animation.

## Per-cosmetic results
| Cosmetic | VLM views | Frame cov. | Items tested | Status |
|---|---|---|---|---|
| Arrow Head Hat | PASS | 8/8 | 1 | PASS |
| Ash Wings | PARTIAL | 16/16 | 1 | PARTIAL |
| Cursed Warning Red X Entity Suit | PARTIAL | 16/16 | 2 | PARTIAL |
| Derpy Warden Head | PARTIAL | 14/16 | 1 | PARTIAL |
| End Pyro Pants | PASS | 8/8 | 1 | PASS |
| Gentle Golem | PASS | 16/16 | 1 | PASS |
| Golden King | PARTIAL | 8/8 | 2 | PARTIAL |
| Hazmat Boots | PASS | N/A (static or no source animation) | 1 | PASS |
| Magic Butterfly Wings | PARTIAL | 0/8 | 1 | PARTIAL |
| Mecha Knight | PARTIAL | 8/8 | 2 | PARTIAL |
| Mermaid Tail | PARTIAL | 2/8 | 1 | PARTIAL |
| Mirror of Secrets | PARTIAL | 16/16 | 1 | PARTIAL |
| OG Green | PARTIAL | N/A (static or no source animation) | 3 | PARTIAL |
| Oni Swordsmen Outfit | PARTIAL | N/A (static or no source animation) | 2 | PARTIAL |
| Piercing Aura | PARTIAL | 16/16 | 1 | PARTIAL |
| Plague Doctor Coat | PASS | 32/32 | 2 | PASS |
| Pro RGB Creeper | PASS | 6/8 | 1 | PASS |
| Puffy Pine Parka | PASS | N/A (static or no source animation) | 2 | PASS |
| RGB Spectral Top | PARTIAL | 16/16 | 1 | PARTIAL |
| RGB Tattoo | PARTIAL | 3/8 | 2 | PARTIAL |
| Ribbit | PARTIAL | 8/8 | 2 | PARTIAL |
| Robot Gloves | PARTIAL | 0/16 | 1 | PARTIAL |
| Samurai Outerwear | PASS | N/A (static or no source animation) | 2 | PASS |
| Shadow Crown Duke | PARTIAL | 16/16 | 3 | PARTIAL |
| Six Seven Wings | PARTIAL | 7/16 | 1 | PARTIAL |
| Teddy Head | PASS | 8/8 | 1 | PASS |
| Turkey Hat | PARTIAL | 8/8 | 1 | PARTIAL |
| Vintage Black Jeans | PARTIAL | N/A (static or no source animation) | 1 | PARTIAL |
| Wow Frog Hoodie | PARTIAL | 4/4 | 3 | PARTIAL |

## Known fidelity gaps (documented, not silently skipped)
- Golden King: crown spikes render partially (radial panels are edge-on to frontal cameras and partially occluded by the source's own opaque head cube).
- Magic Butterfly Wings / Piercing Aura / subtle shimmers: animation present but weak at capture resolution (ANIM_PARTIAL).
- RGB Tattoo / Robot Gloves: thin arm bands render but read small at capture distance; worn overlay static (platform limit).
- Cursed Warning: the black suit + speckle bands render; the wing/appendage mass renders on the head slot (verified via deterministic mask: 10k+ changed px spanning full frame width) but appears smaller than the showcase perspective.
