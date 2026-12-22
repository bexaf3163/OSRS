"""The Quest Helper facts of a quest that is not on the route yet: its state machine, the variable that tracks it
and every step's type, tile, ids and text. Nothing here is written by hand or by an AI; the quest draft
(scripts/data/quest-draft.ts) builds on it.

  python qhm/draft.py "Druidic Ritual" out.json     # the Quest Helper sources must be in work/ (fetch_qh.py)
"""
import json
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.stdout.reconfigure(encoding='utf-8')

import build as B  # noqa: E402
import quests as C  # noqa: E402
from interp import Interp, collect_classes  # noqa: E402
from paths import WORK  # noqa: E402

REPO = os.path.join(WORK, 'quest-helper')
ENUM = os.path.join(REPO, 'src', 'main', 'java', 'com', 'questhelper', 'questinfo', 'QuestHelperQuest.java')


# Wiki titles whose Quest Helper entry is named differently (subquests after the freed character).
SUBQUESTS = {
    'Fairytale I - Growing Pains': 'FAIRYTALE_I__GROWING_PAINS',
    'Fairytale II - Cure a Queen': 'FAIRYTALE_II__CURE_A_QUEEN',
    'Knight Waves Training Ground': 'KNIGHT_WAVES_TRAINING_GROUNDS',
    'Vale Totems (miniquest)': 'VALE_TOTEMS',
    'The Enchanted Key': 'ENCHANTED_KEY',
    'Desert Treasure I': 'DESERT_TREASURE',
    'Perilous Moons': 'PERILOUS_MOON',
    'Mage Arena I': 'THE_MAGE_ARENA',
    'Mage Arena II': 'THE_MAGE_ARENA_II',
    'Recipe for Disaster/Freeing the Goblin generals': 'RECIPE_FOR_DISASTER_WARTFACE_AND_BENTNOZE',
    'Recipe for Disaster/Freeing the Mountain Dwarf': 'RECIPE_FOR_DISASTER_DWARF',
    'Recipe for Disaster/Freeing Pirate Pete': 'RECIPE_FOR_DISASTER_PIRATE_PETE',
    'Recipe for Disaster/Freeing Skrach Uglogwee': 'RECIPE_FOR_DISASTER_SKRACH_UGLOGWEE',
    'Recipe for Disaster/Freeing the Lumbridge Guide': 'RECIPE_FOR_DISASTER_LUMBRIDGE_GUIDE',
    'Recipe for Disaster/Freeing Evil Dave': 'RECIPE_FOR_DISASTER_EVIL_DAVE',
    'Recipe for Disaster/Freeing King Awowogei': 'RECIPE_FOR_DISASTER_MONKEY_AMBASSADOR',
    'Recipe for Disaster/Freeing Sir Amik Varze': 'RECIPE_FOR_DISASTER_SIR_AMIK_VARZE',
    'Recipe for Disaster/Defeating the Culinaromancer': 'RECIPE_FOR_DISASTER_FINALE',
}


def registered(title):
    """(class, variable kind, variable id, members) from Quest Helper's own quest table."""
    name = SUBQUESTS.get(title) or re.sub(r'[^A-Z0-9]+', '_', title.upper().replace("'", '').replace('.', '')).strip('_')
    # Subquests (Recipe for Disaster) carry a display name and keywords before their variable.
    # A quest RuneLite does not list yet names its completion value after the variable (A Ruff Situation: 120).
    line = re.search(r'^\s*%s\(\s*new (\w+)\(\),.*?(QuestVarPlayer|QuestVarbits)\.(\w+),(?: \d+,)?\s+QuestDetails\.Type\.(\w+),' % name,
                     open(ENUM, encoding='utf-8').read(), re.M)
    if not line:
        sys.exit('%s: no %s in QuestHelperQuest.java' % (title, name))
    cls, table, var, kind = line.groups()
    vid = re.search(r'\b%s\((?:(\d+)|(VarbitID|VarPlayerID)\.(\w+))\)' % var, open(os.path.join(WORK, table + '.java'), encoding='utf-8').read())
    if vid and not vid.group(1):  # newer tables name the id; the game-value dump gives its number
        vid = re.search(r'^%s (\d+)$' % vid.group(3), open(os.path.join(WORK, 'consts', 'gv_%s.txt' % vid.group(2)), encoding='utf-8').read(), re.M)
    if not vid:
        sys.exit('%s: no id for %s.%s' % (title, table, var))
    return cls, 'varp' if table == 'QuestVarPlayer' else 'varbit', int(vid.group(1)), kind != 'F2P'


def lay_out(cls):
    """The quest's main class and package, where the generators read them (as fetch_qh.py does for the route)."""
    hits = [os.path.join(root, f) for root, _, files in os.walk(os.path.join(REPO, 'src', 'main', 'java'))
            for f in files if f == cls + '.java' and any(d in root.replace('\\', '/') for d in ('/helpers/quests/', '/helpers/miniquests/', '/helpers/mischelpers/'))]
    if len(hits) != 1:
        sys.exit('class %s found %d time(s)' % (cls, len(hits)))
    pkg = os.path.dirname(hits[0])
    os.makedirs(os.path.join(WORK, 'qh'), exist_ok=True)
    shutil.copy(hits[0], os.path.join(WORK, 'qh', cls + '.java'))
    dst = os.path.join(WORK, 'qhpkg', os.path.basename(pkg))
    os.makedirs(dst, exist_ok=True)
    for f in os.listdir(pkg):
        if f.endswith('.java'):
            shutil.copy(os.path.join(pkg, f), dst)
    sections = os.path.join(pkg, 'sections')  # The Path of Glouphrie keeps its steps in section classes
    if os.path.isdir(sections):
        shutil.copytree(sections, os.path.join(dst, 'sections'), dirs_exist_ok=True)


def main():
    title, out = sys.argv[1], sys.argv[2]
    cls, kind, vid, members = registered(title)
    lay_out(cls)
    sid = 'DRAFT'
    C.QUESTS[sid] = (cls, kind, vid)
    B.QUEST_NAMES[sid] = title
    q = B.build_quest(sid)
    it = Interp(cls, collect_classes(cls, B.cls_dir(cls)))
    it.quest_name = title
    stages = it.run()
    B.rename_helpers(stages)
    steps, seen = {}, set()
    for st in stages.values():
        for s in B.all_steps(st, seen):
            if s.kind != 'leaf' or not s.name:
                continue
            wp = getattr(s, 'wp', None)
            steps[s.name] = {'typ': getattr(s, 'typ', None), 'wp': [wp.x, wp.y, wp.p] if wp else None,
                             'ids': getattr(s, 'ids', []), 'text': getattr(s, 'text', None)}
    rev = open(os.path.join(WORK, 'QH_REVISION.txt'), encoding='utf-8').read().split()
    json.dump({'title': title, 'cls': cls, 'var': [kind, vid], 'members': members, 'revision': rev[0],
               'machine': {k: q[k] for k in ('stages', 'nodes', 'reqs', 'alias')}, 'unknown': q['unknown'],
               'steps': steps}, open(out, 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    print(title, cls, kind, vid, 'stages', len(q['stages']), 'steps', len(steps), 'unknown', q['unknown'])


if __name__ == '__main__':
    main()
