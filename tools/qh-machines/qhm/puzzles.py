"""The puzzle windows of quests, as texts for the plugin's Puzzle.java. The numbers are those of Quest Helper's solvers."""


def turns(faults, own=None, others=()):
    """Rules of one piece: select it, let go of the others, then the button of its first fault."""
    for fault, button in faults:
        if own:
            yield f'{fault} {own[0]}=0 > {own[1]}'
        for var, select in others:
            yield f'{fault} {var}=1 > {select}'
        yield f'{fault} > {button}'


def moved(axis, piece, goal, less, more):
    """A piece counts as placed within 4 of its goal; a click moves it by 5."""
    return [(f'{axis}{piece}<{goal - 4}', less), (f'{axis}{piece}>{goal + 4}', more)]


def slug():
    """The Slug Menace: 3 fragments, the last 2 beside the first."""
    select = [('b12155', '462.13.3'), ('b12157', '462.14.3'), ('b12159', '462.15.3')]
    for i in range(3):
        x, y, z, r = (876 + 4 * i + n for n in range(4))
        faults = [(f'p{z}!1', '462.8'), (f'p{r}!1', '462.3')]
        if i:
            faults += [(f'p{x}-p876<-2', '462.5'), (f'p{x}-p876>2', '462.6'), (f'p{y}-p877>2', '462.4'), (f'p{y}-p877<-2', '462.7')]
        yield from turns(faults, select[i], select[:i] + select[i + 1:])


def schematics():
    """Between a Rock...: the 3 schematics laid over the first."""
    select = [('p261', '114.24'), ('p262', '114.25'), ('p263', '114.26')]
    for i, (piece, x, y, turn) in enumerate([('113.11', 240, 170, 1856), ('113.6', 235, 170, 1860), ('113.8', 235, 175, 1864)]):
        faults = [(f'a{piece}!{turn}', '114.30'), *moved('x', piece, x, '114.32', '114.33'), *moved('y', piece, y, '114.34', '114.31')]
        yield from turns(faults, select[i], select[:i] + select[i + 1:])


def pressure():
    """Tower of Life: a ball plugs the hole of each of 4 pipes, then water fills it. Two levers choose the pipe."""
    for level, solved, lever, side, left, past in [(3351, 3347, 'b3356!0', '510.136', 128, 0), (3352, 3348, 'b3356!1', '510.136', 130, 0),
                                                   (3353, 3349, 'b3357!0', '510.141', 132, 3), (3355, 3350, 'b3357!1', '510.141', 134, 4)]:
        yield f'b{level}!5 {lever} > {side}'
        yield f'b{level}!5 b{solved}!1{f" b{level}>{past - 1}" if past else ""} > 510.{left}'
        yield f'b{level}!5 > 510.{left + 1}'


def pipes():
    """Tower of Life: the selected pipe goes to its place first, then the next one out of place is selected."""
    pieces = [('511.9', 159, 69, 22547, 3343), ('511.10', 83, 80, 22531, 3341), ('511.11', 256, 60, 22555, 3344),
              ('511.12', 237, 155, 22562, 3345), ('511.13', 126, 64, 22539, 3342)]
    faults = {p[0]: [(f'm{p[0]}!{p[3]}', '511.15'), *moved('x', p[0], p[1], '511.19', '511.17'), *moved('y', p[0], p[2], '511.23', '511.21')] for p in pieces}
    for piece, _, _, _, selected in pieces:
        for fault, button in faults[piece]:
            yield f'b{selected}=1 {fault} > {button}'
    for piece in faults:
        for fault, _ in faults[piece]:
            yield f'{fault} > {piece}'


def cage():
    """Tower of Life: 3 bars on each of 4 sides, flat or upright, with a size."""
    sides = [(5, [(7, 1, 2, 22469), (8, 1, 2, 22472), (9, 0, 2, 22475)]), (10, [(12, 0, 2, 22480), (13, 1, 3, 22483), (14, 1, 2, 22486)]),
             (15, [(17, 0, 2, 22491), (18, 0, 4, 22494), (19, 1, 2, 22497)]), (20, [(22, 1, 4, 22502), (23, 0, 2, 22505), (24, 0, 3, 22508)])]
    for side, bars in sides:
        for bar, flat, size, model in bars:
            open_bar = f'v509.{side}=1 m509.{bar}!{model}'
            yield f'{open_bar} v509.{38 if flat else 40}=0 > 509.{41 if flat else 44}'
            yield f'{open_bar} t509.56>{size} > 509.49'
            yield f'{open_bar} t509.56<{size} > 509.52'
            yield f'{open_bar} > 509.32'
        yield f'v509.{side}=1 > 509.29'


EGG = '''57106,194,121 57109,217,27 57111,260,22 57107,250,41 57123,175,58 57125,198,60 57118,288,71 57104,231,71 57127,231,99
57115,257,113 57122,273,115 57116,306,119 57103,243,149 57120,309,160 57114,269,177 57102,297,217 57124,252,213 57126,244,255
57112,199,248 57121,222,199 57119,187,210 57105,149,179 57108,209,160 57101,165,141 57110,157,103 57117,196,105'''


def lock():
    """King's Ransom: each tumbler goes to its height, then the lock is tried."""
    for i in range(4):
        height = f'b{3901 + i}-b{3894 + i}'
        yield f'{height}!0 b3905!{i + 1} > 588.{20 + i}'
        yield f'{height}>0 > 588.13'
        yield f'{height}<0 > 588.12'
    yield 'b3901-b3894=0 > 588.14'


def emotes():
    """Cold War: the 3 emotes of the bird hide, one after the other."""
    for i in range(3):
        for emote in range(1, 9):
            yield f'b3307={i} b{3300 + i}={emote} > 223.{8 + emote}'


def skulls():
    """Olaf's Quest: the 4 pieces of the picture wall, then its button."""
    right, bottom, left, top = 'b3541', 'b3542', 'b3543', 'b3544'
    yield f'{right}!4 > 253.14'
    yield f'{bottom}=2 {top}=2 {left}=2 > 253.15'
    yield f'{bottom}=3 {top}=3 {left}=2 > 253.13'
    yield f'{bottom}=3 {top}=4 {left}=3 > 253.16'
    yield f'{bottom}!4 > 253.15'
    yield f'{top}!4 > 253.13'
    yield f'{left}!4 > 253.16'
    yield f'{right}=4 > 253.17'


# Dragon Slayer II's map: the varbits of each tile's number and turn.
MAP_TILES = [6156, 6168, 6159, 6178, -1, 6203, 6173, 6167, 6158, 6169, 6208, 6199,
             6204, 6174, 6183, 6176, 6162, -1, -1, 6179, -1, 6180, 6182, 6175,
             6184, 6170, 6209, 6190, 6191, 6216, -1, 6217, 6198, 6171, 6200, 6211]
MAP_TURNS = [6166, 6172, 6177, 6181, -1, 6197, 6201, 6202, 6160, 6161, 6163, 6164,
             6165, 6205, 6206, 6207, 6185, -1, -1, 6186, -1, 6187, 6188, 6189,
             6210, 6212, 6213, 6214, 6215, 6192, -1, 6193, 6194, 6195, 6196, 6218]


def rules(lines):
    return 'rules ' + '; '.join(lines)


GOLD_DOOR = 'grid 420 147.4 ' + '1' * 25 + ' 5'
PUZZLES = {
    ("Icthlarin's Little Helper", 'solveDoorPuzzle'): GOLD_DOOR,
    ("Icthlarin's Little Helper", 'solvePuzzleAgain'): GOLD_DOOR,
    ('The Forsaken Tower', 'doPowerPuzzle'): 'grid 7811 624.2.0 001041304301034331142022232001344012',
    ('The Slug Menace', 'solvePuzzle'): rules(slug()),
    ('Between a Rock...', 'assembleSchematic'): rules(schematics()),
    ('Tower of Life', 'solvePressureMachinePuzzle'): rules(pressure()),
    ('Tower of Life', 'solvePipeMachinePuzzle'): rules(pipes()),
    ('Tower of Life', 'solveCagePuzzle'): rules(cage()),
    ("King's Ransom", 'solvePuzzle'): rules(lock()),
    ('Dragon Slayer II', 'solveMap'): f"swap {','.join(map(str, MAP_TILES))} {','.join(map(str, MAP_TURNS))} 305.2.0",
    ('Desert Treasure II - The Fallen Empire', 'solveGolemPuzzle'): 'drag 15165 16,10,27,33,52,5,62,47 838.32.0 838.4',
    ('Cold War', 'emoteAtPenguin'): rules(emotes()),
    ('Cold War', 'emoteAtPenguinInLumbridge'): rules(emotes()),
    ('Cold War', 'emoteAtPenguinOutpost'): rules(emotes()),
    ("Olaf's Quest", 'doPuzzle'): rules(skulls()),
    ('Sins of the Father', 'doDoorPuzzle'): 'sums 665.19 665.26 665.32.0',
    ('Scrambled!', 'puzzleSolver'): 'jigsaw 922.0 922.7 ' + ' '.join(EGG.split()),
}
