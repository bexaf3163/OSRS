"""Builds src/data/generated/worldRouting.json, the walking map of the whole surface.

Reads the map files of the installed game (RuneLite's cache, read only) and keeps 2 bits a tile: can you step
north, can you step east. No picture, name or model of the game is stored. The free passages (stiles, rope
bridges, the Shantay Pass) are the rows without a requirement in the transport table of Shortest Path
(Skretzo/shortest-path, BSD 2-Clause, the commit of build-portals.ts). Rows with one are kept apart as `gated`,
and so are the agility shortcuts above ground. A cave keeps its way over the surface for players without the level.
Run after a game update, with a network: npm run build-world-routing
"""
import base64
import json
import re
import zlib
from array import array
from collections import Counter
from pathlib import Path
from urllib.request import urlopen
from game_map import OBJECTS, UNDERLAY, blocked_ground, maps, objects, raw, revision, split

ROOT = Path(__file__).resolve().parents[2]
COMMIT = re.search(r"COMMIT = '(\w+)'", (ROOT / 'scripts/data/build-portals.ts').read_text(encoding='utf-8'))[1]


def table(name):
    url = f'https://raw.githubusercontent.com/Skretzo/shortest-path/{COMMIT}/src/main/resources/transports/{name}.tsv'
    with urlopen(url, timeout=30) as answer: return answer.read().decode('utf-8')


TRANSPORTS = table('transports')
# The columns of the shortcuts in the order of the other table: there the quest comes last, after the time it takes.
SHORTCUTS = '\n'.join('\t'.join(cells[:5] + cells[8:] + cells[5:8]) for cells in (row.split('\t') for row in table('agility_shortcuts').splitlines()))
# Everybody has level 1: the traps of Isafdar, the stepping stone to Juna.
FREE = '1 Agility'
QUESTS = json.loads((ROOT / 'src/data/authored/questStages.json').read_text(encoding='utf-8'))['quests']
# An upper floor of a cave lies this far east of the ground floor for each floor up.
LIFT = 4096

# Regions 16 to 61 from west to east; the surface from 32 to 65 from south to north, caves and separate areas up to 199.
WEST, EAST = 16, 62
SURFACE, BELOW = (32, 66), (66, 200)
# A closed room or yard is smaller, an island too: a wall is at most 2 tiles thick, water is wider.
ROOM, WALL = 400, 2
# A smaller patch that nothing joins has no place on it: roofs, the inside of a counter, the gap behind a furnace.
MIN_LAND = 6
# A region of the sea has this many open painted tiles of its 4,096, and a paint of the sea this many of them.
SEA, SEA_PAINT = 4000, 100
# Fewer painted tiles than this are shallows at a shore or under a pier, where people walk.
SHALLOWS = 200
# A longer passage is a ride (a boat, a cart), which the travel options price themselves. A guide you follow is a walk:
# Elkoy through the Gnome Maze (everybody who has a reason to go in has met him) and the Mountain Guide of Varlamore.
MAX_PASSAGE = 12
# Missing in the table: the stepping stone to the snail of A Shell of a Friend, west of fairy ring ALQ,
# and the door of the church of Arceuus, whose wall is 2 tiles thick.
MORE = {(3567, 3489, 3569, 3487), (3569, 3487, 3567, 3489), (1687, 3794, 1690, 3794), (1690, 3794, 1687, 3794)}

def pack(data):
    packed = zlib.compressobj(9, zlib.DEFLATED, -15)
    return base64.b64encode(packed.compress(bytes(data)) + packed.flush()).decode('ascii')


def directed(rows):
    """One row a passage. Slides and rope swings, which no row leads back through, end with a 1."""
    back = lambda r: any(max(abs(r[k] - q[(k + 2) % 4]) for k in range(4)) <= 3 for q in rows)
    return sorted({min(r, r[2:] + r[:2]) if back(r) else r + (1,) for r in rows})


def walkable(SOUTH, NORTH, level, bands, grounds, water):
    """The open steps of one floor, the land of each tile and the tiles of each land."""
    HEIGHT = (NORTH - SOUTH) * 64
    SIZE = (EAST - WEST) * 64 * HEIGHT
    known, block, north, east, wet = (bytearray(SIZE) for _ in range(5))


    def wall(x, y, side, door):
        """Sides: 0 west, 1 north, 2 east, 3 south. A door stays open."""
        if side == 0: x -= 1
        if side == 3: y -= 1
        if not door and 0 <= x * HEIGHT + y < SIZE:
            (north if side & 1 else east)[x * HEIGHT + y] = 1


    for rx in range(WEST, EAST):
        for ry in range(SOUTH, NORTH):
            group = rx << 8 | ry
            if group not in grounds: continue
            files, (ground, painted), bx, by = bands[group], grounds[group], (rx - WEST) * 64, (ry - SOUTH) * 64
            for tile in range(4096):
                at = (bx + (tile >> 6)) * HEIGHT + by + (tile & 63)
                known[at] = 1
                floor = min(3, level + (ground[1][tile] >> 1 & 1))
                # Upstairs a tile without paint is a hole.
                block[at] |= ground[floor][tile] & 1 or level > 0 and not painted[floor][tile]
                wet[at] = painted[floor][tile] in water
            for number, x, y, plane, shape, turn in objects(files[1]) if files.get(1) else ():
                if plane != level + (ground[1][x << 6 | y] >> 1 & 1): continue
                width, length, blocks, door = OBJECTS[number]
                x, y = bx + x, by + y
                if not blocks: continue
                if shape == 0: wall(x, y, turn, door)
                elif shape == 2:
                    wall(x, y, turn, door)
                    wall(x, y, turn + 1 & 3, door)
                elif 9 <= shape <= 21 and not (shape == 9 and door):
                    if turn & 1: width, length = length, width
                    for a in range(x, min(SIZE // HEIGHT, x + width)):
                        for c in range(y, min(HEIGHT, y + length)): block[a * HEIGHT + c] = 1
                elif shape == 22 and blocks == 1: block[x * HEIGHT + y] = 1

    for start in range(SIZE):
        if not wet[start] or block[start]: continue
        stretch, wet[start] = [start], 0
        for i in stretch:
            for j, shut in ((i + 1, north[i]), (i + HEIGHT, east[i]), (i - 1, north[i - 1]), (i - HEIGHT, east[i - HEIGHT])):
                if 0 <= j < SIZE and wet[j] and not block[j] and not shut:
                    wet[j] = 0
                    stretch.append(j)
        if len(stretch) >= SHALLOWS:
            for i in stretch: block[i] = 1

    free = bytearray(known[i] and not block[i] for i in range(SIZE))
    edges = bytearray(SIZE)
    for i in range(SIZE):
        if free[i]:
            edges[i] = (1 if i % HEIGHT < HEIGHT - 1 and free[i + 1] and not north[i] else 0) | (2 if i + HEIGHT < SIZE and free[i + HEIGHT] and not east[i] else 0)

    # The lands: tiny patches leave the map.
    land, lands = array('i', bytes(SIZE * 4)), [[]]
    for start in range(SIZE):
        if land[start] or not free[start]: continue
        land[start] = len(lands)
        tiles = [start]
        for i in tiles:
            for j, joined in ((i + 1, edges[i] & 1), (i + HEIGHT, edges[i] & 2), (i - 1, i and edges[i - 1] & 1), (i - HEIGHT, i >= HEIGHT and edges[i - HEIGHT] & 2)):
                if joined and not land[j]:
                    land[j] = len(lands)
                    tiles.append(j)
        lands.append(tiles)
    return edges, land, lands


def build(SOUTH, NORTH, surface):
    """The walking bits and passages of a band of regions."""
    HEIGHT = (NORTH - SOUTH) * 64
    SIZE = (EAST - WEST) * 64 * HEIGHT
    bands = {group: split(raw(5, group), maps[group]) for rx in range(WEST, EAST) for ry in range(SOUTH, NORTH) if (group := rx << 8 | ry) in maps}
    grounds = {group: blocked_ground(files[0]) for group, files in bands.items() if files.get(0)}
    # Ships sail on the sea, so its tiles are open. Its paints fill whole regions, which no land does.
    water = set()
    for ground, painted in grounds.values() if surface else ():
        paints = Counter(paint for paint, closed in zip(painted[0], ground[0]) if paint not in (0, UNDERLAY) and not closed & 1)
        if paints.total() >= SEA: water |= {paint for paint, tiles in paints.items() if tiles >= SEA_PAINT}
    if surface: print('paints of the sea', sorted(water))
    floors = [walkable(SOUTH, NORTH, level, bands, grounds, water) for level in range(1 if surface else 4)]

    def standing(x, y, level):
        """The open tile of a passage's end, or the one next to it."""
        if level >= len(floors): return None
        for dx, dy in ((0, 0), (0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            a, c = x + dx - WEST * 64, y + dy - SOUTH * 64
            if 0 <= a * HEIGHT + c < SIZE and 0 <= c < HEIGHT and floors[level][1][a * HEIGHT + c]:
                return x + dx + level * LIFT, y + dy
        return None

    links, gated, climbs, acts, table_rows = set(MORE) if surface else set(), set(), {}, {}, len(TRANSPORTS.splitlines())
    # Where people stand: an upper floor without them is a roof.
    stood = [standing(*line['at']) for quest in QUESTS.values() for stage in quest['stages'] for line in stage['do'] if line.get('at')]
    for line, row in enumerate((TRANSPORTS + '\n' + SHORTCUTS).splitlines()):
        cells = [c.strip() for c in row.split('\t')] + [''] * 8
        ends = [re.fullmatch(r'(\d+) (\d+) (\d)', c) for c in cells[:2]]
        if row.startswith('#') or not all(ends): continue
        (ax, ay, ap), (bx, by, bp) = (map(int, m.groups()) for m in ends)
        a, b = standing(ax, ay, ap), standing(bx, by, bp)
        stood += [a, b]
        # Ladders and tunnels between two caves lead as far as they like.
        if surface and max(abs(ax - bx), abs(ay - by)) > MAX_PASSAGE and not cells[2].startswith('Follow '): continue
        if not a or not b or a == b: continue
        locked, level = any(cell not in ('', FREE) for cell in cells[3:8]), re.fullmatch(r'(\d+) Agility', cells[3])
        if level and cells[3] != FREE and not any(cells[4:8]):
            # Two steps a tick at a run. Without a time it is a jump.
            climbs[a + b] = int(level[1]), 2 * int(cells[8] or 3)
        # The game's words for it and the object: "Climb-over Stile 7527".
        if re.search(r' \d+$', cells[2]): acts.setdefault(cells[2], set()).add(a)
        # A cave keeps its way over the surface for players without the level of a shortcut.
        if surface or cells[3] == FREE or line < table_rows: (gated if locked and 'Elkoy' not in cells[2] else links).add(a + b)

    def number(x, y):
        level, x = divmod(x, LIFT)
        return level, floors[level][1][(x - WEST * 64) * HEIGHT + y - SOUTH * 64]

    def unseen_door(level, n, tiles):
        """Opens the thinnest wall between a closed room and the largest land around it."""
        edges, land, lands = floors[level]
        best = None
        for i in tiles:
            for step in (1, -1, HEIGHT, -HEIGHT):
                for far in range(1, WALL + 1):
                    j = i + step * far
                    if 0 <= j < SIZE and land[j] not in (0, n) and len(lands[land[j]]) > len(tiles):
                        best = max(best or (0,), (len(lands[land[j]]), -far, i, step))
        if not best: return False
        _, far, i, step = best
        for k in range(-far):
            at = i + step * k + min(step, 0)
            edges[at] |= 1 if abs(step) == 1 else 2
        return True

    joined = {number(*end) for ax, ay, bx, by in links | gated for end in ((ax, ay), (bx, by))}
    used = joined | {number(*end) for end in stood if end}
    regions, bits = [], bytearray()
    for level, (edges, land, lands) in enumerate(floors):
        joined |= {(level, n) for n, tiles in enumerate(lands) if 0 < len(tiles) < ROOM and (level, n) not in joined and unseen_door(level, n, tiles)}
        for n, tiles in enumerate(lands):
            if (level, n) not in used if level else len(tiles) < MIN_LAND and (level, n) not in joined:
                for i in tiles: edges[i] = 0
        for rx in range(WEST, EAST):
            for ry in range(SOUTH, NORTH):
                out = bytearray(1024)
                for tile in range(4096):
                    out[tile >> 2] |= edges[((rx - WEST) * 64 + (tile & 63)) * HEIGHT + (ry - SOUTH) * 64 + (tile >> 6)] << (tile & 3) * 2
                if any(out):
                    regions.append(rx + level * (LIFT >> 6) << 8 | ry)
                    bits += out
    print(f'{len(regions)} regions, {len(links)} passages, {len(gated)} with a requirement, {len(climbs)} shortcuts')
    return {'regions': regions, 'links': directed(links), 'gated': directed(gated), 'climbs': sorted(ends + cost for ends, cost in climbs.items()),
            'acts': {act: [n for start in sorted(starts) for n in start] for act, starts in sorted(acts.items())}, 'bits': pack(bits)}


out = {'source': {'game': 'Map files of the installed game, two walking bits a tile', 'revision': str(revision),
                  'passages': 'Skretzo/shortest-path transports.tsv (BSD 2-Clause)'},
       'coverage': f'Ground floor of the surface and, in `below`, every floor of the caves and separate areas, an upper one {LIFT} tiles east for each floor up; doors count as open; passages with a requirement are listed apart, instances are left out',
       **build(*SURFACE, True), 'below': build(*BELOW, False)}
target = ROOT / 'src/data/generated/worldRouting.json'
# The monsters come from the Wiki (npm run build-hostiles).
old = json.loads(target.read_text(encoding='utf-8'))
out['source']['monsters'], out['hostiles'] = old['source']['monsters'], old['hostiles']
target.write_text(json.dumps(out, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
print(f'{target.stat().st_size // 1024} KB, map revision {revision}')
