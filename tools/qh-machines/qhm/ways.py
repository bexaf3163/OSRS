"""The walk Quest Helper draws for a step (a maze, a stealth path) -> src/data/generated/questWays.json."""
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


def text(way):
    """"3222,9618,0 3224,9618,0 | 3230,9634,0": "|" breaks the line."""
    out = ' '.join('%d,%d,%d' % (p.x, p.y, p.p) if isinstance(p, WP) else '|' for p in way)
    return out.strip(' |')


def main():
    ways = {}
    quests = json.load(open(os.path.join(DATA, 'authored', 'questStages.json'), encoding='utf-8'))['quests']
    for sid in B.C.QUESTS:
        cls = B.C.QUESTS[sid][0]
        it = Interp(cls, collect_classes(cls, B.cls_dir(cls)))
        it.quest_name = B.QUEST_NAMES.get(sid, '')
        stages = it.run()
        B.rename_helpers(stages)
        own = {s.name: text(s.way) for root in stages.values() for s in B.all_steps(root) if s.name and getattr(s, 'way', None)}
        # A puzzle's real step is the line's; its fake and hidden copies are Quest Helper's own.
        own = {k.removesuffix('RealStep'): w for k, w in sorted(own.items()) if ' ' in w and not k.endswith(('FakeStep', 'HiddenStep'))}
        lines = {l.get('k') for stage in quests[sid]['stages'] for l in stage['do']}
        own = {to: w for k, w in own.items() for to in LINES.get((sid, k), (k,)) if to in lines}
        if own:
            ways[sid] = own
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(ways, f, separators=(',', ':'))
        f.write('\n')
    print('quests', len(ways), 'lines', sum(len(v) for v in ways.values()))


if __name__ == '__main__':
    main()
