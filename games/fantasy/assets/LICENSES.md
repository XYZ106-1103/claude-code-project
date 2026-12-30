# Third-party 3D assets

Every model in this folder is released under **CC0 1.0 Universal** (public
domain dedication, https://creativecommons.org/publicdomain/zero/1.0/). They
may be used, modified and redistributed (commercially too) without
attribution. The authors are still credited here.

The files were converted with `scripts/process-assets.mjs`: `.gltf` became
`.glb`, unused animation clips were removed and the data was pruned and
de-duplicated. Geometry, textures and the remaining animations are unchanged,
except for the nature props: they are drawn hundreds of times, so only two
simplified copies of each are shipped (`*_near.glb`, `*_far.glb`, made with
meshoptimizer).

## KayKit — Kay Lousberg (www.kaylousberg.com)

| File | Original | Source |
| --- | --- | --- |
| `characters/Knight.glb` | Adventurers / `Knight.glb` | [KayKit-Character-Pack-Adventures-1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) @ `672074b` |
| `characters/Barbarian.glb` | Adventurers / `Barbarian.glb` | same |
| `characters/Mage.glb` | Adventurers / `Mage.glb` | same |
| `characters/Rogue.glb` | Adventurers / `Rogue.glb` | same |
| `characters/Rogue_Hooded.glb` | Adventurers / `Rogue_Hooded.glb` | same |
| `monsters/Skeleton_Warrior.glb` | Skeletons / `Skeleton_Warrior.glb` | [KayKit-Character-Pack-Skeletons-1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0) @ `15b62b9` |
| `weapons/Skeleton_Blade.glb` | Skeletons / `Skeleton_Blade.gltf` | same |
| `weapons/Skeleton_Shield.glb` | Skeletons / `Skeleton_Shield_Large_A.gltf` | same |

License: each pack's `LICENSE.txt` reads "License: (Creative Commons Zero, CC0)".

## Quaternius (quaternius.com)

| File | Original | Pack |
| --- | --- | --- |
| `monsters/Slime.glb` | `Blob/glTF/GreenBlob.gltf` | Ultimate Monsters |
| `monsters/Goblin.glb` | `Big/glTF/Tribal.gltf` | Ultimate Monsters |
| `monsters/Orc.glb` | `Big/glTF/Orc.gltf` | Ultimate Monsters |
| `monsters/Yeti.glb` | `Big/glTF/Yeti.gltf` | Ultimate Monsters |
| `monsters/Demon.glb` | `Big/glTF/Demon.gltf` | Ultimate Monsters |
| `monsters/Dragon.glb` | `Flying/glTF/Dragon.gltf` | Ultimate Monsters |
| `monsters/Wolf.glb` | `animals_pack/Wolf.glb` | Ultimate Animated Animal Pack |
| `nature/CommonTree_1_*.glb`, `PineTree_1_*.glb`, `PineTree_Snow_1_*.glb`, `PalmTree_1_*.glb`, `CommonTree_Dead_1_*.glb`, `Cactus_1_*.glb` (simplified LODs), `Rock_1.glb` | `nature_pack/<name>.glb` | Ultimate Nature Pack |
| `village/House_1.glb` … `House_4.glb`, `Inn.glb`, `Blacksmith.glb`, `MarketStand_1.glb`, `Well.glb`, `Bench_1.glb` | `medieval_village_pack/<same name>.glb` | Medieval Village Pack |
| `weapons/Bow_Wooden.glb`, `weapons/Arrow.glb` | `medieval_weapons_pack/<same name>.glb` | Modular (Medieval) Weapons Pack |

Sources:

- Ultimate Monsters: the copy in [mika314/KitchenSink](https://github.com/mika314/KitchenSink)
  (`Assets/Ultimate Monsters/`, @ `ac3ac2a`). Its bundled `License.txt` states
  "CC0 1.0 Universal (CC0 1.0) Public Domain Dedication".
- All other Quaternius files: [trebeljahr/quaternius-showcase](https://github.com/trebeljahr/quaternius-showcase)
  (`public/glb/`, @ `c664c6f`). Its `LICENSES.md` lists each pack as CC0-1.0
  with the upstream pack page, for example
  https://quaternius.com/packs/ultimatenature.html,
  https://quaternius.com/packs/medievalvillage.html,
  https://quaternius.com/packs/medievalweapons.html and
  https://quaternius.com/packs/ultimateanimatedanimals.html.

The models were taken from these GitHub mirrors because the build
environment could not reach quaternius.com, kenney.nl, poly.pizza or
sketchfab.com directly. The files are the authors' originals.
