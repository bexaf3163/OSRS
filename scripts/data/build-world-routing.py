"""Builds src/data/generated/worldRouting.json, the walking map of the whole surface.

Reads the map files of the installed game (RuneLite's cache, read only) and keeps 2 bits a tile: can you step
north, can you step east. No picture, name or model of the game is stored. The free passages (stiles, rope
bridges, the Shantay Pass) are the rows without a requirement in the transport table of Shortest Path
(Skretzo/shortest-path, BSD 2-Clause, the commit of build-portals.ts). Rows with one are kept apart as `gated`.
Run after a game update: npm run build-world-routing -- --transports <transports.tsv>
"""
import argparse
import base64
import bz2
import gzip
import json
import re
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument('--cache', type=Path, default=Path.home() / '.runelite/jagexcache/oldschool/LIVE')
parser.add_argument('--transports', type=Path, required=True)
args = parser.parse_args()

# Regions 16 to 61 from west to east; the surface from 32 to 65 from south to north, caves and separate areas up to 199.
WEST, EAST = 16, 62
SURFACE, BELOW = (32, 66), (66, 200)
# A closed room or yard is smaller, an island too: a wall is at most 2 tiles thick, water is wider.
ROOM, WALL = 400, 2
# A smaller patch that nothing joins has no place on it: roofs, the inside of a counter.
MIN_LAND = 2
# A longer passage is a ride (a boat, a cart), which the travel options price themselves. A guide you follow is a walk:
# Elkoy through the Gnome Maze (everybody who has a reason to go in has met him) and the Mountain Guide of Varlamore.
MAX_PASSAGE = 12

DATA = (args.cache / 'main_file_cache.dat2').open('rb')


def raw(index, group):
    with (args.cache / f'main_file_cache.idx{index}').open('rb') as f:
        f.seek(group * 6)
        entry = f.read(6)
    size, sector, out = int.from_bytes(entry[:3], 'big'), int.from_bytes(entry[3:6], 'big'), b''
    head = 10 if group > 65535 else 8
    while len(out) < size:
        DATA.seek(sector * 520)
        block = DATA.read(520)
        sector = int.from_bytes(block[head - 4:head - 1], 'big')
        out += block[head:head + min(520 - head, size - len(out))]
    kind, length = out[0], struct.unpack('>I', out[1:5])[0]
    if kind == 0:
        return out[5:5 + length]
    return gzip.decompress(out[9:9 + length]) if kind == 2 else bz2.decompress(b'BZh1' + out[9:9 + length])


def table(index):
    """The files of each group of an index, and the revision."""
    b = raw(255, index)
    p, revision = 1, 0
    if b[0] >= 6:
        revision, p = struct.unpack('>I', b[1:5])[0], 5
    flags = b[p]
    p += 1

    def big():
        nonlocal p
        if b[0] >= 7 and b[p] & 0x80:
            p += 4
            return struct.unpack('>I', b[p - 4:p])[0] & 0x7fffffff
        p += 2
        return struct.unpack('>H', b[p - 2:p])[0]
    ids, a = [], 0
    for _ in range(big()):
        a += big()
        ids.append(a)
    p += len(ids) * ((4 if flags & 1 else 0) + 4 + (4 if flags & 8 else 0) + (64 if flags & 2 else 0) + (8 if flags & 4 else 0) + 4)
    counts, files = [big() for _ in ids], {}
    for group, count in zip(ids, counts):
        a, files[group] = 0, []
        for _ in range(count):
            a += big()
            files[group].append(a)
    return files, revision


def split(data, files):
    if len(files) == 1:
        return {files[0]: data}
    n, chunks = len(files), data[-1]
    at, sizes, out = len(data) - 1 - chunks * n * 4, [], [b''] * n
    for c in range(chunks):
        a = 0
        for i in range(n):
            a += struct.unpack('>i', data[at:at + 4])[0]
            at += 4
            sizes.append((i, a))
    at = 0
    for i, size in sizes:
        out[i] += data[at:at + size]
        at += size
    return dict(zip(files, out))


ONE, TWO = {19, 28, 29, 39, 69, 75, 81, 95, 96}, {24, 60, 61, 65, 66, 67, 68, 70, 71, 72, 82}
NONE = {18, 21, 22, 23, 62, 64, 73, 74, 89, 90, 91, 94}


def definition(b):
    """Width, length, how it blocks (0 no, 1 floor too, 2 yes) and whether it is a door, of one object."""
    width, length, blocks, first, p = 1, 1, 2, None, 0

    def text():
        nonlocal p
        end = b.index(0, p)
        p, start = end + 1, p
        return b[start:end]
    while b[p]:
        op = b[p]
        p += 1
        if op in ONE: p += 1
        elif op in TWO: p += 2
        elif op in NONE: pass
        elif op == 1: p += 1 + 3 * b[p]
        elif op == 2: text()
        elif op == 5: p += 1 + 2 * b[p]
        elif op == 6: p += 1 + 5 * b[p]
        elif op == 7: p += 1 + 4 * b[p]
        elif op == 14: width, p = b[p], p + 1
        elif op == 15: length, p = b[p], p + 1
        elif op == 17: blocks = 0
        elif op == 27: blocks = 1
        elif op == 30: first = text()
        elif 31 <= op <= 34: text()
        elif op in (40, 41): p += 1 + 4 * b[p]
        elif op in (77, 92, 97, 98):
            wide = 3 if op > 92 else 2
            p += 4 + (wide if op in (92, 98) else 0)
            p += 1 + wide * (b[p] + 1)
        elif op == 78: p += 4
        elif op == 79:
            p += 6
            p += 1 + 2 * b[p]
        elif op == 93: p += 6
        elif op in (100, 101, 102):
            p += {100: 3, 101: 13, 102: 15}[op]
            text()
        elif op == 249:
            count, p = b[p], p + 1
            for _ in range(count):
                kind, p = b[p], p + 4
                if kind: text()
                else: p += 4
        else: raise SystemExit(f'Unknown object field {op}: the game changed its format')
    if p != len(b) - 1:
        raise SystemExit('An object was not read to its end: the game changed its format')
    # Every blade cuts a spider web (the Varrock Sewers): it stops nobody.
    return width, length, 0 if first == b'Slash' else blocks, first == b'Open'


def blocked_ground(b):
    """The tile settings of 4 floors: bit 1 blocks, bit 2 on floor 1 marks a bridge."""
    out, p = [bytearray(4096) for _ in range(4)], 0
    for floor in out:
        for tile in range(4096):
            while True:
                a = b[p] << 8 | b[p + 1]
                p += 2
                if a == 0: break
                if a == 1:
                    p += 1
                    break
                if a <= 49: p += 2
                elif a <= 81: floor[tile] = a - 49
    return out


def objects(b):
    p = 0

    def small():
        nonlocal p
        if b[p] < 128:
            p += 1
            return b[p - 1]
        p += 2
        return (b[p - 2] << 8 | b[p - 1]) - 32768

    def big():
        total, v = 0, small()
        while v == 32767: total, v = total + v, small()
        return total + v
    number = -1
    while step := big():
        number, at = number + step, 0
        while move := small():
            at += move - 1
            a, p = b[p], p + 1
            yield number, at >> 6 & 63, at & 63, at >> 12, a >> 2, a & 3


config, _ = table(2)
OBJECTS = {i: definition(b) for i, b in split(raw(2, 6), config[6]).items() if b}
maps, revision = table(5)
def pack(data):
    packed = zlib.compressobj(9, zlib.DEFLATED, -15)
    return base64.b64encode(packed.compress(bytes(data)) + packed.flush()).decode('ascii')


def directed(rows):
    """One row a passage. Slides and rope swings, which no row leads back through, end with a 1."""
    back = lambda r: any(max(abs(r[k] - q[(k + 2) % 4]) for k in range(4)) <= 3 for q in rows)
    return sorted({min(r, r[2:] + r[:2]) if back(r) else r + (1,) for r in rows})


def build(SOUTH, NORTH, surface):
    """The walking bits and passages of a band of regions."""
    HEIGHT = (NORTH - SOUTH) * 64
    SIZE = (EAST - WEST) * 64 * HEIGHT
    known, block, north, east = (bytearray(SIZE) for _ in range(4))


    def wall(x, y, side, door):
        """Sides: 0 west, 1 north, 2 east, 3 south. A door stays open."""
        if side == 0: x -= 1
        if side == 3: y -= 1
        if not door and 0 <= x * HEIGHT + y < SIZE:
            (north if side & 1 else east)[x * HEIGHT + y] = 1


    for rx in range(WEST, EAST):
        for ry in range(SOUTH, NORTH):
            group = rx << 8 | ry
            if group not in maps: continue
            files = split(raw(5, group), maps[group])
            if not files.get(0): continue
            ground, bx, by = blocked_ground(files[0]), (rx - WEST) * 64, (ry - SOUTH) * 64
            for tile in range(4096):
                at = (bx + (tile >> 6)) * HEIGHT + by + (tile & 63)
                known[at] = 1
                block[at] |= (ground[1] if ground[1][tile] & 2 else ground[0])[tile] & 1
            for number, x, y, plane, shape, turn in objects(files[1]) if files.get(1) else ():
                if plane != (1 if ground[1][x << 6 | y] & 2 else 0): continue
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

    free = bytearray(known[i] and not block[i] for i in range(SIZE))
    edges = bytearray(SIZE)
    for i in range(SIZE):
        if free[i]:
            edges[i] = (1 if i % HEIGHT < HEIGHT - 1 and free[i + 1] and not north[i] else 0) | (2 if i + HEIGHT < SIZE and free[i + HEIGHT] and not east[i] else 0)

    # The lands: the sea (ships sail on it) and tiny patches leave the map.
    land, lands = [0] * SIZE, [[]]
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
    sea = max(range(1, len(lands)), key=lambda n: len(lands[n])) if surface else -1


    def standing(x, y):
        """The open tile of a passage's end, or the one next to it."""
        for dx, dy in ((0, 0), (0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            a, c = x + dx - WEST * 64, y + dy - SOUTH * 64
            if 0 <= a * HEIGHT + c < SIZE and 0 <= c < HEIGHT and land[a * HEIGHT + c] not in (0, sea):
                return x + dx, y + dy
        return None


    links, gated = set(), set()
    for row in args.transports.read_text(encoding='utf-8').splitlines():
        cells = [c.strip() for c in row.split('\t')] + [''] * 8
        ends = [re.fullmatch(r'(\d+) (\d+) 0', c) for c in cells[:2]]
        if row.startswith('#') or not all(ends): continue
        (ax, ay), (bx, by) = ((int(m[1]), int(m[2])) for m in ends)
        if any(not SOUTH * 64 <= y < NORTH * 64 for y in (ay, by)): continue
        # Ladders and tunnels between two caves lead as far as they like.
        if surface and max(abs(ax - bx), abs(ay - by)) > MAX_PASSAGE and not cells[2].startswith('Follow '): continue
        a, b = standing(ax, ay), standing(bx, by)
        if a and b and a != b: (gated if any(cells[3:8]) and 'Elkoy' not in cells[2] else links).add(a + b)


    def number(x, y):
        return land[(x - WEST * 64) * HEIGHT + y - SOUTH * 64]


    def unseen_door(n, tiles):
        """Opens the thinnest wall between a closed room and the largest land around it."""
        best = None
        for i in tiles:
            for step in (1, -1, HEIGHT, -HEIGHT):
                for far in range(1, WALL + 1):
                    j = i + step * far
                    if 0 <= j < SIZE and land[j] not in (0, n, sea) and len(lands[land[j]]) > len(tiles):
                        best = max(best or (0,), (len(lands[land[j]]), -far, i, step))
        if not best: return False
        _, far, i, step = best
        for k in range(-far):
            at = i + step * k + min(step, 0)
            edges[at] |= 1 if abs(step) == 1 else 2
        return True


    joined = {n for ax, ay, bx, by in links | gated for n in (number(ax, ay), number(bx, by))}
    joined |= {n for n, tiles in enumerate(lands) if n != sea and 0 < len(tiles) < ROOM and n not in joined and unseen_door(n, tiles)}
    for n, tiles in enumerate(lands):
        if n == sea or (len(tiles) < MIN_LAND and n not in joined):
            for i in tiles: edges[i] = 0

    regions, bits = [], bytearray()
    for rx in range(WEST, EAST):
        for ry in range(SOUTH, NORTH):
            out = bytearray(1024)
            for tile in range(4096):
                out[tile >> 2] |= edges[((rx - WEST) * 64 + (tile & 63)) * HEIGHT + (ry - SOUTH) * 64 + (tile >> 6)] << (tile & 3) * 2
            if any(out):
                regions.append(rx << 8 | ry)
                bits += out
    print(f'{len(regions)} regions, {len(links)} passages, {len(gated)} with a requirement')
    return {'regions': regions, 'links': directed(links), 'gated': directed(gated), 'bits': pack(bits)}


out = {'source': {'game': 'Map files of the installed game, two walking bits a tile', 'revision': str(revision),
                  'passages': 'Skretzo/shortest-path transports.tsv (BSD 2-Clause)'},
       'coverage': 'Ground floor of the surface and, in `below`, of the caves and separate areas; doors count as open; passages with a requirement are listed apart, instances are left out',
       **build(*SURFACE, True), 'below': build(*BELOW, False)}
target = ROOT / 'src/data/generated/worldRouting.json'
target.write_text(json.dumps(out, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
print(f'{target.stat().st_size // 1024} KB, map revision {revision}')
