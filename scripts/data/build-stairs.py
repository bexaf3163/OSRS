"""Writes `stairs` into src/data/generated/portals.json: for each place on an upper floor the rows of `floors` that lead up into its own room.

It walks the rooms of the upper floors on the map files of the installed game (game_map.py). Merlin's room in Camelot has another
staircase than the one nearest to him. Run after a game update or a change of the portals or the quest places: npm run build-stairs
"""
import json
import math
from pathlib import Path
from game_map import OBJECTS, blocked_ground, maps, objects, raw, split

DATA = Path(__file__).resolve().parents[2] / 'src/data'
# A larger floor is a whole cave: its stairs are found all the same.
LARGEST = 4000
# A flight of the same building comes out this near the place.
BUILDING = 120
read = lambda name: json.loads((DATA / name).read_text(encoding='utf-8'))

closed, floor = set(), set()
north, east = set(), set()
loaded = set()


def load(group):
    """The floor tiles, the furniture and the walls of one region, all 4 floors."""
    if group in loaded or group not in maps: return
    loaded.add(group)
    files = split(raw(5, group), maps[group])
    if not files.get(0): return
    (ground, painted), bx, by = blocked_ground(files[0]), (group >> 8) * 64, (group & 255) * 64
    # Under a bridge everything lies one floor lower.
    lower = lambda tile: 1 if ground[1][tile] & 2 else 0
    for plane in range(4):
        for tile in range(4096):
            at = (bx + (tile >> 6), by + (tile & 63), plane - lower(tile))
            if painted[plane][tile]: floor.add(at)
            if ground[plane][tile] & 1: closed.add(at)
    for number, x, y, plane, shape, turn in objects(files[1]) if files.get(1) else ():
        plane, (width, length, blocks, door) = plane - lower(x << 6 | y), OBJECTS[number]
        x, y = bx + x, by + y
        if not blocks: continue
        if shape in (0, 2) and not door:
            for side in (turn, turn + 1 & 3)[:1 + shape // 2]:
                (north if side & 1 else east).add((x - (side == 0), y - (side == 3), plane))
        elif 9 <= shape <= 21 and not (shape == 9 and door):
            if turn & 1: width, length = length, width
            closed.update((a, c, plane) for a in range(x, x + width) for c in range(y, y + length))
        elif shape == 22 and blocks == 1: closed.add((x, y, plane))


def free(at):
    load(at[0] >> 6 << 8 | at[1] >> 6)
    return at in floor and at not in closed


def room(x, y, plane):
    """The tiles one can walk to from a place, on its own floor."""
    near = sorted((max(abs(a), abs(c)), a, c) for a in range(-3, 4) for c in range(-3, 4))
    start = next(((x + a, y + c, plane) for _, a, c in near if free((x + a, y + c, plane))), None)
    tiles = [start] if start else []
    seen = set(tiles)
    for a, c, p in tiles:
        for to, wall in (((a, c + 1, p), (a, c, p) in north), ((a, c - 1, p), (a, c - 1, p) in north),
                         ((a + 1, c, p), (a, c, p) in east), ((a - 1, c, p), (a - 1, c, p) in east)):
            if not wall and to not in seen and len(tiles) < LARGEST and free(to):
                seen.add(to)
                tiles.append(to)
    return seen


portals = read('generated/portals.json')
layer = lambda y: 2 if y > 6400 else 1 if y >= 4200 else 0
rooms = {}


def flights(x, y, plane):
    """The rows from every floor below that lead into the room, over the rooms between."""
    wanted, out = [(x, y, plane)], set()
    for top in range(plane, 0, -1):
        inside = set().union(*(rooms.setdefault(at, room(*at)) for at in wanted))
        up = [(row, r) for row, r in enumerate(portals['floors'])
              if r[5] == top > r[2] and layer(r[1]) == layer(y) and math.hypot(r[3] - x, r[4] - y) < BUILDING
              and any((r[3] + a, r[4] + c, top) in inside for a in (-1, 0, 1) for c in (-1, 0, 1))]
        out.update(row for row, _ in up)
        wanted = [tuple(r[:3]) for _, r in up if r[2] == top - 1]
    return sorted(out)


places = {tuple(line['at']) for quest in read('authored/questStages.json')['quests'].values()
          for stage in quest['stages'] for line in stage['do'] if line.get('at')}
places |= {(p['x'], p['y'], p['plane']) for step in read('authored/steps.json') if (p := step.get('mapLocation'))}
places |= {(p['x'], p['y'], p['plane']) for p in read('generated/majorLocations.json')['locations'].values()}
stairs = {','.join(map(str, at)): rows for at in sorted(places) if at[2] and (rows := flights(*at))}
portals['stairs'] = stairs
text = json.dumps(portals, ensure_ascii=False, separators=(',', ':')).replace('],[', '],\n[')
(DATA / 'generated/portals.json').write_text(text + '\n', encoding='utf-8', newline='\n')
print(f'{len(stairs)} places on upper floors have their staircases')
