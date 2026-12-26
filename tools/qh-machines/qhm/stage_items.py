"""The items each Quest Helper step needs, by stage -> work/stage_items.json (scripts/data/build-stage-items.ts reads it)."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.stdout.reconfigure(encoding='utf-8')
import build as B  # noqa: E402
from interp import Interp, collect_classes  # noqa: E402
from paths import WORK  # noqa: E402


def items_of(reqs):
    """(count, id, id...) of each item the requirements name."""
    for r in reqs:
        if r.get('o') == 'item' and r.get('ids'):
            yield max(1, r.get('q') or 1), *sorted(set(r['ids']))
        yield from items_of(x for x in r.get('a', []) if isinstance(x, dict))


def main():
    out = {}
    for sid in B.C.QUESTS:
        cls, kind, vid = B.C.QUESTS[sid]
        classes = collect_classes(cls, B.cls_dir(cls))
        it = Interp(cls, classes)
        it.quest_name = B.QUEST_NAMES.get(sid, '')
        stages = it.run()
        B.rename_helpers(stages)
        out[sid] = {str(at): {s.name: sorted(set(items_of(getattr(s, 'items', []))))
                              for s in B.all_steps(root) if s.name and getattr(s, 'items', [])} for at, root in stages.items()}
    with open(os.path.join(WORK, 'stage_items.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(out, f, separators=(',', ':'))
    print('quests', len(out), 'with items', sum(any(v.values()) for v in out.values()))


if __name__ == '__main__':
    main()
