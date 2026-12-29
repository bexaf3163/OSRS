# Third-party materials

## Quest Helper

The quest stages (`src/data/authored/questStages.json`), the step state machines (`src/data/generated/questMachines.json`), the reference files
(`tests/fixtures/qh-steps.json`, `runelite-bridge/src/test/resources/qh-golden.json`) and the generators (`tools/qh-machines`) were derived from the sources of the
[Quest Helper](https://github.com/Zoinkwiz/quest-helper) RuneLite plugin: the order of steps, the conditions, the tiles and the highlights. The step texts were written and
checked by hand. The step tiles (`tests/fixtures/qh-steps.json`) are also bundled in the RuneLite plugin
(`qh-steps.json`): the arrow follows Quest Helper's own step when it is a ladder, a hole or a step our list has no line for.

```
BSD 2-Clause License

Copyright (c) 2020, Zoinkwiz
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Shortest Path

The ways between the surface, separate areas and dungeons, and the staircases and ladders between floors (`src/data/generated/portals.json`, bundled in the RuneLite
plugin as `portals.json`), were derived from the transport table (`src/main/resources/transports/transports.tsv`, commit `ede6ea3a`) of the
[Shortest Path](https://github.com/Skretzo/shortest-path) RuneLite plugin by Skretzo and contributors, by `scripts/data/build-portals.ts`: only the rows that change the
layer or the floor, with their tiles, object ids, menu words and requirements. The license of that repository, as published (its copyright line is a
placeholder):

```
BSD 2-Clause License

Copyright (c) <YEAR>, <COPYRIGHT HOLDER>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Cinzel and EB Garamond fonts

The desktop's Ledger design bundles subsets of Cinzel and EB Garamond in `src/ledger/fonts` (WOFF2, latin and latin-ext), so the app works offline. The RuneLite plugin bundles the same two fonts as variable TTFs in `runelite-bridge/src/main/resources/com/osrspath/bridge/fonts`, with their OFL texts beside them. Both are distributed under the SIL Open Font License 1.1, the same license as `public/fonts/OFL.txt`. Cinzel: Copyright 2020 The Cinzel Project Authors, source: https://github.com/NDISCOVER/Cinzel . EB Garamond: Copyright 2017 The EB Garamond Project Authors, source: https://github.com/octaviopardo/EBGaramond12 .

## Runtime libraries

The desktop app's interface uses React and React DOM (MIT License, Copyright (c) Meta Platforms, Inc. and affiliates, https://github.com/facebook/react) and draws its world map with Leaflet (BSD 2-Clause License, Copyright (c) 2010-2023 Volodymyr Agafonkin, Copyright (c) 2010-2011 CloudMade, https://github.com/Leaflet/Leaflet). Their full license texts ship inside their npm packages in `node_modules`.

## OSRS Wiki content and map tiles

Facts, page text the app shows, prices and the world map tiles come from the Old School RuneScape Wiki (https://oldschool.runescape.wiki), whose content is available under CC BY-NC-SA 3.0. Every data entry keeps the link to the Wiki page it came from.

## RuneLite skill icons

The skill icons in `public/skill-icons` are copied from RuneLite client 1.12.39.
Source: https://github.com/runelite/runelite/tree/master/runelite-client/src/main/resources/skill_icons
The RuneLite BSD 2-Clause notice is included in `public/skill-icons/LICENSE.txt`.

## Old School RuneScape item artwork

The bundled item icons in `public/item-icons` are copies of the image URLs already referenced by the item catalog, downloaded from https://oldschool.runescape.wiki/ . They display the same game items when the app is offline. The artwork belongs to Jagex; caching these files does not change ownership. `src/data/authored/iconAssets.json` records each source URL.

## Walking map

The walking bits in `src/data/generated/worldRouting.json` (can you step north, can you step east) are read from the map files of the installed game by `scripts/data/build-world-routing.py`. The map belongs to Jagex. No game artwork, model, name or animation is stored. The passages in that file (stiles, gates, bridges, ladders between cave floors, agility shortcuts with their level and time) are rows of the transport tables of [Skretzo/shortest-path](https://github.com/Skretzo/shortest-path/tree/ede6ea3ada70bd5b19c54fa6c69afe6836ed0524). Upstream repository license (retained verbatim):

```text
BSD 2-Clause License

Copyright (c) <YEAR>, <COPYRIGHT HOLDER>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```
