# PersonaForge — Plugin Compatibility Report (2026-12-15)

| Plugin | Version | Verification level | Status |
|---|---|---|---|
| Oraxen | 1.220.1 | REAL_CLIENT (this session, 29/29 cosmetics) | WORKING — 44 wearable items, all evidence in qa/cosmetics/ |
| ItemsAdder | 4.0.18 | STRUCTURAL (live server 2026-11-29: items load, packs generate, equipment packets seen by bots) + adapters verified | REAL-CLIENT PASS PENDING |
| CraftEngine | 26.9.2 | STRUCTURAL (live server 2026-11-29) + adapters verified | REAL-CLIENT PASS PENDING |
| Nexo | 1.19.1 | STRUCTURAL (jar-verified parser paths) | BLOCKED — supplied jar self-identifies as leaked and shuts down; a licensed jar is required |
| HMCCosmetics | 2.9.x | STRUCTURAL (config/yml adapters) | BLOCKED — source build (paperweight NMS) exceeds the 3.9 GB sandbox budget |

The Oraxen real-client pipeline (convert -> install -> oraxen reload -> official client render -> wearer bot -> spectator camera -> recordings -> deterministic + VLM analysis) is fully repeatable via scripts/pf-*.py.