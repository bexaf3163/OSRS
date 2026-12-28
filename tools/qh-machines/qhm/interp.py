"""Symbolic execution of the Quest Helper quest sources: from loadSteps() comes the state machine of each stage —
a tree of steps with conditions (items, zones, variables, chat messages, dialogues, widget text), in the order Quest Helper checks them.
The result is JSON: {'stages': {N: node}, 'nodes': {...}, 'reqs': {...}, 'alias': {...}, 'unknown': [...]}."""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from jparse import parse_class  # noqa: E402

from paths import WORK as SP  # noqa: E402


# ---------------------------------------------------------------- constants
def load_consts():
    out = {}
    d = os.path.join(SP, 'consts')
    for fn in os.listdir(d):
        if not fn.endswith('.txt') or fn == 'iface_classes.txt':
            continue
        tab = {}
        for line in open(os.path.join(d, fn), encoding='utf-8'):
            p = line.split()
            if len(p) == 2:
                try:
                    tab[p[0]] = int(p[1])
                except ValueError:
                    pass
        out[fn[:-4]] = tab
    return out


def load_collections():
    src = open(os.path.join(SP, 'qhcore', 'ItemCollections.java'), encoding='utf-8').read()
    shared = {}
    for m in re.finditer(r'static final ImmutableList<Integer>\s+(\w+)\s*=\s*ImmutableList\.of\((.*?)\);', src, re.S):
        shared[m.group(1)] = re.findall(r'ItemID\.(\w+)', m.group(2))
    start = src.index('public enum ItemCollections')
    body = src[start:]
    out = {}
    # entries: NAME( ... ),  — up to the next top-level entry
    for m in re.finditer(r'^\t([A-Z][A-Z0-9_]*)\(', body, re.M):
        name = m.group(1)
        j = m.end()
        depth = 1
        while depth and j < len(body):
            if body[j] == '(':
                depth += 1
            elif body[j] == ')':
                depth -= 1
            j += 1
        chunk = body[m.end():j]
        ids = re.findall(r'ItemID\.(\w+)', chunk)
        for ref in re.findall(r'SharedCollections\.(\w+)', chunk):
            ids += shared.get(ref, [])
        out[name] = ids
    return out


CONSTS = load_consts()
with open(os.path.join(SP, 'quest-helper', 'src', 'main', 'java', 'com', 'questhelper', 'util', 'QHObjectID.java'), encoding='utf-8') as _f:
    CONSTS['gv_QHObjectID'] = {name: CONSTS['gv_ObjectID'][obj] for name, obj in re.findall(r'int (\w+) = ObjectID\.(\w+);', _f.read())}


def load_qh_enum(fname, cons_tables):
    """The Quest Helper enumerations (QuestVarbits, QuestVarPlayer): NAME(VarbitID.X) or NAME(123)."""
    path = os.path.join(SP, fname)
    out = {}
    if not os.path.exists(path):
        return out
    src = open(path, encoding='utf-8').read()
    src = re.sub(r'/\*.*?\*/', '', src, flags=re.S)
    for m in re.finditer(r'^\s*([A-Z][A-Z0-9_]*)\(\s*([A-Za-z_0-9.]+)\s*\)', src, re.M):
        name, val = m.group(1), m.group(2)
        if val.isdigit():
            out[name] = int(val)
        else:
            cls, _, const = val.rpartition('.')
            for t in cons_tables:
                if const in CONSTS.get(t, {}):
                    out[name] = CONSTS[t][const]
                    break
    return out


QUEST_VARBITS = load_qh_enum('QuestVarbits.java', ['gv_VarbitID', 'api_Varbits'])
QUEST_VARPLAYERS = load_qh_enum('QuestVarPlayer.java', ['gv_VarPlayerID', 'api_VarPlayer'])
COLLECTIONS = load_collections()
IFACE = {}
for _l in open(os.path.join(SP, 'consts', 'gv_InterfaceID_nested.txt'), encoding='utf-8'):
    _p = _l.split()
    if len(_p) == 2:
        IFACE[_p[0]] = int(_p[1])

OPS = {'GREATER': '>', 'LESS': '<', 'LESS_EQUAL': '<=', 'EQUAL': '==', 'GREATER_EQUAL': '>=', 'NOT_EQUAL': '!='}


# ---------------------------------------------------------------- values
# Puzzles whose parts each have a line of ours; any other puzzle is one line.
OPEN_PUZZLES = {'MissCheeversStep'}
OPEN_WRAPPERS = {'chemistryPuzzleWrapped', 'recipeStepWrapper', 'makeMatchingNerves', 'pwTellProfessorConstellation', 'pwSearchKilns', 'pwSirSpishyusStep',
                 'cFindTheWritingsPW', 'cDestroyingTheStockpileLaboratoryStepPW', 'hmkPullBustsPW'}
# Steps that choose their own part in updateSteps(), where each part has a line of ours; any other such step is one line.
# While Guthix Sleeps: number, contents varbit and tile of each statue, in the order Quest Helper walks them (HerblorePuzzle, StatueLocation).
STATUES = [(4, 10924, 4091, 4374), (1, 10868, 4041, 4454), (7, 10927, 4153, 4450), (2, 10869, 4037, 4419),
           (8, 10928, 4151, 4421), (5, 10925, 4101, 4468), (3, 10913, 4040, 4375), (6, 10926, 4142, 4469)]
OPEN_OWNERS = {'HazeelValves', 'GiveIngredientsToHelpersStep', 'AgilityDungeonSteps', 'AltarPuzzle', 'MakeEvilStew'}
# 5 of an item are handed over, counted by a varbit from its first value: the step for those in the bag, the step without them, and the one after.
COUNTED = {'FishMonkfish': (2105, 1, [((7943,), 'talkToArnoldWithMonkfish'), ((7942, 7943), 'cookMonkfish')], 'fishMonkfish', None),
           'SlugSteps': (1354, 0, [((6715, 6716, 6717), 'pressureSluglings')], 'getSluglings', 'pullPressureLever')}


def valve(x1, y1, x2, y2, side):
    """Hazeel Cult: at this valve the game says, or its menu shows, that it points to its side."""
    def shows(way):
        return req('wt', g=219, c=1, cc=0, m=['to the ' + way])
    other = 'left' if side == 'right' else 'right'
    return req('and', a=[req('zone', z=[Zone(x1, x2, y1, y2, 0, 0).json()]), req('or', a=[
        req('mes', m=['valve to the ' + side]), req('and', a=[shows(side), req('nor', a=[shows(other)])])])])


# Facts a helper's own code writes down for good, by the name it gives them.
def markings(element, x1, y1, x2, y2):
    """The Heart of Darkness: the wall of this element told its word, and the word stays the same."""
    return lambda: req('or', keep='markings ' + element, a=[req('and', a=[
        req('mes', m=['Zema', 'Oma', 'Yeya', 'Naui']), req('zone', z=[Zone(x1, x2, y1, y2, 0, 0).json()])])])


WRITTEN = {
    'hazeelvalves1': lambda: valve(2560, 3245, 2565, 3251, 'right'),
    'hazeelvalves2': lambda: valve(2567, 3262, 2575, 3264, 'right'),
    'hazeelvalves3': lambda: valve(2581, 3242, 2589, 3248, 'left'),
    'hazeelvalves4': lambda: valve(2594, 3261, 2600, 3266, 'right'),
    'hazeelvalves5': lambda: valve(2607, 3239, 2615, 3245, 'right'),
    'inspectedEarthMarkings': markings('earth', 1648, 9620, 1653, 9624), 'inspectedFireMarkings': markings('fire', 1610, 9639, 1615, 9643),
    'inspectedWaterMarkings': markings('water', 1610, 9619, 1616, 9624), 'inspectedAirMarkings': markings('air', 1648, 9639, 1653, 9642),
    # The Heart of Darkness: the poem's white words and the 3 words of the finished note were on the open scroll.
    'knowPoemSolution': lambda: req('or', keep='poem', a=[req('wt', g=808, c=c, m=['<col=faf9f6>', '<col=FAF9F6>']) for c in range(8, 19)]),
    'hasReadCompletedNote': lambda: req('or', keep='note', a=[req('wt', g=808, c=11, m=[' - '])]),
    'skipIfFullInventory': lambda: req('self', w='free', op='==', v=0),  # Sheep Shearer
    # Dream Mentor: the 5 parts of the melee, the ranged or the magic set were chosen for Cyrisus.
    'gotItems': lambda: req('or', a=[req('and', a=[req('vb', id=3627 + i, v=v) for i, v in enumerate(parts)])
                                     for parts in ((15, 2, 27, 30, 19), (16, 3, 26, 31, 21), (17, 1, 28, 29, 20))]),
}

class Enum:
    def __init__(self, cls, name, value=None):
        self.cls, self.name, self.value = cls, name, value

    def __repr__(self):
        return '%s.%s' % (self.cls, self.name)


class WP:
    def __init__(self, x, y, p):
        self.x, self.y, self.p = x, y, p


class Button:
    """A widget to click: group, child and, in a list, its number."""
    def __init__(self, args):
        ints = [a for a in flat(args) if isinstance(a, int) and not isinstance(a, bool)]
        if ints and ints[0] >= 1 << 16:
            ints[:1] = [ints[0] >> 16, ints[0] & 0xFFFF]
        self.path = ints[:3]


def buttons(args):
    ready = [a for a in flat(args) if isinstance(a, Button)] or [Button(args)]
    return [b.path for b in ready if len(b.path) > 1]


def enum_points(cls, const):
    """The WorldPoints of an enum constant (DesertTreasurePaths.pathSmokeDungeonTorch1)."""
    path = next(os.path.join(root, cls + '.java') for root, _, names in os.walk(os.path.join(SP, 'qhpkg')) if cls + '.java' in names)
    src = re.search(r'\b%s\((.*?)\)\)' % const, open(path, encoding='utf-8').read(), re.S).group(1)
    return [WP(*map(int, p)) for p in re.findall(r'WorldPoint\((\d+), (\d+), (\d+)', src + ')')]


class Zone:
    def __init__(self, x1, x2, y1, y2, p1=0, p2=2):
        self.x1, self.x2, self.y1, self.y2, self.p1, self.p2 = x1, x2, y1, y2, p1, p2

    def json(self):
        return [self.x1, self.y1, self.x2, self.y2, self.p1, self.p2]


def poly_zones(points, plane):
    """The tiles inside a polygon as one zone per row, rows of the same width together."""
    rows = []
    for y in range(min(p[1] for p in points), max(p[1] for p in points) + 1):
        xs = [p[0] for p in points if p[1] == y]
        for (ax, ay), (bx, by) in zip(points, points[1:] + points[:1]):
            if min(ay, by) < y < max(ay, by):
                xs.append(round(ax + (bx - ax) * (y - ay) / (by - ay)))
        if rows and (rows[-1].x1, rows[-1].x2) == (min(xs), max(xs)):
            rows[-1].y2 = y
        else:
            rows.append(Zone(min(xs), max(xs), y, y, plane, plane))
    return rows


class Coll:
    def __init__(self, name, ids):
        self.name, self.ids = name, ids


class Unk:
    def __init__(self, what):
        self.what = what


class VarbitOf:
    """A varbit the helper reads from the live client (int pathID = client.getVarbitValue(...)): its value is only known in game."""
    def __init__(self, vid):
        self.vid = vid


class Section:
    """A quest section object (The Path of Glouphrie's StartingOff): setup(quest) builds its steps in its own fields."""
    def __init__(self, typ):
        self.typ, self.env, self.name = typ, None, None


QUEST_REF = Unk('quest')  # a section's `quest` parameter: its fields are the main class's


class Step:
    def __init__(self, kind, name=None):
        self.kind = kind          # 'leaf' | 'cond'
        self.name = name
        self.default = None
        self.entries = []         # [(req, Step)]
        self.lock = None
        self.subs = []
        self.variants = {}  # (varbit id, value) -> this step as the helper changes it for that value (Curse of the Empty Lord)
        self.owner = None         # the name of the owner variable for steps from a helper class

    def __repr__(self):
        return '<Step %s %s>' % (self.kind, self.name)


class Req(dict):
    """A condition node (a JSON dictionary). The object identity matters: Conditions with a latch are one state for all the places of use."""

    use = False  # an item Quest Helper frames in the bag

    def copy(self):
        c = Req(self)
        c.use = self.use
        return c

    def __hash__(self):
        return id(self)

    def __eq__(self, other):
        return self is other


def req(o, **kw):
    r = Req(o=o)
    r.update({k: v for k, v in kw.items() if v is not None and v is not False})
    return r


def flat(xs):
    out = []
    for x in xs:
        if isinstance(x, list):
            out += flat(x)
        else:
            out.append(x)
    return out


class Interp:
    def __init__(self, cls_name, classes):
        self.classes = classes            # the class name -> the parsed class
        self.main = classes[cls_name]
        self.env = {}
        self.shadowed = {}                # fields hidden by a method local of the same name (Holy Grail's finishQuest)
        self.stages = {}
        self.ret = None  # the value of the last plain 'return name;'
        self.unknown = []
        self.this_stack = []
        self.sections = []  # the section objects whose methods run now
        self.depth = 0
        self.variant = None  # (varbit id, value) while a varcase block runs for that value
        self.varied = []  # steps with per-value copies, split into conditional nodes after the run
        self.wrapped = []  # puzzle wrappers
        self.imports = dict(self.main['imports'])
        self.static_imports = dict(self.main['static_imports'])
        self.quest_name = ''

    # ------------------------------------------------------------ constants
    def const(self, cls, name):
        full = self.imports.get(cls, '')
        pkg = 'gv' if 'gameval' in full else 'api'
        tab = CONSTS.get('%s_%s' % (pkg, cls))
        if tab is None:
            tab = CONSTS.get('gv_' + cls) or CONSTS.get('api_' + cls)
        if tab is not None and name in tab:
            return tab[name]
        # a fallback: another namespace
        for alt in ('gv_', 'api_'):
            t = CONSTS.get(alt + cls)
            if t and name in t:
                return t[name]
        return None

    # ------------------------------------------------------------ execution
    def run(self):
        for f in self.main['fields']:
            self.stmt(f)
        if 'loadSteps' in self.main['methods'] or 'loadStep' not in self.main['methods']:
            self.call_method(self.main, 'loadSteps')
        else:
            # ComplexStateQuestHelper: one root step for every value of the quest variable
            self.call_method(self.main, 'loadStep')
            if isinstance(self.ret, Step):
                self.stages[0] = self.ret
        # A step changed per value of an in-game varbit becomes a conditional node: one copy per value, the unchanged step by default.
        for st in self.varied:
            base = self.clone(st, st.name)
            st.kind, st.default, st.subs = 'cond', base, []
            st.entries = [(req('vb', id=vid, v=n), c) for (vid, n), c in st.variants.items()]
        for w in self.wrapped:
            if (w.name or '').split('.')[-1] in OPEN_WRAPPERS:
                w.kind, w.default, w.entries, w.subs = 'cond', w.subs[0].default, w.subs[0].entries, w.subs[0].subs
        return self.stages

    def clone(self, st, name):
        c = Step(st.kind, name)
        c.default, c.entries, c.lock, c.subs, c.owner = st.default, list(st.entries), st.lock, list(st.subs), st.owner
        for attr in ('typ', 'wp', 'ids', 'text', 'items'):
            if hasattr(st, attr):
                setattr(c, attr, getattr(st, attr))
        return c

    def call_helper(self, cls, name, args):
        """A method of the quest called from its steps (A New Leaf's dennisStep): its parameters are bound for the call and
        it returns what it returns. A step it builds in a local variable is named by the caller's assignment."""
        params = cls.get('params', {}).get(name, [])
        saved = {p: self.env[p] for p in params if p in self.env}
        for p, a in zip(params, args):
            self.env[p] = a
        self.ret = None
        try:
            self.call_method(cls, name)
        finally:
            for p in params:
                self.env.pop(p, None)
            self.env.update(saved)
        ret, self.ret = self.ret, None
        # shortcut: a helper that assembles a conditional step (Jungle Potion's getReturnHerbStep, Monkey Madness I's
        # climbDownTo) stays unmodelled, because its inner steps have no lines yet; model it when those quests get them.
        if isinstance(ret, Req):  # The Blood Moon Rises' openedDoor(varp, bit)
            return ret
        if not isinstance(ret, Step) or ret.kind == 'cond':
            return None
        if ret.name in {s[1] for s in cls['methods'].get(name) or [] if s[0] == 'decl'}:
            ret.name = None
        return ret

    def call_method(self, cls, name, args=None):
        body = cls['methods'].get(name)
        if body is None:
            return None
        if self.depth > 20:
            return None
        self.depth += 1
        try:
            for s in body:
                self.stmt(s)
        finally:
            self.depth -= 1

    def stmt(self, s):
        k = s[0]
        if k == 'decl':
            _, name, init = s
            val = self.ev(init) if init is not None else None
            if self.depth > 0 and name in self.env:
                self.shadowed.setdefault(name, self.env[name])
            self.bind(name, val)
        elif k == 'block':
            before = dict(self.env)
            for x in s[1]:
                self.stmt(x)
            # Java block scope: a name declared in the block ends with it; assignments to outer names stay
            for x in s[1]:
                if x and x[0] == 'decl':
                    if x[1] in before:
                        self.env[x[1]] = before[x[1]]
                    else:
                        self.env.pop(x[1], None)
        elif k == 'checkcase':
            self.check_case(*s[1:])
        elif k == 'multi':
            for x in s[1]:
                self.stmt(x)
        elif k == 'assign':
            lhs, rhs = s[1], s[2]
            val = self.ev(rhs)
            if lhs[0] == 'name':
                self.bind(lhs[1], val)
            elif lhs[0] == 'field' and lhs[1] == ('name', 'this'):
                if lhs[2] in self.shadowed:
                    self.shadowed[lhs[2]] = val
                else:
                    self.bind(lhs[2], val)
            elif lhs[0] == 'index':
                pass
        elif k == 'varcase':
            # One block per value of a variable; a varbit read in game runs every block, each on its own copies of the steps it changes.
            val = self.env.get(s[1])
            for n, body in s[2]:
                if isinstance(val, VarbitOf):
                    self.variant = (val.vid, n)
                elif val != n:
                    continue
                try:
                    for x in body:
                        self.stmt(x)
                finally:
                    self.variant = None
        elif k == 'expr':
            self.ev(s[1])
        elif k == 'ret':
            self.ret = self.ev(s[1])

    def check_case(self, name, then, other):
        """Both sides of `if (x.check(client))`: a step that differs between them becomes a choice by the condition."""
        cond, before = self.env.get(name), self.env
        if not isinstance(cond, Req):
            return
        sides = []
        for body in (then, other):
            self.env = dict(before)
            for x in body:
                if x:
                    self.stmt(x)
            sides.append(self.env)
        self.env = before
        yes, no = sides
        for n in [*yes, *(n for n in no if n not in yes)]:
            a, b = yes.get(n), no.get(n)
            if a is b or not (isinstance(a, Step) or isinstance(b, Step)):
                continue
            if not (isinstance(a, Step) and isinstance(b, Step)):
                self.bind(n, a if isinstance(a, Step) else b)
                continue
            both = Step('cond')
            both.default, both.entries = b, [(cond, a)]
            if a.lock and b.lock:
                both.lock = req('or', a=[req('and', a=[cond, a.lock]), req('and', a=[req('nor', a=[cond]), b.lock])])
            self.bind(n, both)

    def bind(self, name, val):
        if name in WRITTEN:
            val = WRITTEN[name]()
        self.env[name] = val
        if isinstance(val, Step) and val.name is None:
            # a section's step is named after its section: two sections may each have a `talk`
            val.name = '%s.%s' % (self.sections[-1].name, name) if self.sections else name
        if isinstance(val, Section) and val.name is None:
            val.name = name

    # ------------------------------------------------------------ expressions
    def ev(self, e):
        if e is None:
            return None
        k = e[0]
        if k == 'assignx':
            self.stmt(('assign', e[1], e[2]))
            return self.ev(e[1])
        if k == 'lit':
            return e[1]
        if k == 'name':
            n = e[1]
            if n in self.env:
                return self.env[n]
            if n == 'this':
                return self.this_stack[-1] if self.this_stack else None
            return Unk(n)
        if k == 'field':
            return self.ev_field(e)
        if k == 'call':
            return self.ev_call(e)
        if k == 'new':
            return self.ev_new(e)
        if k == 'arr':
            return [self.ev(x) for x in e[1]]
        if k == 'cast':
            return self.ev(e[1])
        if k == 'bin':
            a, b = self.ev(e[2]), self.ev(e[3])
            if e[1] == '+' and (isinstance(a, str) or isinstance(b, str)):
                return '%s%s' % (a if a is not None else '', b if b is not None else '')
            try:
                return {'+': lambda: a + b, '-': lambda: a - b, '*': lambda: a * b, '/': lambda: a // b,
                        '|': lambda: a | b, '&': lambda: a & b}.get(e[1], lambda: Unk('bin'))()
            except Exception:
                return Unk('bin')
        if k == 'un':
            v = self.ev(e[2])
            if e[1] == '-' and isinstance(v, (int, float)):
                return -v
            return Unk('un')
        if k == 'tern':
            return Unk('tern')
        if k == 'lambda':
            return ('closure', e[1], e[2], e[3])
        if k == 'mref':
            return Unk('lambda')
        return Unk(str(e))

    def ev_field(self, e):
        obj, name = e[1], e[2]
        if obj[0] == 'name':
            cls = obj[1]
            if cls == 'this':
                return self.shadowed[name] if name in self.shadowed else self.env.get(name, Unk('this.' + name))
            if cls in self.env and not cls[0].isupper():
                v = self.env[cls]
                if isinstance(v, Section):
                    return v.env.get(name, Unk('field')) if v.env is not None else Unk('field')
                if isinstance(v, Step) and name in getattr(v, 'inner_env', {}):
                    return v.inner_env[name]
                if v is QUEST_REF:
                    return self.env.get(name, Unk('field'))
                return Unk('field')
            if cls == 'ItemCollections':
                ids = [self.const_item(n) for n in COLLECTIONS.get(name, [])]
                return Coll(name, [i for i in ids if i is not None])
            if cls in ('LogicType', 'Operation', 'Spellbook'):
                return Enum(cls, name)
            if cls == 'QuestVarbits':
                v = QUEST_VARBITS.get(name)
                return Enum('QuestVarbits', name) if v is None else Enum('QuestVarbits', name, v)
            if cls == 'QuestVarPlayer':
                v = QUEST_VARPLAYERS.get(name)
                return Enum('QuestVarPlayer', name) if v is None else Enum('QuestVarPlayer', name, v)
            if cls in ('Skill', 'QuestState', 'QuestHelperQuest', 'Prayer', 'ChatMessageType', 'Quest', 'Varbits', 'VarPlayer', 'VarbitID',
                       'VarPlayerID', 'ItemID', 'NpcID', 'ObjectID', 'NullObjectID', 'QHObjectID', 'InterfaceID'):
                v = self.const(cls, name)
                if v is not None:
                    return v
                return Enum(cls, name)
            return Unk('%s.%s' % (cls, name))
        if obj[0] == 'field' and obj[1][0] == 'name' and obj[1][1] == 'InterfaceID':
            v = IFACE.get('%s.%s' % (obj[2], name))
            return v if v is not None else Unk('InterfaceID.%s.%s' % (obj[2], name))
        if obj[0] == 'field' and obj[1][0] == 'name' and obj[1][1] in ('ItemID',):
            return Unk('field')
        return Unk('field')

    def const_item(self, name):
        for tab in ('gv_ItemID', 'api_ItemID'):
            if name in CONSTS.get(tab, {}):
                return CONSTS[tab][name]
        return None

    # ------------------------------------------------------------ new
    def ev_new(self, e):
        typ, args = e[1], [self.ev(a) for a in e[2]]
        if typ == 'WorldPoint':
            if len(args) == 3 and all(isinstance(a, int) for a in args):
                return WP(*args)
            return Unk('WorldPoint')
        if typ == 'Zone':
            return self.make_zone(args)
        if typ == 'PolyZone':
            return poly_zones([(p.x, p.y) for p in flat(args)], args[0][0].p)
        if typ in ('ArrayList', 'LinkedList', 'HashSet'):
            return list(flat(args[:1])) if args and isinstance(args[0], list) else []
        if typ in ('HashMap', 'LinkedHashMap', 'TreeMap', 'Builder'):
            return {}
        if typ == 'VarbitBuilder':
            return ('vbuilder', args[0]) if args and isinstance(args[0], int) else Unk('VarbitBuilder')
        if typ == 'ItemRequirement':
            return self.make_item(args)
        if typ == 'KeyringRequirement':
            return self.make_keyring(args, e[2])
        if typ == 'ItemRequirements':
            return self.make_items(args)
        if typ == 'Conditions':
            return self.make_conditions(args)
        if typ == 'ZoneRequirement':
            return self.make_zone_req(args)
        if typ == 'VarbitRequirement':
            return self.make_varbit(args)
        if typ == 'VarplayerRequirement':
            return self.make_varp(args)
        if typ == 'ChatMessageRequirement':
            return self.make_chat('chat', args)
        if typ == 'MesBoxRequirement':
            return self.make_chat('mes', args)
        if typ == 'DialogRequirement':
            return self.make_dialog(args)
        if typ == 'WidgetTextRequirement':
            return self.make_widget(args)
        if typ in ('WidgetPresenceRequirement', 'WidgetModelRequirement', 'WidgetSpriteRequirement'):
            return self.make_look(typ, args)
        if typ == 'SpellbookRequirement' and args and isinstance(args[0], Enum):
            return req('vb', id=4070, v=['NORMAL', 'ANCIENT', 'LUNAR', 'ARCEUUS'].index(args[0].name))
        if typ in ('WeightRequirement', 'FreeInventorySlotRequirement', 'PrayerPointRequirement'):
            ints = [a for a in args if isinstance(a, int) and not isinstance(a, bool)]
            if not ints:
                return req('?', d=typ)
            op = next((OPS[a.name] for a in args if isinstance(a, Enum) and a.name in OPS), '==') if typ == 'WeightRequirement' else '>='
            return req('self', w={'W': 'kg', 'F': 'free', 'P': 'pray'}[typ[0]], op=op, v=ints[0])
        if typ in ('NpcCondition', 'NpcRequirement'):
            return self.make_npc(args)
        if typ == 'NpcInteractingRequirement' and args and isinstance(args[0], int):
            # shortcut: the foe's presence, not whom it fights; replace if a quest has it present before the fight.
            return req('or', a=[self.make_npc([a]) for a in args]) if len(args) > 1 else self.make_npc(args)
        if typ == 'ObjectCondition':
            return self.make_obj(args)
        if typ == 'NpcHintArrowRequirement':
            # shortcut: the place argument (a tile or zone) is dropped; the game shows one hint arrow at a time.
            ids = [a for a in flat(args) if isinstance(a, int) and not isinstance(a, bool)]
            return req('hint', ids=ids) if ids else req('?', d=typ)
        if typ == 'InInstanceRequirement':
            # shortcut: true; the zone beside it already places the player (plugin positions are instance-mapped). Replace if a quest uses it alone.
            return req('true')
        if typ == 'TileIsLoadedRequirement' and args and isinstance(args[0], WP):
            # The player is always 16 tiles or more from the edge of the loaded scene, so a tile this near is loaded.
            p = args[0]
            return self.make_zone_req([Zone(p.x - 16, p.x + 16, p.y - 16, p.y + 16, 0, 3)])
        if typ == 'ItemOnTileConsideringSceneLoadRequirement' and isinstance(args[-1], WP):
            # On its tile until the player has been within 27 tiles and did not see it.
            p = args[-1]
            far = req('zone', z=[Zone(p.x - 27, p.x + 27, p.y - 27, p.y + 27, 0, 3).json()], out=1)
            return req('or', a=[far, self.make_ground(args)])
        if typ == 'ItemOnTileRequirement':
            return self.make_ground(args)
        if typ == 'SkillRequirement':
            return self.make_skill(args)
        if typ == 'QuestRequirement':
            return self.make_quest(args)
        if typ in ('QuestPointRequirement',):
            return req('qp', n=args[0] if args and isinstance(args[0], int) else None)
        if typ == 'RuneliteRequirement' and len(args) > 2 and isinstance(args[1], str) and (isinstance(args[2], Req) or args[2:3] == ['true'] and len(args) > 3 and isinstance(args[3], Req)):
            # (config, id[, "true"], condition): true for good once the condition was; Quest Helper keeps it per character, and so does the plugin
            return req('or', a=[next(a for a in args if isinstance(a, Req))], keep=args[1])
        if typ == 'RuneliteRequirement' and len(args) > 1 and args[1] in WRITTEN:
            return req('or', a=[WRITTEN[args[1]]()], keep=args[1])
        if typ in ('RuneliteRequirement', 'ManualRequirement', 'NpcHintArrowRequirement', 'NpcInteractingRequirement',
                   'PrayerRequirement', 'PrayerPointRequirement', 'InInstanceRequirement', 'FreeInventorySlotRequirement',
                   'CombatLevelRequirement', 'NoItemRequirement', 'MultiChatMessageRequirement', 'WidgetModelRequirement',
                   'ItemRequirementsOr', 'FollowerRequirement', 'NpcCondition2'):
            return req('?', d=typ)
        if typ == 'Requirement' or e[3] == 'anon':
            return req('?', d='anon')
        if typ in self.classes and typ != self.main['name'] and {'setup', 'mapSteps'} & set(self.classes[typ]['methods']) \
                and not str(self.classes[typ].get('extends') or '').endswith('Step'):
            return Section(typ)
        if typ in self.classes and typ != self.main['name']:
            return self.make_helper_step(typ, args)
        if typ in ('WidgetDetails', 'WidgetHighlight'):
            return Button(args)
        if typ.endswith('Step') or typ in ('ConditionalStep', 'QuestStep'):
            return self.make_step(typ, args, e)
        return Unk('new ' + typ)

    # ------------------------------------------------------------ requirements
    def make_zone(self, args):
        a = [x for x in args if not isinstance(x, str)]
        if not a:
            return Zone(1152, 3903, 2496, 4159, 0, 0)
        if len(a) == 2 and all(isinstance(x, WP) for x in a):
            p, q = a
            return Zone(min(p.x, q.x), max(p.x, q.x), min(p.y, q.y), max(p.y, q.y), min(p.p, q.p), max(p.p, q.p))
        if len(a) == 1 and isinstance(a[0], WP):
            p = a[0]
            return Zone(p.x, p.x, p.y, p.y, p.p, p.p)
        if len(a) >= 1 and isinstance(a[0], int):
            rid = a[0]
            x1 = ((rid >> 8) & 0xFF) << 6
            y1 = (rid & 0xFF) << 6
            plane = a[1] if len(a) > 1 and isinstance(a[1], int) else None
            return Zone(x1, x1 + 64, y1, y1 + 64, plane if plane is not None else 0, plane if plane is not None else 2)
        return Unk('Zone')

    def make_keyring(self, args, raw):
        """A key that may also sit on the keyring: the key item itself (KeyringCollection.X -> ItemID.Y)."""
        key = next((a[2] for a in raw if a[0] == 'field' and a[1] == ('name', 'KeyringCollection')), None)
        src = open(os.path.join(SP, 'quest-helper', 'src', 'main', 'java', 'com', 'questhelper', 'collections', 'KeyringCollection.java'), encoding='utf-8').read()
        m = key and re.search(r'\b%s\(ItemID\.(\w+)\)' % key, src)
        iid = m and (CONSTS.get('gv_ItemID') or {}).get(m.group(1))
        if not iid:
            return req('?', d='keyring')
        return req('item', nm=next((a for a in args if isinstance(a, str)), None), ids=[iid])

    def make_item(self, args):
        name = next((a for a in args if isinstance(a, str)), None)
        ids = []
        qty = 1
        equipped = False
        ints = []
        for a in args:
            if isinstance(a, Coll):
                ids += a.ids
            elif isinstance(a, list):
                ids += [x for x in flat(a) if isinstance(x, int)]
            elif isinstance(a, bool):
                equipped = a
            elif isinstance(a, int):
                ints.append(a)
        if not ids and ints:
            ids = [ints[0]]
            if len(ints) > 1:
                qty = ints[1]
        elif ids and ints:
            qty = ints[0]
        return req('item', nm=name, ids=ids or None, q=qty if qty != 1 else None, eq=equipped or None)

    def make_items(self, args):
        logic = next((a for a in args if isinstance(a, Enum)), None)
        reqs = [a for a in flat(args) if isinstance(a, Req)]
        op = 'and'
        if logic is not None and logic.name == 'OR':
            op = 'or'
        elif logic is not None and logic.name == 'NOR':
            op = 'nor'
        elif logic is not None and logic.name == 'NAND':
            op = 'nand'
        return req(op, a=reqs)

    def make_conditions(self, args):
        latch = False
        logic = 'and'
        reqs = []
        opq = None
        for a in args:
            if isinstance(a, bool):
                latch = a
            elif isinstance(a, Enum) and a.cls == 'LogicType':
                logic = a.name.lower()
            elif isinstance(a, Enum) and a.cls == 'Operation':
                opq = [OPS.get(a.name)]
            elif isinstance(a, int) and opq is not None and len(opq) == 1:
                opq.append(a)
            elif isinstance(a, list):
                reqs += [x for x in flat(a) if isinstance(x, (Req, Unk)) or x is None]
            elif isinstance(a, (Req, Unk)) or a is None:
                reqs.append(a)
        reqs = [r if isinstance(r, Req) else req('?', d=getattr(r, 'what', 'null')) if r is not None else req('true') for r in reqs]
        if opq and len(opq) == 2:
            return req('count', op=opq[0], q=opq[1], a=reqs, latch=latch)
        return req(logic, a=reqs, latch=latch)

    def make_zone_req(self, args):
        zones = []
        inside = True
        for a in flat(args):
            if isinstance(a, Zone):
                zones.append(a.json())
            elif isinstance(a, WP):
                zones.append([a.x, a.y, a.x, a.y, a.p, a.p])
            elif isinstance(a, bool):
                inside = a
            elif isinstance(a, str):
                pass
        if not zones:
            return req('?', d='zone')
        return req('zone', z=zones, **({} if inside else {'out': 1}))

    def make_varbit(self, args):
        a = [x for x in args if not isinstance(x, str)]
        if not a or not isinstance(a[0], int):
            return req('?', d='varbit')
        vid = a[0]
        rest = a[1:]
        op = '=='
        val = None
        bit = None
        for x in rest:
            if isinstance(x, Enum):
                op = OPS.get(x.name, '==')
        nums = [x for x in rest if isinstance(x, int) and not isinstance(x, bool)]
        bools = [x for x in rest if isinstance(x, bool)]
        if bools and nums:
            return req('vb', id=vid, bit=nums[0], set=1 if bools[0] else 0)
        if nums:
            val = nums[0]
        return req('vb', id=vid, op=op if op != '==' else None, v=val)

    def make_varp(self, args):
        a = [x for x in args if not isinstance(x, str) or False]
        if not a or not isinstance(a[0], int):
            return req('?', d='varp')
        vid = a[0]
        rest = [x for x in a[1:] if not isinstance(x, str)]
        op = '=='
        for x in rest:
            if isinstance(x, Enum):
                op = OPS.get(x.name, '==')
        bools = [x for x in rest if isinstance(x, bool)]
        nums = [x for x in rest if isinstance(x, int) and not isinstance(x, bool)]
        lists = [x for x in rest if isinstance(x, list)]
        if bools and nums:
            return req('vp', id=vid, bit=nums[0], set=1 if bools[0] else 0)
        if lists:
            return req('vp', id=vid, vs=[x for x in lists[0] if isinstance(x, int)], sh=nums[0] if nums else None)
        if len(nums) == 2 and not any(isinstance(x, Enum) for x in rest):
            return req('vp', id=vid, vs=[nums[0]], sh=nums[1])
        return req('vp', id=vid, op=op if op != '==' else None, v=nums[0] if nums else None)

    def make_chat(self, kind, args):
        msgs = [x for x in flat(args) if isinstance(x, str)]
        return req(kind, m=msgs)

    def make_dialog(self, args):
        """DialogRequirement(String... text) | (talker, text, mustBeActive) | (talker, mustBeActive, String... text)."""
        flat_args = list(args)
        bools = [x for x in flat_args if isinstance(x, bool)]
        strs = [x for x in flat(flat_args) if isinstance(x, str)]
        who = None
        text = strs
        if bools:
            # there is a boolean argument: the first line is the speaker's name
            if flat_args and isinstance(flat_args[0], str):
                who = flat_args[0]
                text = [x for x in flat(flat_args[1:]) if isinstance(x, str)]
        return req('dlg', m=text, who=who, act=bools[0] if bools else None)

    def make_look(self, typ, args):
        """(group, child[, index]) or a packed component, then the model or the sprite it must show."""
        ints = [x for x in args if isinstance(x, int) and not isinstance(x, bool)]
        shows = None if typ == 'WidgetPresenceRequirement' else ints.pop() if ints else None
        if ints and ints[0] > 65535:
            ints = [ints[0] >> 16, ints[0] & 0xFFFF, *ints[1:]]
        if len(ints) < 2 or (typ != 'WidgetPresenceRequirement' and shows is None):
            return req('?', d=typ)
        return req('look', id=ints[:3], w=None if shows is None else typ[6].lower(), v=shows)

    def make_widget(self, args):
        ints = [x for x in args if isinstance(x, int) and not isinstance(x, bool)]
        strs = [x for x in flat(args) if isinstance(x, str)]
        bools = [x for x in args if isinstance(x, bool)]
        if not ints or not strs:
            return req('?', d='widget')
        first = ints[0]
        if first > 65535:
            g, c = first >> 16, first & 0xFFFF
            rest = ints[1:]
        elif len(ints) >= 2:
            g, c = ints[0], ints[1]
            rest = ints[2:]
        else:
            return req('?', d='widget')
        return req('wt', g=g, c=c, m=strs, ch=1 if (bools and bools[0]) else None, cc=rest[0] if rest else None)

    def make_npc(self, args):
        a = [x for x in args if not isinstance(x, str)]
        if not a or not isinstance(a[0], int):
            return req('?', d='npc')
        z = None
        if len(a) > 1 and isinstance(a[1], WP):
            z = [a[1].x, a[1].y, a[1].x, a[1].y, a[1].p, a[1].p]
        elif len(a) > 1 and isinstance(a[1], Zone):
            z = a[1].json()
        return req('npc', id=a[0], z=z)

    def make_obj(self, args):
        a = list(args)
        ids = None
        if a and isinstance(a[0], int):
            ids = [a[0]]
        elif a and isinstance(a[0], list):
            ids = [x for x in a[0] if isinstance(x, int)]
        if not ids:
            return req('?', d='obj')
        z = None
        if len(a) > 1 and isinstance(a[1], WP):
            z = [a[1].x, a[1].y, a[1].x, a[1].y, a[1].p, a[1].p]
        elif len(a) > 1 and isinstance(a[1], Zone):
            z = a[1].json()
        return req('obj', ids=ids, z=z)

    def make_ground(self, args):
        it = next((a for a in args if isinstance(a, Req) and a.get('ids')), None)
        if not it and args and isinstance(args[0], int):
            it = {'ids': [args[0]]}
        wp = next((a for a in args if isinstance(a, WP)), None)
        if not it:
            return req('?', d='ground')
        # without a tile: the item lies anywhere in the scene
        return req('ground', ids=it['ids'], z=[wp.x, wp.y, wp.x, wp.y, wp.p, wp.p] if wp else None)

    def make_skill(self, args):
        sk = next((a for a in args if isinstance(a, Enum) and a.cls == 'Skill'), None)
        lv = next((a for a in args if isinstance(a, int) and not isinstance(a, bool)), None)
        if sk is None or lv is None:
            return req('?', d='skill')
        return req('skill', s=sk.name, l=lv)

    def make_quest(self, args):
        q = next((a for a in args if isinstance(a, Enum)), None)
        st = [a for a in args if isinstance(a, Enum)]
        if not st:
            return req('?', d='quest')
        qn = None
        state = 'FINISHED'
        for a in st:
            if a.cls == 'QuestHelperQuest':
                qn = a.name
            elif a.cls == 'QuestState':
                state = a.name
        return req('quest', q=qn, st=state)

    # ------------------------------------------------------------ steps
    def make_step(self, typ, args, e):
        if typ in ('ConditionalStep', 'ReorderableConditionalStep'):
            st = Step('cond')
            # new ConditionalStep(questHelper, step, [text], reqs...) — the second argument: the default step
            for a in args[1:]:
                if isinstance(a, Step):
                    st.default = a
                    break
            return st
        st = Step('leaf')
        st.typ = typ
        st.wp = next((a for a in args if isinstance(a, WP)), None)
        st.ids = [a for a in args[1:] if isinstance(a, int) and not isinstance(a, bool)]
        # An array of numbers: several people or objects of one step.
        st.alt = [a for x in args[1:] if isinstance(x, list) for a in flat(x) if isinstance(a, int) and not isinstance(a, bool)]
        st.text = next((a for a in args if isinstance(a, str)), None)
        st.items = [a for a in flat(args) if isinstance(a, Req)]
        if typ == 'WidgetStep':
            st.buttons = buttons(args[1:])
        if typ == 'PuzzleWrapperStep':
            self.wrapped.append(st)
            for a in args:
                if isinstance(a, Step):
                    st.subs.append(a)
            # The wrapped step holds the solution: its tile, ids and text, not the "work it out" hint.
            sol = next((s for s in st.subs if s.kind == 'leaf' and (getattr(s, 'wp', None) or getattr(s, 'text', None))), None)
            if sol:
                st.wp, st.ids, st.text = sol.wp, sol.ids or st.ids, sol.text or st.text
                st.buttons = getattr(sol, 'buttons', [])
                st.items, st.alt, st.solved = getattr(sol, 'items', []), getattr(sol, 'alt', []), sol.typ
        return st

    def make_helper_step(self, typ, args):
        """A helper step class (RumSmugglingStep and so on): we run its constructor in its own environment."""
        cls = self.classes[typ]
        st = Step('cond') if cls.get('extends') == 'ConditionalStep' else Step('leaf')
        st.helper = typ
        if st.kind == 'cond':
            st.helper = typ
        saved_env, saved_imports = self.env, self.imports
        env = dict(self.env)
        # the fields of the helper class: its own
        self.env = {}
        self.imports = dict(cls['imports'])
        self.this_stack.append(st)
        before_names = set()
        try:
            for f in cls['fields']:
                self.stmt(f)
            for s in cls['ctor']:
                self.ctor_stmt(cls, s, st)
            if typ == 'HerblorePuzzle':
                self.statues(st)
            if typ in COUNTED:
                self.counted(cls, st)
            if typ in OPEN_OWNERS:
                self.open_owner(cls, st)
        finally:
            self.this_stack.pop()
            inner = self.env
            self.env = saved_env
            self.imports = saved_imports
        # Constructor parameters are not bound, so super(questHelper, step) cannot see the step handed in. IncantationStep (Demon Slayer) is the one
        # helper whose whole job is to wrap that step: the default is the argument. Without it the machine ended in "?" once Silverlight was in the bag
        # and the cursor stayed on "give Sir Prysin the keys" (S3-03).
        # Any wrapper (IncantationStep, XericsLookoutStepper in A Kingdom Divided, which climbs to the step's floor) whose default it hides.
        if st.kind == 'cond' and st.default is None:
            st.default = next((a for a in args[1:] if isinstance(a, Step)), None)
        # the names of the inner steps get the owner's prefix (we learn it on assignment)
        st.inner_env = inner
        return st

    def statues(self, st):
        """While Guthix Sleeps: the helper fills in its 8 steps in the game, by the potion of each statue. The last herbs make 3 or 35;
        balance takes 4 and ends at 15."""
        st.default, st.entries = self.env['placeDolmens'], []
        for i, contents, x, y in STATUES:
            step = self.env['statue%d' % i] = Step('leaf', 'statue%d' % i)
            step.typ, step.wp, step.ids, step.text, step.items = 'ObjectStep', WP(x, y, 0), [], None, []  # 13 kinds of statue, and a line outlines 8 at most
            vb = lambda id, v: req('vb', id=id, v=v)
            done = [vb(contents, 35), vb(contents, 15), req('and', a=[vb(contents, 3), req('nor', a=[vb(10859 + i, 13)])])]
            st.entries.append((req('nor', a=done), step))

    def counted(self, cls, st):
        self.call_method(cls, 'setupSteps')
        varbit, first, held, without, after = COUNTED[st.helper]
        st.entries = [(req('vb', id=varbit, v=first + 5), self.env[after])] if after else []
        for given in range(5):
            for ids, step in held:
                st.entries.append((req('and', a=[req('vb', id=varbit, v=first + given), req('item', nm=step, ids=list(ids), q=5 - given if given < 4 else None)]), self.env[step]))
        st.default, st.kind = self.env[without], 'cond'

    def open_owner(self, cls, st):
        """updateSteps() as a choice: if (a.check(client) && !b.check(client)) startUpStep(x), nested, the first that holds."""
        self.call_method(cls, 'setupSteps')
        # int currentW = client.getVarbitValue(VarbitID.LOVAQUEST_PYLON_1);
        numbers = {name: self.const('VarbitID', bit) for name, bit in re.findall(r'int (\w+) = client\.getVarbitValue\(VarbitID\.(\w+)\);', cls['src'])}

        def cond(text):
            out = []
            for part in text.split('&&'):
                if m := re.fullmatch(r'\s*(\w+) == (\d+)\s*', part):
                    out.append(req('vb', id=numbers[m[1]], v=int(m[2])))
                    continue
                m = re.fullmatch(r'\s*(!?)(\w+)\.check\(client\)\s*', part)
                r = self.env.get(m[2]) if m else None
                assert isinstance(r, Req), (st.helper, text)
                out.append(req('nor', a=[r]) if m[1] else r)
            return out
        # Copies of one step in a list, filled by a loop: rebalanceW.add(new ObjectStep(..., ObjectID.LOVAQUEST_PYLON_1, new WorldPoint(1380, 3824, 2), "..."))
        for name, obj, x, y, z, text in re.findall(r'(\w+)\.add\(new ObjectStep\(getQuestHelper\(\), ObjectID\.(\w+), new WorldPoint\((\d+), (\d+), (\d+)\), "([^"]*)"', cls['src']):
            step = self.env[name] = Step('leaf', name)
            step.typ, step.wp, step.ids, step.text, step.items = 'ObjectStep', WP(int(x), int(y), int(z)), [self.const('ObjectID', obj)], text, []
        # Facts of several facts: solved.setShouldPass(solved1.check(client) && solved2.check(client))
        for name, all_ in re.findall(r'(\w+)\.setShouldPass\(((?:\s*(?:&&\s*)?\w+\.check\(client\))+)\);', cls['src']):
            self.env[name] = req('and', a=cond(all_))
        body = re.sub(r'//[^\n]*', '', cls['src'].split('void updateSteps()', 1)[1])
        toks = re.findall(r'if\s*\(((?:[^()]|\([^()]*\))*)\)|(else)\b|([{}])|startUpStep\((\w+)(?:\.get\(\d+\))?\);', body)
        at = 0

        def statement(guard):
            nonlocal at
            test, other, brace, name = toks[at]
            at += 1
            if brace:
                while toks[at][2] != '}':
                    statement(guard)
                at += 1
            elif test:
                statement(guard + cond(test))
                if toks[at][1]:
                    at += 1
                    statement(guard)
            elif name:
                st.entries.append((req('and', a=guard) if len(guard) > 1 else guard[0] if guard else None, self.env[name]))
        st.entries = []
        statement([])
        # The last part is for everything else, or the only one left.
        st.default = st.entries.pop()[1]
        st.kind = 'cond'

    def ctor_stmt(self, cls, s, st):
        # super(...) — the first: new ConditionalStep(..., defaultStep)
        if s[0] == 'expr' and s[1][0] == 'call' and s[1][1] is None and s[1][2] == 'super':
            args = [self.ev(a) for a in s[1][3]]
            if st.kind != 'cond':
                # super(questHelper, npc, point, text, ...) of a step that only adds dialogue (TellAboutMurder in Secrets of the North).
                st.typ = cls.get('extends') or st.typ
                st.wp = next((a for a in args if isinstance(a, WP)), None)
                st.ids = [a for a in args[1:] if isinstance(a, int) and not isinstance(a, bool)]
                st.text = next((a for a in args if isinstance(a, str)), None)
                st.items = [a for a in flat(args) if isinstance(a, Req)]
                return
            for a in args[1:]:
                if isinstance(a, Step):
                    st.default = a
                    break
            return
        self.stmt(s)

    def ev_call(self, e):
        obj, name, rawargs = e[1], e[2], e[3]
        # int pathID = client.getVarbitValue(VarbitID.X): the value is only known in game.
        if name == 'getVarbitValue' and obj == ('name', 'client') and rawargs:
            vid = self.ev(rawargs[0])
            return VarbitOf(vid) if isinstance(vid, int) else Unk('varbit')
        if name == 'fromRegion' and obj == ('name', 'WorldPoint'):
            region, x, y, plane = [self.ev(a) for a in rawargs]
            return WP(((region >> 8) << 6) + x, ((region & 255) << 6) + y, plane)
        # static logic helpers
        if obj is None:
            if name in ('and', 'or', 'nor', 'nand', 'not'):
                args = flat([self.ev(a) for a in rawargs])
                reqs = [a if isinstance(a, Req) else req('?', d='arg') for a in args]
                op = 'nor' if name in ('not', 'nor') else name
                return req(op, a=reqs)
            if name == 'super':
                return None
            if name in ('setupZones', 'setupRequirements', 'setupSteps', 'setupConditions', 'initializeRequirements', 'addSteps'):
                cls = self.current_class()
                if name == 'initializeRequirements':
                    for n in ('setupZones', 'setupRequirements'):
                        self.call_method(cls, n)
                else:
                    self.call_method(cls, name)
                return None
            if name == 'castleAction':
                # The step itself; the way to its room is worked out by The Blood Moon Rises' room network.
                return next((a for a in [self.ev(r) for r in rawargs] if isinstance(a, Step)), None)
            if name in self.current_class()['methods']:
                return self.call_helper(self.current_class(), name, [self.ev(a) for a in rawargs])
            if name == 'addStep' and self.this_stack:
                return self.add_step(self.this_stack[-1], [self.ev(a) for a in rawargs])
            if name in ('List', 'asList'):
                return flat([self.ev(a) for a in rawargs])
            return Unk('call ' + name)
        # this.steps.get(null) — the default step of the helper conditional step; TarnRoute (Lair of Tarn Razorlor) drops the `this.`
        if name == 'get' and self.this_stack and (obj == ('field', ('name', 'this'), 'steps') or (obj == ('name', 'steps') and 'steps' not in self.env)):
            return self.this_stack[-1].default
        # getQuestHelper().getQuest().getName() — the quest name
        if name == 'getName' and obj[0] == 'call' and obj[2] == 'getQuest':
            return self.quest_name
        if name == 'reverse' and obj[0] == 'name' and obj[1] in ('Lists', 'Collections'):
            xs = self.ev(rawargs[0])
            if obj[1] == 'Lists':
                return xs[::-1]
            xs.reverse()
            return None
        if name == 'getPoints' and obj[0] == 'field':
            return enum_points(obj[1][1], obj[2])
        if obj == ('name', 'ZoneRequirement') and name == 'square':
            a = [self.ev(x) for x in rawargs]
            return self.make_zone_req([Zone(min(a[0], a[3]), max(a[0], a[3]), min(a[1], a[4]), max(a[1], a[4]), a[2], a[5])])
        if obj == ('name', 'WidgetTextRequirement') and name == 'messageBox':
            return self.make_widget([(229 << 16) + 1, *(self.ev(x) for x in rawargs)])
        # List.of / Arrays.asList / ImmutableList.of
        if obj[0] == 'name' and obj[1] in ('List', 'Arrays', 'ImmutableList', 'Set', 'Collections') and name in ('of', 'asList', 'singletonList', 'copyOf'):
            return flat([self.ev(a) for a in rawargs])
        if obj[0] == 'name' and obj[1] == 'LogicHelper':
            return self.ev_call(('call', None, name, rawargs))
        if name == 'withCustomSpadeRequirement':
            return self.make_step('DigStep', [self.ev(a) for a in rawargs], e)
        # a static step factory: DigStep.withCustomSpadeRequirement(...) and so on
        if obj[0] == 'name' and obj[1].endswith('Step') and obj[1] not in self.env:
            for a in rawargs:
                self.ev(a)
            return Step('leaf')
        if obj[0] == 'name' and obj[1] == 'IntStream' and name in ('range', 'rangeClosed'):
            a = [self.ev(x) for x in rawargs]
            if len(a) == 2 and all(isinstance(x, int) for x in a):
                return ('range', a[0], a[1] + (1 if name == 'rangeClosed' else 0))
            return Unk('IntStream')
        target = self.ev(obj)
        args = [self.ev(a) for a in rawargs]
        return self.dispatch(target, name, args)

    def section_call(self, sec, name, args):
        """A section's method runs in the section's own fields, seeded with the main class's, so `quest.x` and plain x
        both read the quest; what it assigns stays the section's."""
        cls = self.classes[sec.typ]
        if name not in cls['methods']:
            return Unk('call ' + name)
        saved = self.env
        self.env = sec.env if sec.env is not None else dict(saved)
        self.env.setdefault('quest', QUEST_REF)  # Castle Drakan keeps it from its constructor
        for param, arg in zip(cls.get('params', {}).get(name, []), args):
            self.env[param] = QUEST_REF if arg is None else arg
        self.sections.append(sec)
        try:
            self.call_method(cls, name)
        finally:
            self.sections.pop()
            sec.env, self.env = self.env, saved
        return None

    def current_class(self):
        # inside a helper class — it; otherwise the main one
        if self.sections:
            return self.classes[self.sections[-1].typ]
        if self.this_stack and hasattr(self.this_stack[-1], 'helper'):
            return self.classes[self.this_stack[-1].helper]
        return self.main

    def dispatch(self, target, name, args):
        if isinstance(target, Section):
            return self.section_call(target, name, args)
        if isinstance(target, tuple) and target and target[0] == 'range' and name == 'forEach' and args and isinstance(args[0], tuple) and args[0][0] == 'closure':
            _, params, kind, body = args[0]
            for i in range(target[1], target[2]):
                if params:
                    self.env[params[0]] = i
                if kind == 'expr':
                    self.ev(body)
                else:
                    for st in body:
                        self.stmt(st)
            return None
        if isinstance(target, WP) and name in ('dx', 'dy', 'dz') and args and isinstance(args[0], int):
            return WP(target.x + args[0] * (name == 'dx'), target.y + args[0] * (name == 'dy'), target.p + args[0] * (name == 'dz'))
        if isinstance(target, Enum) and name == 'getId':
            return target.value if target.value is not None else Unk('getId')
        if isinstance(target, tuple) and target and target[0] == 'vbuilder':
            vid = target[1]
            if name == 'eq' and args and isinstance(args[0], int):
                return req('vb', id=vid, v=args[0])
            if name == 'ge' and args and isinstance(args[0], int):
                return req('vb', id=vid, op='>=', v=args[0])
            return Unk('vbuilder.' + name)
        if isinstance(target, Step):
            return self.step_call(target, name, args)
        if isinstance(target, dict) and not isinstance(target, Req):
            if name == 'put' and len(args) == 2 and isinstance(args[0], int):
                target[args[0]] = args[1]
                if target is self.env.get('steps') or True:
                    self.stages[args[0]] = args[1]
            # ImmutableMap.Builder chains put(...) and ends with build()
            return target if name in ('put', 'build') else None
        if isinstance(target, list):
            if name == 'add' and args:
                target.append(args[-1])
            elif name == 'addAll' and args and isinstance(args[0], list):
                target.extend(args[0])
            return None
        if isinstance(target, Req):
            return self.req_call(target, name, args)
        return Unk('call ' + name)

    def req_call(self, r, name, args):
        o = r.get('o')
        if o == 'item':
            if name == 'alsoCheckBank':
                c = r.copy()
                c['bank'] = 1
                return c
            if name == 'equipped':
                c = r.copy()
                c['eq'] = 1
                return c
            if name in ('quantity', 'withQuantity') and args and isinstance(args[0], int):
                c = r.copy()
                c['q'] = args[0]
                return c
            if name == 'addAlternates':
                ids = [x for x in flat(args) if isinstance(x, int)]
                for a in args:
                    if isinstance(a, Coll):
                        ids += a.ids
                r['ids'] = list(r.get('ids') or []) + ids
                return None
            if name == 'highlighted' or name == 'setHighlightInInventory':
                c = r.copy() if name == 'highlighted' else r
                c.use = name == 'highlighted' or args[:1] == [True]
                return c
            if name in ('hideConditioned', 'showConditioned', 'isNotConsumed', 'canBeObtainedDuringQuest', 'named', 'setTooltip',
                        'copy', 'setConditionToHide', 'setDisplayMatchedItemName', 'doNotAggregate', 'alsoCheckBank2'):
                return r
            return r
        if name == 'setHasPassed' or name == 'setText':
            return None
        return r

    def step_call(self, st, name, args):
        # Inside a varcase block for one varbit value the helper's changes go to that value's copy of the step.
        if self.variant and name in ('setWorldPoint', 'setText', 'addSubSteps', 'addSubStep'):
            if self.variant not in st.variants:
                st.variants[self.variant] = self.clone(st, '%s%d' % (st.name, self.variant[1]))
                if st not in self.varied:
                    self.varied.append(st)
            st = st.variants[self.variant]
            if name == 'setWorldPoint':
                st.wp = args[0] if len(args) == 1 and isinstance(args[0], WP) else WP(*args[:3]) if len(args) >= 3 else st.wp
                return st
            if name == 'setText':
                st.text = args[0] if args and isinstance(args[0], str) else st.text
                return st
        if name == 'addStep':
            # fluent: new ConditionalStep(...).addStep(a, x).addStep(b, y)
            self.add_step(st, args)
            return st
        if name in ('addTileMarker', 'addTileMarkers', 'addSafeSpot', 'addSafeSpots'):
            # A skull is a trap or a creaking board; a sword, a shield or a cross is a tile to use.
            kind = 's' if 'Safe' in name else 'd' if 'HEADICONS_PK' in str(getattr(args[-1], 'what', '')) else 't'
            st.marks = getattr(st, 'marks', []) + [(kind, a) for a in flat(args) if isinstance(a, WP)]
            return st
        if name == 'addIcon' and args and isinstance(args[0], int):
            st.icon = args[0]
            return st
        if name in ('addAlternateNpcs', 'addAlternateObjects'):
            st.alt = getattr(st, 'alt', []) + [a for a in flat(args) if isinstance(a, int)]
            return st
        if name == 'addWidgetHighlight':
            st.buttons = getattr(st, 'buttons', []) + buttons(args)
            return st
        if name == 'setLinePoints':
            st.way = args[0] if args and isinstance(args[0], list) else None
            return st
        if name == 'setLockingCondition' and args and isinstance(args[0], Req):
            st.lock = args[0]
            return None
        if name in ('addSubSteps', 'addSubStep'):
            for a in flat(args):
                if isinstance(a, Step):
                    st.subs.append(a)
            return None
        if name.startswith('puzzleWrapStep'):
            if getattr(st, 'helper', None) in OPEN_PUZZLES:
                return st
            w = Step('leaf')
            w.subs.append(st)
            self.wrapped.append(w)
            # The guide shows the puzzle's answer: the wrapper takes the wrapped step's place and text (The Final Dawn).
            for attr in ('typ', 'wp', 'ids', 'text', 'items', 'alt', 'icon'):
                if getattr(st, attr, None) is not None:
                    setattr(w, attr, getattr(st, attr))
            for a in flat(args):
                if isinstance(a, Step):
                    w.subs.append(a)
            return w
        if name == 'copy':
            c = Step(st.kind)
            c.default, c.entries, c.lock, c.subs = st.default, list(st.entries), st.lock, list(st.subs)
            for attr in ('typ', 'wp', 'ids', 'text', 'items', 'way', 'marks', 'buttons'):  # a copy keeps the original's place and text (Glouphrie's ladder)
                if hasattr(st, attr):
                    setattr(c, attr, getattr(st, attr))
            return c
        if name in ('addDialogStep', 'addDialogSteps', 'addDialogStepWithExclusion', 'addDialogStepWithExclusions'):
            # "A^B": the answer A does not count in a menu that has B.
            words = [a for a in flat(args) if isinstance(a, str)]
            st.say = getattr(st, 'say', []) + (['^'.join(words)] if 'Exclusion' in name else words)
            return st
        if name in ('addRequirement', 'addItemRequirements', 'setRequirements'):
            st.items = getattr(st, 'items', []) + [a for a in flat(args) if isinstance(a, Req)]
            return st
        # the other step methods are a "fluent" interface (they return the same step) or stubs
        return st

    def add_step(self, st, args):
        if not args:
            return None
        if len(args) == 1 and isinstance(args[0], Step) and args[0].kind == 'cond':
            sub = args[0]
            conds = [r for r, _ in sub.entries if isinstance(r, Req)]
            st.entries.append((req('or', a=conds), sub))
            return None
        if len(args) >= 2:
            cond, step = args[0], args[1]
            if not isinstance(step, Step):
                return None
            # An inline step (Murder Mystery: addStep(isUpstairs, new ObjectStep(..., ""))) is the wrapper's own action: its line.
            if step.kind == 'leaf' and not getattr(step, 'name', None) and getattr(st, 'name', None):
                step.name = st.name
            # Quest Helper keys a ConditionalStep's default step by null: addStep(null, x) replaces the default.
            if cond is None:
                st.default = step
                return None
            if not isinstance(cond, Req):
                cond = req('?', d=getattr(cond, 'what', 'cond'))
            st.entries.append((cond, step))
        return None


# ---------------------------------------------------------------- assembly
def collect_classes(cls_name, qdir):
    """The main class and the helper ones from the same package folder."""
    classes = {}
    main = os.path.join(SP, 'qh', cls_name + '.java')
    classes[cls_name] = parse_class(open(main, encoding='utf-8').read())
    d = os.path.join(SP, 'qhpkg', qdir)
    if os.path.isdir(d):
        # the package's own files and its sections/ folder (The Path of Glouphrie)
        for root, fn in [(root, fn) for root, _, names in os.walk(d) for fn in sorted(names)]:
            if fn.endswith('.java') and fn[:-5] != cls_name:
                src = open(os.path.join(root, fn), encoding='utf-8').read()
                if src.strip():
                    try:
                        c = parse_class(src)
                    except SyntaxError as e:  # a helper the parser cannot read (a puzzle solver) holds no steps
                        print('skipped %s: %s' % (fn, e), file=sys.stderr)
                        continue
                    c['src'] = src
                    classes[c['name'] or fn[:-5]] = c
    return classes
