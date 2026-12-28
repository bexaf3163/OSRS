"""The map files of the installed game: RuneLite's cache, read only. Another folder: the variable OSRS_CACHE."""
import bz2
import gzip
import os
import struct
from pathlib import Path

CACHE = Path(os.environ.get('OSRS_CACHE', Path.home() / '.runelite/jagexcache/oldschool/LIVE'))

DATA = (CACHE / 'main_file_cache.dat2').open('rb')


def raw(index, group):
    with (CACHE / f'main_file_cache.idx{index}').open('rb') as f:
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


UNDERLAY = 65535


def blocked_ground(b):
    """The tiles of 4 floors: bit 1 blocks, bit 2 on floor 1 marks a bridge. And the paint of each: 0 for no floor, UNDERLAY for plain ground."""
    out, painted, p = [bytearray(4096) for _ in range(4)], [[0] * 4096 for _ in range(4)], 0
    for floor, paint in zip(out, painted):
        for tile in range(4096):
            while True:
                a = b[p] << 8 | b[p + 1]
                p += 2
                if a == 0: break
                if a == 1:
                    p += 1
                    break
                if a <= 49:
                    paint[tile] = b[p] << 8 | b[p + 1] or paint[tile]
                    p += 2
                elif a <= 81: floor[tile] = a - 49
                else: paint[tile] = paint[tile] or UNDERLAY
    return out, painted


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
