# Sunset Shrine — bundled open-source 3D assets

All five bundled models are original Quaternius artwork under **CC0 1.0 Universal**. The model files are stored locally in this game; runtime loading does not depend on a third-party CDN. Geometry, skeletons, original animations and embedded materials are retained. The two tower models receive a game-specific material tint at runtime only.

## Defense towers

| ID | Bundled file | Original model | Pack | License | Use |
| --- | --- | --- | --- | --- | --- |
| --- | --- | --- | --- | --- |
| TW-001 | `tower-watchtower.glb` | `WatchTower_SecondAge_Level3` | [Ultimate Fantasy RTS](https://quaternius.com/packs/ultimatefantasyrts.html) | CC0 1.0 | Rapid-fire defense tower |
| TW-002 | `tower-temple.glb` | `Temple_SecondAge_Level3` | [Ultimate Fantasy RTS](https://quaternius.com/packs/ultimatefantasyrts.html) | CC0 1.0 | Frost / celestial tower |

The pack's official page lists 128 models, glTF format and CC0. The selected GLBs are from the public [Quaternius Showcase mirror](https://github.com/trebeljahr/quaternius-showcase/tree/e47a86cdc6a7c57ea8c8e515602953da2e24c50e/public/glb/real_time_strategy_pack).

## Monsters

| ID | Bundled file | Original model | Pack | License | Runtime role |
| --- | --- | --- | --- | --- | --- |
| --- | --- | --- | --- | --- |
| EN-001 | `enemy-spider.glb` | `Spider` | [Easy Enemy Pack](https://quaternius.com/packs/easyenemy.html) | CC0 1.0 | Scout variant: walk, attack, jump, death |
| EN-002 | `enemy-slime.glb` | `Slime` | [LowPoly Animated Monsters](https://quaternius.itch.io/lowpoly-animated-monsters) | CC0 1.0 | Scout variant: run, attack, death |
| EN-003 | `enemy-orc.glb` | `Orc` | [Ultimate Monsters](https://quaternius.com/packs/ultimatemonsters.html) | CC0 1.0 | Heavy enemy: run, punch, hit reaction, death |
| EN-UM | `um/*.glb` (40 files) | Ultimate Monsters 全套 40 只（含 Evolved 变体） | [Ultimate Monsters](https://quaternius.com/packs/ultimatemonsters.html) | CC0 1.0 | 敌人外观池扩充：进游戏后台补载，按 scout/brute 分池随机出场 |

The 40-file Ultimate Monsters set is Draco-compressed (gltf-transform), master copy stored in the game-assets central repo (`packs/quaternius-ultimate-monsters`), bundled locally here with CDN fallback. Source mirror: [drcmda/projects cc0-monsters sandbox](https://github.com/drcmda/projects/tree/master/sandboxes/cc0-monsters).

The Spider is sourced from the pinned Quaternius Showcase mirror. The Slime's source and CC0 status are documented in the public [cairnfall asset license record](https://github.com/euuuuuuan/cairnfall-public/blob/main/assets/vendor/quaternius_monsters/LICENSE.txt). The Orc's source, original GLB packaging and CC0 status are documented in [jevfire's asset register](https://github.com/kikoncuo/jevfire/blob/5df83b558bf635e006d31f8f2fc2798d0e3ff051/web/ASSETS.md).

## License notes

- CC0 1.0 Universal: https://creativecommons.org/publicdomain/zero/1.0/
- Quaternius' own FAQ says each pack's license is listed on its pack page; these four source pages explicitly identify CC0.
- These are legacy CC0 packs, not assets from a newer non-redistributable asset license.
- Attribution is not required by CC0; Quaternius is credited here for provenance.
- The original GLB binaries are not modified. Runtime tower tinting is performed on cloned Three.js materials, leaving cached source materials untouched.
