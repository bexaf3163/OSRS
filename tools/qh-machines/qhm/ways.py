"""What Quest Helper draws for a step: the walk (a maze), tiles (a safespot, a trap) and buttons (a puzzle) -> src/data/generated/questWays.json."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.stdout.reconfigure(encoding='utf-8')
import build as B  # noqa: E402
from interp import Interp, WP, collect_classes  # noqa: E402

DATA = os.path.join(HERE, '..', '..', '..', 'src', 'data')
OUT = os.path.join(DATA, 'generated', 'questWays.json')
# Steps whose words belong to other lines of our data.
LINES = {
    ('S7-03', 'goThroughMaze'): ('talkToBolrenAtCentreOfMaze', 'returnFirstOrb', 'cReturnOrbs'),
    ('S9-18', 'followGuard'): ('followGuardPuzzleWrapper',),
}


def text(way, to):
    """"3222,9618,0 3224,9618,0 | 3230,9634,0" towards the step's tile; "|" breaks the line. Quest Helper only draws it, so some run backwards."""
    ends = [p for p in way if isinstance(p, WP)]
    if ends and isinstance(to, WP) and far(ends[0], to) + 3 < far(ends[-1], to):
        way = way[::-1]
    out = ' '.join('%d,%d,%d' % (p.x, p.y, p.p) if isinstance(p, WP) else '|' for p in way)
    return out.strip(' |')


def far(a, b):
    return max(abs(a.x - b.x), abs(a.y - b.y)) + 100 * abs(a.p - b.p)


def marks(step):
    """"s2856,9730,0 d2767,2768,0": s a safespot, d a trap, t a tile to use."""
    return ' '.join(dict.fromkeys('%s%d,%d,%d' % (k, p.x, p.y, p.p) for k, p in getattr(step, 'marks', [])))


# Windows of tiles, for the plugin's GridPuzzle: Quest Helper's DoorPuzzleStep and PowerPuzzle.
GRIDS = {
    'S9-25': {k: {'g': '420 147.4 ' + '1' * 25 + ' 5'} for k in ('solveDoorPuzzle', 'solvePuzzleAgain')},
    'S9-34': {'doPowerPuzzle': {'g': '7811 624.2.0 001041304301034331142022232001344012'}},
}


def main():
    ways = {}
    quests = json.load(open(os.path.join(DATA, 'authored', 'questStages.json'), encoding='utf-8'))['quests']
    for sid in B.C.QUESTS:
        cls = B.C.QUESTS[sid][0]
        it = Interp(cls, collect_classes(cls, B.cls_dir(cls)))
        it.quest_name = B.QUEST_NAMES.get(sid, '')
        stages = it.run()
        B.rename_helpers(stages)
        own = {}
        for s in (s for root in stages.values() for s in B.all_steps(root) if s.name):
            w, m = text(getattr(s, 'way', None) or [], getattr(s, 'wp', None)), marks(s)
            # "247.68 718.12.9": the buttons to click, group.child and the number in a list.
            u = ' '.join(dict.fromkeys('.'.join(map(str, b)) for b in getattr(s, 'buttons', None) or []))
            if ' ' in w or m or u:
                own[s.name] = {**({'w': w} if ' ' in w else {}), **({'m': m} if m else {}), **({'u': u} if u else {})}
        # A puzzle's real step is the line's; its fake and hidden copies are Quest Helper's own.
        own = {k.removesuffix('RealStep'): w for k, w in sorted(own.items()) if not k.endswith(('FakeStep', 'HiddenStep'))}
        lines = {l.get('k') for stage in quests[sid]['stages'] for l in stage['do']}
        own = {to: w for k, w in own.items() for to in LINES.get((sid, k), (k,)) if to in lines}
        own.update(GRIDS.get(sid, {}))
        if own:
            ways[sid] = own
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(ways, f, separators=(',', ':'))
        f.write('\n')
    print('quests', len(ways), 'lines', sum(len(v) for v in ways.values()))


if __name__ == '__main__':
    main()
