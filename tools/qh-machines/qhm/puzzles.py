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


def runs(values):
    """(first, last, value) for each run of equal values."""
    first = 0
    for i in range(1, len(values) + 1):
        if i == len(values) or values[i] != values[first]:
            yield first, i - 1, values[first]
            first = i


def between(var, first, last):
    return f'{var}={first}' if first == last else f'{var}>{first - 1} {var}<{last + 1}'


def lock_dials(*answer, size=10):
    """A combination lock: each dial turns the short way to its value, then the lock is tried."""
    for i, goal in enumerate(answer):
        turn = [0 if v == goal else 3 if (v - goal) % size < (goal - v) % size else 4 for v in range(size)]
        for first, last, button in runs(turn):
            if button:
                yield f'{between(f"c{1113 + i}", first, last)} > 809.4.{button + 7 * i}'
    yield 'v809.4=1 > 809.5'


def lock_arrows(*order):
    """A lock with 4 arrows (0 up, 1 right, 2 down, 3 left): a wrong one is taken back first."""
    entered = 0
    for i, arrow in enumerate(order):
        yield f'c1120={i} c1119={entered} > 810.{(6, 9, 7, 8)[arrow]}'
        entered += arrow * 4 ** i
    yield f'c1120={len(order)} c1119={entered} > 810.15'
    yield 'c1120>0 > 810.14'


def letters(code, first, turns, enter, when=''):
    """An old lock of 4 letters that all start at A: left goes back, right goes on. first is the first letter's text, turns the (left, right) buttons."""
    window = first.split('.')[0]
    texts = [f't{window}.{int(first.split(".")[1]) + i}' for i in range(4)]
    goal = [ord(c) - 64 for c in code]
    for text, letter, (left, right) in zip(texts, goal, turns):
        yield f'{when}{text}!{letter} > {window}.{right if letter <= 14 else left}'
    yield when + ' '.join(f'{t}={v}' for t, v in zip(texts, goal)) + f' > {window}.{enter}'


def hand(var, goal, on, back, size=12):
    """A clock hand turns the short way to its hour."""
    turn = [0 if v == goal else on if (goal - v) % size < (v - goal) % size else back for v in range(size)]
    for first, last, button in runs(turn):
        if button:
            yield f'{between(f"b{var}", first, last)} > 963.{button}'


def flute():
    """Ratcatchers: the 8 fingerings of the tune, one per page; note 5 is the low D an octave up. A page is right when it shows or has kept its note."""
    keys = {63: 12, 62: 13, 60: 14, 56: 15, 48: 16, 32: 17, 1: 18}
    for i, note in enumerate((63, 56, 62, 60, 127, 32, 1, 48)):
        yield f'b{1395 + i}!{note} b1420<{i} > 282.21'
        yield f'b{1395 + i}!{note} b1420>{i} > 282.22'
        if note > 63:
            yield f'b{1395 + i}!{note} b1420={i} b1413=0 > 282.11'
        yield f'b{1395 + i}!{note} b1420={i} b1411!{note} > 282.{keys[note & 63]}'
    yield 'v282.20=1 > 282.20'


def switches():
    """Animal Magnetism: of 9 switches only 2, 5 and 9 stay on. Each has a part that shows while it is on and one while it is off."""
    on, off = (26, 28, 31, 34, 37, 40, 43, 46, 49), range(50, 59)
    for i in range(9):
        part = off[i] if i + 1 in (2, 5, 9) else on[i]
        yield f'v480.{part}=1 > 480.{part}'


def plumbing():
    """Elemental Workshop II: pipes join A to 3, B to C and 1 to 2. A join shows its part; p261 is the end in the player's hand."""
    joins = ((22, (1, 41), (6, 40)), (32, (2, 42), (3, 37)), (14, (4, 38), (5, 39)))
    for joined, (a, first), (b, second) in joins:
        yield f'v262.{joined}=0 p261={a} > 262.{second}'
        yield f'v262.{joined}=0 p261={b} > 262.{first}'
    for joined, (_, first), _ in joins:
        yield f'v262.{joined}=0 > 262.{first}'


def cannon():
    """Dwarf Cannon: pliers on the safety switch, the hook on the spring, then the toothed tool on the gear."""
    for fixed, held, tool, part in ((2238, 2236, 2, 7), (2239, 2237, 3, 8)):
        yield f'b{fixed}=0 b{held}=1 > 409.{part}'
        yield f'b{fixed}=0 > 409.{tool}'
    yield 'b2235=1 > 409.9'
    yield 'v409.1=1 > 409.1'


def piano():
    """Misthalin Mystery: D, E, A, D. A wrong key leaves the last note unset, and no key is framed until the tune starts over."""
    return ['b4049=0 > 554.21', 'b4049=1 b4044=1 > 554.22', 'b4049=2 b4045=1 > 554.25', 'b4049=3 b4046=1 > 554.21']


def gems():
    """Misthalin Mystery: b4057 holds one bit for each switched gem, in the right order."""
    return [f'b4057={2 ** i - 1} > 555.{gem}' for i, gem in enumerate((19, 3, 11, 23, 7, 15))]


def decoder():
    """The Curse of Arrav: k0 are the 4 digits + 1 that the code key gives, 903.25 the dial, 903.26 to 903.29 the digits entered."""
    models = (50567, 50542, 50540, 50557, 50562, 50555, 50568, 50566, 50575, 50553)
    for i in range(4):
        yield f't903.{26 + i}-k0.{i}!-1 > 903.24'
    yield 't903.29>-1 > 903.23'
    for i in (3, 2, 1, 0):
        before = f't903.{25 + i}>-1 ' if i else ''
        for digit, model in enumerate(models):
            yield f'{before}k0.{i}={digit + 1} m903.25!{model} > 903.21'
        yield f'{before}k0.{i}>0 > 903.23'


def keyword():
    """The Heart of Darkness: k0 are the letters of the keyword, by their place in the told words. Dials turn on to their letter."""
    words, dials = 'ADEILNOPRTW', ('LWABPEMDTR', 'APORILCETN', 'WERILANUTO', 'EIDAOWKNRU')
    for i, dial in enumerate(dials):
        for n, letter in enumerate(words):
            if letter in dial:
                yield f'k0.{i}={n + 1} c{1113 + i}!{dial.index(letter)} > 809.{4 + 7 * i}'
    yield 'k0.0>0 > 809.5'


def poem():
    """The Heart of Darkness: k1 are the arrows of the poem, 1 up, 2 right, 3 down, 4 left."""
    for i in range(4):
        for arrow, button in enumerate((6, 9, 7, 8)):
            yield f'c1120={i} k1.{i}={arrow + 1} > 810.{button}'
    yield 'c1120=4 > 810.15'


def spices():
    """Meat and Greet: the pad of the spice box, 2546. A dash is no number, so an empty place meets no rule."""
    code, keys = (2, 5, 4, 6), (2, 8, 6, 10)
    yield ' '.join(f't888.5.{i}={n}' for i, n in enumerate(code)) + ' > 888.7'
    for i, n in enumerate(code):
        yield f't888.5.{i}!{n} > 888.6.20'
    for i in (2, 1, 0):
        yield f't888.5.{i}={code[i]} > 888.6.{keys[i + 1]}'
    yield f'v888.1=1 > 888.6.{keys[0]}'


# Enlightened Journey: the height at each place of the 3 maps, for the clear way to Taverley.
FLIGHT = ['578888888888666555555', '556677777777777888888', '888888888655556666655']


def flight():
    """The balloon rises 2 with a sandbag and 1 with a log, sinks 1 or 2 with the ropes, or drifts on."""
    for map_, heights in enumerate(FLIGHT):
        for first, last, height in runs(heights[1:]):
            here = f'b2884={map_ + 1} {between("b2882", first, last)}'
            for test, button in ((f'<{int(height) - 1}', 17), (f'={int(height) - 1}', 24), (f'={height}', 27), (f'={int(height) + 1}', 6), (f'>{int(height) + 1}', 9)):
                yield f'{here} b2883{test} > 471.{button}'


def make(names):
    """The product in the "make" window, on the anvil or in the jewellery windows, as in src/domain/travel/windows.ts."""
    return f'make 270.14,312.0,446.0,6.4,218.3 {names}'


def rules(lines):
    return 'rules ' + '; '.join(lines)


DT2, BLOOD_MOON = 'Desert Treasure II - The Fallen Empire', 'The Blood Moon Rises'
GOLD_DOOR = 'grid 420 147.4 ' + '1' * 25 + ' 5'
ORBS = 'text 218.3 Charge Water Orb|Charge Air Orb|Charge Earth Orb|Charge Fire Orb'
OLD_LOCK = ((47, 48), (49, 50), (51, 52), (53, 54))
JESTER = rules(f'k0.0={i + 1} > 506.{button}' for i, button in enumerate((5, 9, 12, 15, 18, 21, 24)))
GNOME_MACHINE = ('discs 185.0 856 | 145.12 - b2510:849@145.8 | 189.39 189.38 b2511:850@189.24 b2512:851@189.25,852@189.25 '
                 'b2513:853@189.26,854@189.26,855@189.26')
PINS = 'pins 811.9 27.32 1121 1127 811.15'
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
    # Mastermind of 6 runes: the variables, rows, buttons and pictures of window 622.
    ('The Fremennik Exiles', 'solvePuzzle'): 'code 9481 9477 622.38 9 622.8 7 622.33 2264 2265 2244,2259,2260,2261,2262,2263',
    ('Animal Magnetism', 'translateNotes'): rules(switches()),
    ('Elemental Workshop II', 'connectPipes'): rules(plumbing()),
    ('Dwarf Cannon', 'pwFixMulticannon'): rules(cannon()),
    ('Misthalin Mystery', 'pwPlayPiano'): rules(piano()),
    ('Misthalin Mystery', 'pwSolveFireplacePuzzle'): rules(gems()),
    ('Ratcatchers', 'clickSnakeCharm'): rules(flute()),
    ('Ratcatchers', 'playSnakeCharm'): rules(flute()),
    ('Tribal Totem', 'solvePassword'): rules(letters('KURT', '369.12', ((60, 72), (73, 74), (75, 76), (77, 78)), 59)),
    ('The Fremennik Trials', 'inputLife'): rules(letters('LIFE', '298.43', OLD_LOCK, 56)),
    ('The Fremennik Trials', 'inputMind'): rules(letters('MIND', '298.43', OLD_LOCK, 56)),
    ('The Fremennik Trials', 'inputTree'): rules(letters('TREE', '298.43', OLD_LOCK, 56)),
    ('The Fremennik Trials', 'inputFire'): rules(letters('FIRE', '298.43', OLD_LOCK, 56)),
    ('The Fremennik Trials', 'inputTime'): rules(letters('TIME', '298.43', OLD_LOCK, 56)),
    ('The Fremennik Trials', 'inputWind'): rules(letters('WIND', '298.43', OLD_LOCK, 56)),
    ('Recruitment Drive', 'sirRenStep.pwEnterDoorCode'): rules(
        line for i, code in enumerate(('TIME', 'FISH', 'RAIN', 'BITE', 'MEAT', 'LAST'))
        for line in letters(code, '285.43', OLD_LOCK, 56, f'b666={i + 1} ')),
    # b325 counts the digits entered.
    ('The Feud', 'crackTheSafe'): rules(f'b325={i} > 330.{digit + 2}' for i, digit in enumerate((1, 1, 2, 3, 5, 8))),
    ('The Curse of Arrav', 'metalDoorSolver'): rules(decoder()),
    ('The Heart of Darkness', 'openKeywordChestSouthWest'): rules(keyword()),
    ('The Heart of Darkness', 'inputArrows'): rules(poem()),
    (BLOOD_MOON, 'castleDrakan.solveWesternClockPW'): rules([*hand(15514, 11, 10, 11), *hand(15513, 9, 14, 15)]),
    (BLOOD_MOON, 'castleDrakan.solveEasternClockPW'): rules([*hand(15517, 0, 10, 11), *hand(15515, 4, 14, 15)]),
    (BLOOD_MOON, 'castleDrakan.fmkGildedBookPuzzlePW'): 'swap 15550,15551,15552,15553,15554,15555,15556,15557 - 962.5.0',
    # k0.0 is the act Mawnis called last: talk, dance, juggle, skip, pie, jig, bow.
    ('The Fremennik Isles', 'performForMawnis'): JESTER,
    ('The Fremennik Isles', 'performForMawnisAgain'): JESTER,
    # Discs that add up: the bag, the disc in hand, then each machine with its buttons, sums and slots.
    ('The Eyes of Glouphrie', 'unlockMachine'): GNOME_MACHINE,
    ('The Eyes of Glouphrie', 'operateMachine'): GNOME_MACHINE,
    ('The Path of Glouphrie', 'unveilEvil.solveYewnocksMachinePuzzle'):
        'discs 852.0 856 | 848.26 848.25 p3997+3998:3994@848.19 p3999:3995@848.20,3996@848.21',
    ('Haunted Mine', 'readPanel'): 'rules v144.155=1 > 144.155',
    ('Sheep Shearer', 'spinBalls'): make('Ball of wool'),
    ('Creature of Fenkenstrain', 'makeLightningRod'): make('Conductor'),
    ('In Aid of the Myreque', 'makeRod'): make('Silvthrill rod'),
    ('Shadow of the Storm', 'smeltSigil'): make('Demonic sigil'),
    ('Lunar Diplomacy', 'smeltBar'): make('Lunar bar'),
    ('The Fremennik Trials', 'spinWool'): make('Golden wool'),
    ('The Fremennik Exiles', 'smeltLunarBars'): make('Lunar bar'),
    ('Recipe for Disaster/Freeing Pirate Pete', 'cookCake'): make('Cooked fishcake'),
    ('Recipe for Disaster/Freeing the Lumbridge Guide', 'cookCake'): make('Cake of guidance'),
    ('One Small Favour', 'spinPotLid'): make('Unfired pot lid'),
    ('One Small Favour', 'firePotLid'): make('Pot lid|Unfired pot lid'),
    ('Family Crest', 'smeltGold'): make("'perfect' gold bar|Gold bar"),
    ('Family Crest', 'makeRing'): make("Ruby ring|'perfect' ring"),
    ('Family Crest', 'makeNecklace'): make("Ruby necklace|'perfect' necklace"),
    ('Barbarian Training', 'makeBronzeSpear'): make('Bronze spear'),
    ('Barbarian Training', 'makeBronzeHasta'): make('Bronze hasta'),
    (BLOOD_MOON, 'cookMeatOnRange'): make('Cooked meat'),
    (BLOOD_MOON, 'cookStew'): make('Stew'),
    ('Secrets of the North', 'lockpickChest'): PINS,
    (DT2, 'unlockCell'): PINS,
    ('Sins of the Father', 'doDoorPuzzle'): 'sums 665.19 665.26 665.32.0',
    ('Scrambled!', 'puzzleSolver'): 'jigsaw 922.0 922.7 ' + ' '.join(EGG.split()),
    # The picture of the emote's button, or the variable that chooses one.
    ('Below Ice Mountain', 'flexCheckal'): 'emote 2426',
    ('The Lost Tribe', 'emoteAtMistag'): 'emote 726',
    ('Throne of Miscellania', 'danceForAstrid'): 'emote 710',
    ('Throne of Miscellania', 'blowKissToAstrid'): 'emote 721',
    ('Throne of Miscellania', 'clapForBrand'): 'emote 711',
    ('Throne of Miscellania', 'blowKissToBrand'): 'emote 721',
    ('Song of the Elves', 'spinOutsidePass'): 'emote 714',
    ('Lunar Diplomacy', 'doMimicChallenge'): 'emote 2420 705 703 710 708 702',
    ('Enlightened Journey', 'doPuzzle'): rules(flight()),
    ('The Ribbiting Tale of a Lily Pad Labour Dispute', 'enterCode'): rules(lock_dials(3, 3, 4, 4, 9)),
    ('Meat and Greet', 'enterCodeWrapper'): rules(spices()),
    ('Rag and Bone Man III', 'solveDoorLockPW'): rules(lock_dials(3, 1, 1, 8)),
    ('The Final Dawn', 'openDoorWithGusCode'): rules(lock_dials(0, 4, 0)),
    ('Secrets of the North', 'solveCenterGate'): rules(lock_dials(3, 5, 9, 4, 7)),
    ('Secrets of the North', 'solveChestPuzzle'): rules(lock_dials(7, 4, 0, 2)),
    ('Secrets of the North', 'openNorthGate'): rules(lock_arrows(3, 0, 3, 2)),
    (DT2, 'sucellusSteps.unlockChestStep'): rules(lock_dials(2, 1, 4, 0, 1, 3, size=5)),
    (DT2, 'sucellusSteps.unlockChest2'): rules(lock_dials(0, 4, 1, 5)),
    (DT2, 'sucellusSteps.openArrowChestStep'): rules(lock_arrows(0, 1, 3, 2, 1, 0)),
    (DT2, 'sucellusSteps.openDiamondChestStep'): rules(lock_dials(2, 3, 5, 9, 5)),
    (BLOOD_MOON, 'castleDrakan.cmkArrowChestPuzzleStepPW'): rules(lock_arrows(1, 2, 1, 3, 3)),
    (BLOOD_MOON, 'castleDrakan.ggkpSolveLockboxPuzzlePW'): rules(lock_dials(2, 3, 7)),
    (BLOOD_MOON, 'castleDrakan.ggkpSolveDoorPuzzlePW'): rules(lock_dials(1, 1, 1, 3, 0)),
    (BLOOD_MOON, 'boltCutterShedCombinationLockPW'): rules(lock_dials(8, 2, 9, 1, 2)),
    ("Legends' Quest", 'useSpellOnDoor'): ORBS,
    ("Legends' Quest", 'useSpellOnDoorHolyForce'): ORBS,
    ('While Guthix Sleeps', 'castChargedOrbOnTile'): ORBS,
    ('While Guthix Sleeps', 'contactCyrisus'): 'text 218.3 NPC Contact',
    ('While Guthix Sleeps', 'contactTurael'): 'text 218.3 NPC Contact',
    ('While Guthix Sleeps', 'contactMazchna'): 'text 218.3 NPC Contact',
    ('While Guthix Sleeps', 'contactDuradel'): 'text 218.3 NPC Contact',
    (DT2, 'castOnBloodStatue'): 'text 218.3 Blood Burst|Blood Blitz|Blood Barrage',
    (DT2, 'castOnShadowStatue'): 'text 218.3 Shadow Burst|Shadow Blitz|Shadow Barrage',
    (DT2, 'castOnSmokeStatue'): 'text 218.3 Smoke Burst|Smoke Blitz|Smoke Barrage',
    (DT2, 'castOnIceStatue'): 'text 218.3 Ice Burst|Ice Blitz|Ice Barrage',
    ('Garden of Tranquillity', 'talkToWom'): 'text 162.566,133.566 Show them a range of colours|Take his generous gift|It\'s absolutely, unquestionably'
        '|Put on the silly helmet|You of course Pkmaster0036|I\'ll do whatever you ask|No, especially not that wise old man',
    ('Dream Mentor', 'selectEquipment'): "gear 260.42 Dragon med helm|Ahrim's robetop|Ahrim's robeskirt|Ranger boots|Abyssal whip;"
        "Splitbark helm|Karil's leathertop|Torag's platelegs 100|Adamant boots|Magic shortbow;"
        "Robin hood hat|Dragon chainbody|Black d'hide chaps|Infinity boots|Ancient staff",
    (BLOOD_MOON, 'solveAltarChestLockPW'): rules(lock_dials(3, 5, 1, 5, 8)),
}
