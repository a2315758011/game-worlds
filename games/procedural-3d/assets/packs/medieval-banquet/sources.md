# Medieval Banquet Pack — Sources

All models are from the **Kenney-CCO.glb** repository (GLB repackaging of Kenney's CC0 furniture/facilities kits).

- Repo: https://github.com/Kenney-CCO/Kenney-CCO.glb
- Raw download pattern: `https://raw.githubusercontent.com/Kenney-CCO/Kenney-CCO.glb/main/<OriginalName>.glb`
- License: **CC0 1.0** (public domain, no attribution required)
- Format: GLB (binary glTF), all files verified to start with the `glTF` magic bytes
- Total pack size: ~136 KB (15 files, each well under 3 MB)

| File | Content | Source name | Size (bytes) |
|---|---|---|---|
| wood-table.glb | Rectangular wooden dining table | kc_table.glb | 7,580 |
| table-cloth.glb | Table with draped tablecloth | kc_tableCloth.glb | 9,972 |
| round-table.glb | Round wooden table | kc_tableRound.glb | 5,944 |
| wood-chair.glb | Wooden chair | kc_chair.glb | 9,772 |
| chair-cushion.glb | Chair with seat cushion | kc_chairCushion.glb | 12,164 |
| wood-bench.glb | Wooden bench (long seating) | kc_bench.glb | 9,708 |
| bar-stool.glb | Tall bar stool | kc_stoolBar.glb | 11,164 |
| square-stool.glb | Square-topped stool | kc_stoolBarSquare.glb | 9,464 |
| wood-barrel.glb | Single wooden barrel | kc_barrel.glb | 5,404 |
| barrel-pair.glb | Stacked barrel pair | kc_barrels.glb | 10,016 |
| wooden-box.glb | Wooden crate/box | kc_box.glb | 21,652 |
| potted-plant.glb | Potted plant | kc_pottedPlant.glb | 7,324 |
| small-plant.glb | Small potted plant | kc_plantSmall1.glb | 7,888 |
| floor-rug.glb | Rectangular floor rug | kc_rugRectangle.glb | 3,552 |
| old-books.glb | Stack of old books | kc_books.glb | 7,524 |

## Theme gaps (not available in this source)

Searched the full Kenney-CCO.glb file list (335 GLBs): no candle/candelabra, food (bread, roasted meat, fruit), wine glass/goblet, banner/flag, or fireplace/brazier models exist in that repo. These banquet props are missing from this pack; other CC0 GLB sources would be needed to fill them.

## Batch 2 — Food Kit additions (2026-12-03)

All 17 models below are from **Kenney Food Kit** (200 models), downloaded directly from kenney.nl:

- Source: https://kenney.nl/assets/food-kit
- License: **CC0 1.0** (public domain, no attribution required)
- Format: GLB (binary glTF), all files verified to start with the `glTF` magic bytes
- Each file well under 500 KB (largest: cake.glb at 72 KB)
- Note: Food Kit contains no candle/candelabra models — that gap remains open; Poly Pizza has a CC0 "Candlestick" by CreativeTrio as a future candidate.

| File | Content | Source name | Size (bytes) |
|---|---|---|---|
| bread-loaf.glb | Loaf of bread | bread.glb | 9,468 |
| baguette.glb | Baguette loaf | loaf-baguette.glb | 12,824 |
| cheese-wheel.glb | Cheese wheel | cheese.glb | 60,976 |
| roast-meat.glb | Cooked roast | meat-cooked.glb | 10,540 |
| roast-turkey.glb | Whole roast turkey | turkey.glb | 37,192 |
| apple.glb | Apple | apple.glb | 14,376 |
| grapes.glb | Bunch of grapes | grapes.glb | 58,992 |
| cake.glb | Layer cake | cake.glb | 72,884 |
| dinner-plate.glb | Dinner plate | plate-dinner.glb | 27,908 |
| soup-bowl.glb | Bowl of soup | bowl-soup.glb | 11,188 |
| wine-glass.glb | Wine glass | glass-wine.glb | 23,984 |
| wine-bottle-red.glb | Red wine bottle | wine-red.glb | 14,200 |
| wine-bottle-white.glb | White wine bottle | wine-white.glb | 13,524 |
| mug.glb | Mug | mug.glb | 20,236 |
| fork.glb | Fork | utensil-fork.glb | 4,816 |
| knife.glb | Knife | utensil-knife.glb | 3,492 |
| spoon.glb | Spoon | utensil-spoon.glb | 6,128 |

## Batch 3 — Candlestick (2026-12-03)

- File: candlestick.glb (1.29 MB, GLB with embedded 1024x1024 PNG texture)
- Source: "Candelabrum" by Marco Antonio Meireles Carvalho, from the game "Radya: Visions From The Past"
  - Page: https://opengameart.org/content/candelabrumfrom-my-game-radyavisions-from-the-past
  - Original files: Candelabrum.zip (OBJ/FBX/3DS + baked TGA textures)
- License: Public domain (CC0-equivalent, author's statement: "You can use it for free (public domain) in anything you want"). The author requests a courtesy credit (not a legal requirement): https://marcoantoniomeirelescarvalho.artstation.com/
- Conversion pipeline: OBJ -> GLB via trimesh; geometry normalized to 0.5 units tall (manifest scale 1.0); baked albedo texture downscaled 2048->1024 and pastel-adapted (desaturated + brightened + cream tint) to match the game's bright pastel art style.
- Poly Pizza note: the originally planned "Candlestick" by CreativeTrio (CC0, poly.pizza) could not be downloaded from this environment — poly.pizza is behind Cloudflare bot protection that blocks datacenter IPs, and its API requires an account key. The OpenGameArt CC0 candelabrum was used instead.
