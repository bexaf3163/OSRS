"""What Quest Helper draws for a step: the walk (a maze), tiles (a safespot, a trap), buttons (a puzzle) and answers in a dialogue -> src/data/generated/questWays.json."""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.stdout.reconfigure(encoding='utf-8')
import build as B  # noqa: E402
from interp import Interp, WP, collect_classes  # noqa: E402
from puzzles import PUZZLES  # noqa: E402

DATA = os.path.join(HERE, '..', '..', '..', 'src', 'data')
OUT = os.path.join(DATA, 'generated', 'questWays.json')
# Steps whose words belong to other lines of our data.
LINES = {
    ('S7-03', 'goThroughMaze'): ('talkToBolrenAtCentreOfMaze', 'returnFirstOrb', 'elkoySkip2', 'returnOrbs'),
    ('S9-18', 'followGuard'): ('followGuardPuzzleWrapper',),
}


# Items on the ground that Quest Helper names in another class or by a condition, 24 at most.
LOOT = {
    ('S2-11', 'getTube'): '276',
    ('S3-05', 'getWeaponStoreKey'): '759',
    ('S3-05', 'pickupTwoCrossbows'): '767',
    ('S3-05', 'pickupIntelReport'): '761',
    ('S7-17', 'optionalGetRepellent'): '28',
    ('S7-19', 'takeWhistles'): '16',
    ('S9-01', 'getAxe'): '1351',
    ('S9-06', 'pickUpRedCog'): '23',
    ('S9-06', 'pickupBlackCog'): '21',
    ('S9-112', 'pickupBone'): '7824 7821 7815 7818 7812 7908 7854 7827',
    ('S9-117', 'pickupBone'): '7833 7890 7893 7866 7881 7863 7836 7869 7905 7914 7860 7902 7911 7887 7875 7851 7845 7839 7884 7896 7899 7857 7872 7878',
}

USES = re.compile(r'(Use|Give|Put|Place|Pour|Wear|Equip|Read|Show|Add|Light|Drink|Eat|Hand|Dig|Bring|Return|Take) ')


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


def lying(step, line):
    """"1965 1967": the numbers of the items that the step picks up from the ground."""
    typ = getattr(step, 'typ', None)
    if typ != 'ItemStep' and not (typ == 'DetailedQuestStep' and re.match(r'(Pick|Take|Grab|Get|Collect)\b', line)):
        return ''
    return ' '.join(map(str, list(dict.fromkeys(i for r in step.items if r['o'] == 'item' for i in r['ids'] if i > 0))[:24]))


def others(step, hl):
    """Other numbers of the step's person (n) or object (o) that our line lacks: King Roald has 3. A line without an outline takes them all."""
    typ = getattr(step, 'solved', None) or getattr(step, 'typ', None) or ''
    npc = 'Npc' in typ
    own = [i for i in getattr(step, 'ids', []) if i > 0] if not hl and (npc or 'Object' in typ) else []
    lack = [i for i in dict.fromkeys(own + getattr(step, 'alt', [])) if i not in (hl.get('npc' if npc else 'obj') or [])]
    return {'n' if npc else 'o': ' '.join(map(str, lack[:8]))} if lack else {}


def in_words(item, line):
    """Whether the line names this item: "Give the professor the lens mould"."""
    word = re.sub(r'e?s$', '', re.sub(r"[^a-z' ]", '', (item.get('nm') or '').lower()).strip().split(' ')[-1])
    return len(word) > 2 and re.search(r'\b' + re.escape(word), line.lower()) is not None


def used(step, line):
    """The numbers of the items that the step uses from the bag, as Quest Helper frames them; else the one it draws over the target."""
    items = [r for r in getattr(step, 'items', []) if r['o'] == 'item']
    # An item the step only asks for counts when the line tells to use it.
    told = [r for r in items if in_words(r, line)] if USES.match(line) else []
    ids = list(dict.fromkeys(i for r in [r for r in items if r.use] or told for i in r['ids'][:12] if i > 0))
    # Quest Helper adds the spade of a digging step on its own.
    ids += [952] if getattr(step, 'typ', None) == 'DigStep' else []
    return ' '.join(map(str, ids[-24:] or ([step.icon] if hasattr(step, 'icon') else [])))


def answers(step, line):
    """"Yes.|I'll take it.": the dialogue answers of the step that the line itself does not name."""
    plain = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())  # noqa: E731
    named = {plain(a) for a in re.findall('[“"]([^”"]+)[”"]', line.partition('Dialogue:')[2])}
    return '|'.join(a for a in dict.fromkeys(getattr(step, 'say', [])) if plain(a) and plain(a) not in named)


def main():
    ways = {}
    quests = json.load(open(os.path.join(DATA, 'authored', 'questStages.json'), encoding='utf-8'))['quests']
    machines = json.load(open(os.path.join(DATA, 'generated', 'questMachines.json'), encoding='utf-8'))
    machines = machines.get('quests', machines)
    for sid in B.C.QUESTS:
        cls = B.C.QUESTS[sid][0]
        it = Interp(cls, collect_classes(cls, B.cls_dir(cls)))
        it.quest_name = B.QUEST_NAMES.get(sid, '')
        stages = it.run()
        B.rename_helpers(stages)
        own, said = {}, {}
        texts = {l.get('k'): l['t'] for stage in quests[sid]['stages'] for l in stage['do']}
        marked = {l.get('k'): l.get('hl') or {} for stage in quests[sid]['stages'] for l in stage['do']}
        alias = machines[sid].get('alias', {})
        for s in (s for root in stages.values() for s in B.all_steps(root) if s.name):
            w, m = text(getattr(s, 'way', None) or [], getattr(s, 'wp', None)), marks(s)
            # "247.68 718.12.9": the buttons to click, group.child and the number in a list.
            u = ' '.join(dict.fromkeys('.'.join(map(str, b)) for b in getattr(s, 'buttons', None) or []))
            # A step without a line shows the line of the step it belongs to.
            for k in [s.name] if s.name in texts else alias.get(s.name, []):
                a = answers(s, texts[k]) if k in texts else ''
                if a:
                    said[k] = '|'.join(dict.fromkeys(said[k].split('|') + a.split('|'))) if k in said else a
            i = lying(s, texts.get(s.name, ''))
            hl = marked.get(s.name, {})
            b, more = '' if hl.get('item') else used(s, texts.get(s.name, '')), others(s, hl) if s.name in marked else {}
            if ' ' in w or m or u or i or b or more:
                own[s.name] = {**({'w': w} if ' ' in w else {}), **({'m': m} if m else {}), **({'u': u} if u else {}), **({'i': i} if i else {}), **({'b': b} if b else {}), **more}
        # A puzzle's real step is the line's; its fake and hidden copies are Quest Helper's own.
        own = {k.removesuffix('RealStep'): w for k, w in sorted(own.items()) if not k.endswith(('FakeStep', 'HiddenStep'))}
        lines = {l.get('k') for stage in quests[sid]['stages'] for l in stage['do']}
        own = {to: w for k, w in own.items() for to in LINES.get((sid, k), (k,)) if to in lines}
        # "Open the journal of this quest once": its row in the quest list.
        for k in (k for k in marked if (k or '').split('.')[-1] in ('syncStep', 'resyncStep')):
            own[k] = {**own.get(k, {}), 'g': 'text 399.7 ' + it.quest_name}
        for (quest, k), g in PUZZLES.items():
            if quest == it.quest_name:
                own[k] = {**own.get(k, {}), 'g': g}
        for k, a in said.items():
            own[k] = {**own.get(k, {}), 'd': a}
        if own:
            ways[sid] = own
    for (quest, k), ids in LOOT.items():
        line = ways.setdefault(quest, {}).setdefault(k, {})
        line['i'] = ids
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(ways, f, separators=(',', ':'))
        f.write('\n')
    print('quests', len(ways), 'lines', sum(len(v) for v in ways.values()))


if __name__ == '__main__':
    main()
