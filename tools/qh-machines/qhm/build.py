"""Builds the Quest Helper machines of all the route quests: {route step: {'stages': {N: node}, 'nodes': {...}, 'reqs': {...}, 'alias': {...}}}."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from paths import WORK as SP, STEPS as STEPS_PATH  # noqa: E402
import interp as I  # noqa: E402
from interp import Req, Step, Interp, collect_classes  # noqa: E402

import quests as C  # noqa: E402  (the QUESTS table: route step -> (class, variable kind, number))


STEPS = json.load(open(STEPS_PATH, encoding='utf-8'))
QUEST_NAMES = {x['id']: x.get('title') or x.get('name') or '' for x in STEPS}


def cls_dir(cls):
    for d in os.listdir(os.path.join(SP, 'qhpkg')):
        if os.path.exists(os.path.join(SP, 'qhpkg', d, cls + '.java')):
            return d
    return ''


def all_steps(root, seen=None):
    seen = seen if seen is not None else set()
    out = []

    def walk(st):
        if not isinstance(st, Step) or id(st) in seen:
            return
        seen.add(id(st))
        out.append(st)
        if st.default is not None:
            walk(st.default)
        for _, ch in st.entries:
            walk(ch)
        for s in st.subs:
            walk(s)
        env = getattr(st, 'inner_env', None)
        if env:
            for v in env.values():
                if isinstance(v, Step):
                    walk(v)
    walk(root)
    return out


def rename_helpers(stages):
    """The steps of a helper class: name = "owner.name" (this is how the stage lines call them)."""
    seen = set()
    for st in stages.values():
        for s in all_steps(st, seen):
            env = getattr(s, 'inner_env', None)
            if env and s.name:
                for v, val in env.items():
                    if isinstance(val, Step):
                        base = val.name or v
                        if not base.startswith(s.name + '.'):
                            val.name = s.name + '.' + base


class Emitter:
    def __init__(self):
        self.reqs = {}
        self.req_key = {}
        self.nodes = {}
        self.node_key = {}
        self.refcount = {}
        self.unknown = {}

    # ---- counting the uses of conditions
    def count(self, r, seen_nodes=None):
        if isinstance(r, str) or r is None:
            return
        self.refcount[id(r)] = self.refcount.get(id(r), 0) + 1
        if self.refcount[id(r)] > 1:
            return
        for a in r.get('a', []):
            self.count(a)

    def count_step(self, st, seen):
        if id(st) in seen:
            return
        seen.add(id(st))
        for cond, ch in st.entries:
            self.count(cond)
            self.count_step(ch, seen)
        if st.lock is not None:
            self.count(st.lock)
        if st.default is not None:
            self.count_step(st.default, seen)

    # ---- output
    def req_ref(self, r):
        if r is None:
            return None
        if self.refcount.get(id(r), 1) >= 2 and r['o'] not in ('true',):
            if id(r) not in self.req_key:
                key = 'r%d' % (len(self.req_key) + 1)
                self.req_key[id(r)] = key
                self.reqs[key] = None  # a reservation: the recursion is safe, there are no cycles
                self.reqs[key] = self.req_plain(r)
            return self.req_key[id(r)]
        return self.req_plain(r)

    def req_plain(self, r):
        out = {}
        for k, v in r.items():
            if k == 'a':
                out['a'] = [self.req_ref(x) for x in v]
            elif k == 'd':
                out['d'] = v
                self.unknown[v] = self.unknown.get(v, 0) + 1
            else:
                out[k] = v
        if r['o'] == 'item' and not out.get('ids'):
            out['o'] = '?'
            out['d'] = 'item-no-id'
            self.unknown['item-no-id'] = self.unknown.get('item-no-id', 0) + 1
        return out

    def node_ref(self, st):
        if st.kind == 'leaf':
            d = {'s': st.name or '?'}
            if st.lock is not None:
                d['l'] = self.req_ref(st.lock)
            return d
        if id(st) in self.node_key:
            return self.node_key[id(st)]
        key = 'n%d' % (len(self.node_key) + 1)
        self.node_key[id(st)] = key
        self.nodes[key] = None
        d = {}
        if st.name:
            d['n'] = st.name
        d['c'] = [[self.req_ref(c), self.node_ref(ch)] for c, ch in st.entries]
        if st.default is None:
            d['d'] = {'s': '?'}
        else:
            d['d'] = self.node_ref(st.default)
        # A default the source writes at run time (While Guthix Sleeps' dolmens): the last step the node names.
        if d['d'] == {'s': '?'}:
            d['d'] = next((c for _, c in reversed(d['c']) if c != {'s': '?'}), d['d'])
        if st.lock is not None:
            d['l'] = self.req_ref(st.lock)
        self.nodes[key] = d
        return key


def alias_table(stages):
    alias = {}
    seen = set()
    for st in stages.values():
        for s in all_steps(st, seen):
            for sub in s.subs:
                if sub.name and s.name and sub.name != s.name:
                    alias.setdefault(sub.name, [])
                    if s.name not in alias[sub.name]:
                        alias[sub.name].append(s.name)
            # a nested conditional step: the container name for the line lookup
    return alias


def build_quest(step_id):
    cls, kind, vid = C.QUESTS[step_id]
    classes = collect_classes(cls, cls_dir(cls))
    it = Interp(cls, classes)
    it.quest_name = QUEST_NAMES.get(step_id, '')
    stages = it.run()
    rename_helpers(stages)
    em = Emitter()
    seen = set()
    for st in stages.values():
        if isinstance(st, Step):
            em.count_step(st, seen)
    out_stages = {}
    for n, st in sorted(stages.items()):
        if isinstance(st, Step):
            out_stages[str(n)] = em.node_ref(st)
    q = {'cls': cls, 'stages': out_stages, 'nodes': em.nodes, 'reqs': em.reqs, 'alias': alias_table(stages), 'unknown': em.unknown}
    part = C.PARTS.get(step_id)
    return take_part(q, part, step_id) if part is not None else q


def node_refs(nodes, ref):
    """The node a stage or child reference leads to, as a list (a leaf {'s': ...} leads to none)."""
    return [ref] if isinstance(ref, str) and ref in nodes else []


def req_refs(r, out):
    """Adds the shared condition keys ("rN") a condition uses, nested ones included."""
    if isinstance(r, str):
        out.add(r)
    elif isinstance(r, dict):
        for a in r.get('a', []):
            req_refs(a, out)


def take_part(q, part, step_id):
    """
    The part of a quest one route step covers (quests.PARTS): a list of variable values keeps those stages; a Quest Helper step name makes
    that step the root of every stage it is reached from. Nodes and conditions nothing reaches any more are dropped; the keys of the rest stay
    as emitted from the whole quest.
    """
    nodes, reqs = q['nodes'], q['reqs']
    if isinstance(part, str):
        named = [k for k, n in nodes.items() if n.get('n') == part]
        if len(named) != 1:
            raise ValueError('%s: Quest Helper step %s found %d time(s)' % (step_id, part, len(named)))
        stages = {}
        for value, ref in q['stages'].items():
            todo, seen = node_refs(nodes, ref), set()
            while todo:
                k = todo.pop()
                if k not in seen:
                    seen.add(k)
                    todo += [c for _, ch in nodes[k]['c'] for c in node_refs(nodes, ch)] + node_refs(nodes, nodes[k]['d'])
            if named[0] in seen:
                stages[value] = named[0]
    else:
        stages = {v: ref for v, ref in q['stages'].items() if int(v) in part}
    if not stages:
        raise ValueError('%s: the part %r leaves no stage' % (step_id, part))
    keep_nodes, keep_reqs = set(), set()
    locks = [ref['l'] for ref in stages.values() if isinstance(ref, dict) and 'l' in ref]
    todo = [k for ref in stages.values() for k in node_refs(nodes, ref)]
    while todo:
        k = todo.pop()
        if k in keep_nodes:
            continue
        keep_nodes.add(k)
        n = nodes[k]
        for cond, ch in n['c'] + [[None, n['d']]]:
            req_refs(cond, keep_reqs)
            todo += node_refs(nodes, ch)
            if isinstance(ch, dict) and 'l' in ch:
                locks.append(ch['l'])
        if 'l' in n:
            locks.append(n['l'])
    for lock in locks:
        req_refs(lock, keep_reqs)
    grew = True
    while grew:  # shared conditions made of other shared conditions
        before = len(keep_reqs)
        for k in list(keep_reqs):
            req_refs(reqs.get(k), keep_reqs)
        grew = len(keep_reqs) != before
    return dict(q, stages=stages, nodes={k: n for k, n in nodes.items() if k in keep_nodes},
                reqs={k: r for k, r in reqs.items() if k in keep_reqs})


def main():
    out = {}
    report = {}
    for sid in C.QUESTS:
        try:
            out[sid] = build_quest(sid)
        except Exception as ex:  # noqa: BLE001
            import traceback
            traceback.print_exc()
            report[sid] = repr(ex)
    json.dump(out, open(os.path.join(HERE, 'machines_raw.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    for sid, q in out.items():
        n_nodes = len(q['nodes'])
        n_reqs = len(q['reqs'])
        print(sid, q['cls'], 'stages', len(q['stages']), 'nodes', n_nodes, 'conditions', n_reqs, 'unknown', q['unknown'])
    if report:
        print('ERRORS', report)


if __name__ == '__main__':
    main()
