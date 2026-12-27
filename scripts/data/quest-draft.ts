// A quest draft: everything a new quest needs, assembled from machine-readable sources only. Quest Helper gives the
// stages, tiles, ids and step texts (tools/qh-machines/qhm/draft.py); the OSRS Wiki quest card gives requirements,
// rewards, items and opponents (quest-facts.ts). Nothing is invented: what no source confirms is listed in `unknown`,
// and an AI or a person may only rewrite the wording (`s`, labels, how to get an item), which the check then holds
// against these facts (scripts/check/check-quest-draft.ts).
import type { WikiItemDetail } from '../../src/types/index.ts';
import type { WikiArticle } from './wiki.ts';
import { templates } from './wiki.ts';
import { activityFacts, questFacts } from './quest-facts.ts';
import { walkRoutes, type SurfaceTopology } from '../../src/domain/travel/worldRouting.ts';

type Ref = string | { s: string };
interface QhNode { n?: string; c: [unknown, Ref][]; d: Ref }
export interface QhFacts {
  title: string; cls: string; var: [string, number]; revision: string;
  /** Quest Helper's own quest table says P2P: the Wiki quest card does not always carry a members field. */
  members: boolean;
  machine: { stages: Record<string, Ref>; nodes: Record<string, QhNode>; reqs: Record<string, unknown>; alias: Record<string, string[]> };
  unknown: Record<string, number>;
  steps: Record<string, { typ: string | null; wp: [number, number, number] | null; ids: number[]; text: string | null }>;
}
export interface DraftLine { t: string; s: string; k: string; at?: [number, number, number]; hl?: { npc?: number[]; obj?: number[] } }
export interface DraftItem { nameEn: string; amount: number; wikiItemId: number | null; howToGet: string | null; note?: string; heals?: number; anyOf?: string[]; inStep?: boolean }
export interface QuestDraft {
  quest: string; status: 'draft';
  sources: { questHelper: string; wiki: { title: string; revision: number }; quickGuide: { title: string; revision: number } | null };
  step: {
    title: string; type: 'quest'; qp: number; membersOnly: boolean; wikiUrl: string; quickGuideUrl: string;
    mapLocation: { x: number; y: number; plane: number; label: string } | null;
    npc: { nameEn: string } | null; itemsRequired: DraftItem[]; foes: string[];
  };
  stages: { var: [string, number]; route: RouteSection[]; stages: { at: number; do: DraftLine[] }[] };
  facts: ReturnType<typeof questFacts>;
  unknown: string[];
}

const FLOORS = ['ground floor', '1st floor', '2nd floor', '3rd floor'];

/** What one wiki template says as text, given the words after it. Templates that only draw something say nothing. */
function templateText(body: string, after: string): string {
  const [name, ...rest] = body.split('|').map((p) => p.trim());
  const args = rest.filter((p) => !/^\w+\s*=/.test(p));
  const named = (key: string) => rest.find((p) => p.startsWith(`${key}=`))?.slice(key.length + 1);
  switch (name.toLowerCase()) {
    case 'chat option': case 'chat options':
      // The Wiki writes each option with its menu number in front ("2I'm in search of a quest."), or the number alone.
      return `Dialogue: ${rest.filter(Boolean).map((p) => (/^\d$/.test(p) ? `option ${p}` : `"${p.replace(/^\d\s*/, '')}"`)).join(', ')}`;
    case 'fairycode': return args.join('').toUpperCase();
    case 'floornumber': case 'floor': return FLOORS[Number(named('uk'))] ?? '';
    case 'plink': case 'plinkt': case 'ilink': return named('txt') ?? args[0];
    case 'scp': return after.trimStart().toLowerCase().startsWith(args[0].toLowerCase()) ? args[1] ?? '' : [args[1], args[0]].filter(Boolean).join(' ');
    case 'coins': return `${args[0]} coins`;
    case 'overhead': case 'mes': return `"${args[0]}"`;
    case 'colour': case 'color': case 'wp': return args[args.length - 1];
    case '=': return '=';
    case 'nbsp': return ' ';
    default: return '';
  }
}

/** Pictures, tables and the full guide stay on the Wiki: a line says so instead of "below" or "on the right". */
const onWiki = (text: string): string => text
  .replace(/\(see (?:the |this )?(table|image|picture|map|minimap image)(?: below| on the right)?( for [^)]*)?\)/gi, (_, what: string, why = '') => `(see the ${what} on the Wiki${why})`)
  .replace(/\(see below\)/gi, '(see the Wiki)')
  .replace(/\b(image|picture|table|map) (?:below|(?:on|to) the right|on this page|pictured)(?=[\s.,)])/gi, '$1 on the Wiki')
  .replace(/\(pictured right\)/gi, '(on the Wiki)')
  .replace(/\bas shown in the image(?=[.,])/gi, 'as shown in the image on the Wiki')
  .replace(/\b(?:the )?full guide(?: here)?(?! on the Wiki)/gi, 'the full guide on the Wiki');

/** Wiki markup as plain text: links by their shown words, templates by what they say, chat options as the dialogue to pick. */
export function plain(text: string): string {
  let out = text.replace(/<!--.*?-->/g, '').replace(/&nbsp;/g, ' ').replace(/<br\s*\/?>/gi, ' ').replace(/<\/?(?:u|b|i|big|small|sup|sub|span|div|nowiki|poem)\b[^>]*>/gi, '')
    // A map icon keeps its name where the sentence speaks of "the icon"; other pictures say nothing.
    .replace(/\[\[File:([^\]|]*?)(?: map link)? icon\.png[^\]]*\]\](?= (?:map )?icon)/gi, '$1')
    .replace(/\(\[\[File:([^\]|]* icon)\.png[^\]]*\]\]\)/gi, '($1)').replace(/\[\[File:[^\]]*\]\]/gi, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
  for (let before = ''; before !== out;) {
    before = out;
    out = out.replace(/\{\{([^{}]*)\}\}/g, (all, body: string, at: number, whole: string) => templateText(body, whole.slice(at + all.length)));
  }
  // What a dropped template leaves behind: empty brackets and a space before the full stop.
  return onWiki(out.replace(/'{2,}/g, '').replace(/\(\s*\)| \((?:see [^()]* here|marked on [^()]* as)\)/g, '').replace(/([^\s([])(?=Dialogue: ["o])/g, '$1 ')
    // One label per line, after a full stop.
    .replace(/\bor Dialogue: /g, 'or ').replace(/([a-z0-9)\]])\s+(?=Dialogue:)/gi, '$1. ').replace(/\s+/g, ' ')
    .replace(/ ([.,)])(?![.\w])/g, '$1').trim());
}

/** Where the item can be had, in the words the route uses: the Grand Exchange first (owner 2026-11-09), then the
 * cheapest shop of its Wiki card, a free spawn, a drop. Null when no source is known. */
export function sourceLine(d: WikiItemDetail | undefined, onExchange: boolean): string | null {
  const shop = [...(d?.buyLocations ?? [])].sort((a, b) => a.price - b.price)[0];
  const from = shop ? `from ${shop.shopName.replace(/\.$/, '')}${shop.location ? ` in ${shop.location}` : ''} for ${shop.price} gp` : '';
  if (onExchange) return `Buy on the Grand Exchange${from ? `, or ${from}` : ''}.`;
  if (from) return `Buy ${from}.`;
  if (d?.freeSpawns?.length) return `Free spawn: ${d.freeSpawns[0]}.`;
  return d?.dropSources?.length ? `Dropped by ${d.dropSources[0].monster}.` : null;
}

/** The first link target of each bullet, with its leading count: "* 2 [[Rope]]s (note)" is 2 Rope. */
function bullets(text: string | undefined): { name: string; count: number; note: string }[] {
  return (text ?? '').split(/\r?\n/).flatMap((line) => {
    const link = /\[\[([^\]|#]+)/.exec(line);
    if (!/^\s*\*/.test(line) || !link) return [];
    const count = Number(/^\s*\*+\s*(\d+)/.exec(line)?.[1] ?? 1);
    return [{ name: link[1].trim(), count, note: plain(line.replace(/^\s*\*+/, '')) }];
  });
}

interface RouteSection { title: string; steps: string[]; items?: string; notes?: Record<number, string[]> }

/** The quick guide's walkthrough: its sections and top-level bullets, in order. Nested bullets are notes of the line above them. */
export function routeOf(wikitext: string): RouteSection[] {
  const out: RouteSection[] = [];
  let inside = false;
  for (const raw of wikitext.replace(/(?<=\S ?)\{\{Checklist\|/g, '\n$&').split(/\r?\n/)) {
    const head = /^(={2,5})\s*(.*?)\s*\1\s*$/.exec(raw);
    if (head?.[1] === '==') { inside = /^walkthrough$/i.test(head[2]); continue; }
    if (!inside) continue;
    if (head) { out.push({ title: plain(head[2]), steps: [] }); continue; }
    const [, bullet = '', body = ''] = /^\s*(?:\{\{Checklist\|)?\s*(\*[*#:]*)(.*)$/.exec(raw) ?? [];
    // The checklist's own closing braces end its last bullet; a template inside the bullet keeps its own.
    const count = (mark: string) => body.split(mark).length - 1;
    // What to carry for this part stands above its list, not in it.
    const carry = bullet ? null : /^\W*items? (required|needed|recommended)\b[^:]{0,30}:\W*(?:none\b\W*)?(.+)$/i.exec(plain(raw));
    if (carry && !/^none\W*$/i.test(carry[2]!)) {
      if (!out.length) out.push({ title: 'Walkthrough', steps: [] });
      const section = out[out.length - 1]!, items = `${/recommended/i.test(carry[1]!) ? 'Recommended: ' : ''}${carry[2]!.replace(/^[.\s]+/, '').trim()}`;
      section.items = section.items ? `${section.items} ${items}` : items;
    }
    const text = plain(count('}}') > count('{{') ? body.replace(/\}\}[^{}]*$/, '') : body);
    if (!text) continue;
    if (!out.length) out.push({ title: 'Walkthrough', steps: [] });
    const section = out[out.length - 1]!, above = section.steps.length - 1;
    if (bullet.length === 1 || above < 0) section.steps.push(text);
    else if (!/^\W*(?:for |ultimate )?ironm[ae]n/i.test(text)) ((section.notes ??= {})[above] ??= []).push(text);
  }
  return out.filter((section) => section.steps.length);
}

/** The item names of the quest card, for the item lookup before the draft is built. */
export const cardItems = (article: WikiArticle): string[] => bullets(templates(article.wikitext, 'Quest details')[0]?.items).map((b) => b.name);

/** The steps under one stage in the order a player meets them: Quest Helper lists the furthest progress first and the
 * first action as the default, so the default comes first and the conditions follow from the last to the first. */
export function stageOrder(machine: QhFacts['machine'], ref: Ref, seen = new Set<string>()): string[] {
  if (typeof ref !== 'string') return ref.s === '?' || seen.has(ref.s) ? [] : (seen.add(ref.s), [ref.s]);
  const node = machine.nodes[ref];
  if (!node || seen.has(ref)) return [];
  seen.add(ref);
  return [...stageOrder(machine, node.d, seen), ...[...node.c].reverse().flatMap(([, child]) => stageOrder(machine, child, seen))];
}

const itemConditions = (reqs: unknown, out = new Map<string, number>()): Map<string, number> => {
  if (Array.isArray(reqs)) reqs.forEach((r) => itemConditions(r, out));
  else if (reqs && typeof reqs === 'object') {
    const r = reqs as { o?: string; nm?: string; ids?: number[] };
    if (r.o === 'item' && r.nm && r.ids?.length) out.set(r.nm.toLowerCase(), r.ids[0]);
    Object.values(reqs).forEach((value) => itemConditions(value, out));
  }
  return out;
};

export interface DraftSources {
  qh: QhFacts; article: WikiArticle; guide: WikiArticle | null; retrievedAt: string;
  /** Item details by lower-case name (the item database or the Wiki item card) and the opponents the combat data has. */
  items: ReadonlyMap<string, WikiItemDetail>; foes: ReadonlySet<string>;
  /** The item ids the Grand Exchange trades (the price API's mapping). */
  tradeable: ReadonlySet<number>;
}

export function buildDraft({ qh, article, guide, retrievedAt, items, foes, tradeable }: DraftSources): QuestDraft {
  // An activity page (Knight Waves Training Ground) has no quest details: its prerequisites go on Step.activity by hand.
  const activity = !templates(article.wikitext, 'Quest details').length;
  const facts = activity ? activityFacts(article, ['DRAFT'], retrievedAt, { skills: {}, length: '' }) : questFacts(article, ['DRAFT'], retrievedAt);
  const details = templates(article.wikitext, 'Quest details')[0] ?? {};
  const unknown: string[] = [];
  if (activity) unknown.push('activity: no quest details; write Step.activity (skills, quests, length) by hand');
  const qhItems = itemConditions([qh.machine.reqs, qh.machine.nodes]);
  const itemsRequired = bullets(details.items).map(({ name, count, note }): DraftItem => {
    const detail = items.get(name.toLowerCase());
    const wikiItemId = qhItems.get(name.toLowerCase()) ?? detail?.id ?? null;
    // Coins need the reason they are paid: their first free spawn was written into 5 quests.
    const howToGet = name === 'Coins' ? null : sourceLine(detail, wikiItemId !== null && tradeable.has(wikiItemId));
    if (wikiItemId === null) unknown.push(`item "${name}": no id in Quest Helper or on its Wiki card`);
    if (!howToGet) unknown.push(`item "${name}": where to get it is not written`);
    return { nameEn: name, amount: count, wikiItemId, howToGet, ...(note !== name ? { note } : {}) };
  });
  const opponents = [...new Set(bullets(details.kills?.replace(/^(?!\s*\*)/gm, '*')).map((b) => b.name))];
  for (const foe of opponents) unknown.push(foes.has(foe) ? `fight "${foe}": not in the combat audit` : `fight "${foe}": no combat data`);
  const stages = Object.entries(qh.machine.stages).map(([value, ref]) => ({
    at: Number(value),
    do: stageOrder(qh.machine, ref).map((k): DraftLine => {
      const step = qh.steps[k];
      const text = step?.text ?? '';
      if (!step) unknown.push(`step "${k}": not among the Quest Helper steps`);
      else if (!step.wp) unknown.push(`step "${k}": Quest Helper gives no tile`);
      const hl = step?.ids.length && step.typ === 'NpcStep' ? { npc: step.ids } : step?.ids.length && step.typ === 'ObjectStep' ? { obj: step.ids } : null;
      return { t: text, s: text, k, ...(step?.wp ? { at: step.wp } : {}), ...(hl ? { hl } : {}) };
    }),
  })).sort((a, b) => a.at - b.at);
  for (const [what, count] of Object.entries(qh.unknown)) unknown.push(`Quest Helper condition "${what}" is not understood (${count})`);
  if (facts.requirements.unparsed) unknown.push(`requirement not reviewed: ${plain(facts.requirements.unparsed)}`);
  if (!facts.resourceFlow) unknown.push('what the quest uses up and hands out is not reviewed');
  if (!guide) unknown.push('no quick guide: the route text is empty');
  const start = /^(-?\d+)\s*,\s*(-?\d+)/.exec(details.startmap ?? '');
  if (!start) unknown.push('the quest card has no start tile');
  const npc = /\[\[([^\]|#]+)/.exec(details.start ?? '')?.[1] ?? null;
  const page = article.title.replaceAll(' ', '_');
  return {
    quest: article.title, status: 'draft',
    sources: { questHelper: qh.revision, wiki: { title: article.title, revision: article.revision }, quickGuide: guide ? { title: guide.title, revision: guide.revision } : null },
    step: {
      title: article.title, type: 'quest', qp: facts.rewards.questPoints, membersOnly: qh.members,
      wikiUrl: `https://oldschool.runescape.wiki/w/${page}`, quickGuideUrl: `https://oldschool.runescape.wiki/w/${page}/Quick_guide`,
      mapLocation: start ? { x: Number(start[1]), y: Number(start[2]), plane: 0, label: plain(details.start ?? '') } : null,
      npc: npc ? { nameEn: npc } : null, itemsRequired, foes: opponents,
    },
    stages: { var: qh.var, route: guide ? routeOf(guide.wikitext) : [], stages },
    facts, unknown: [...new Set(unknown)],
  };
}

/** Hold a draft, as edited, against its sources: `fails` are contradictions, the rest stays in the draft's `unknown`. */
export function checkDraft(draft: QuestDraft, qh: QhFacts): string[] {
  const fails: string[] = [];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (draft.sources.questHelper !== qh.revision) fails.push(`built from Quest Helper ${draft.sources.questHelper}, facts are ${qh.revision}`);
  if (!same(draft.stages.var, qh.var)) fails.push(`variable ${draft.stages.var} is not Quest Helper's ${qh.var}`);
  const values = Object.keys(qh.machine.stages).map(Number).sort((a, b) => a - b);
  // A step that only starts a quest (Legends' Quest) covers the first Quest Helper stages and earns no quest points.
  const startOnly = / \(the start only\)$/.test(draft.step.title);
  if (!same(draft.stages.stages.map((s) => s.at), startOnly ? values.slice(0, draft.stages.stages.length) : values)) fails.push(`stage values ${draft.stages.stages.map((s) => s.at)} are not Quest Helper's ${values}`);
  const names = new Map<string, string>();
  for (const stage of draft.stages.stages) {
    const allowed = new Set(stageOrder(qh.machine, qh.machine.stages[String(stage.at)] ?? { s: '?' }));
    for (const k of allowed) if (!stage.do.some((line) => line.k === k)) fails.push(`stage ${stage.at}: Quest Helper step "${k}" has no line`);
    for (const line of stage.do) {
      const step = qh.steps[line.k];
      const where = `stage ${stage.at} "${line.k}"`;
      if (!allowed.has(line.k) || !step) { fails.push(`${where}: not a Quest Helper step of this stage`); continue; }
      if (!same(line.at ?? null, step.wp)) fails.push(`${where}: tile ${line.at} is not Quest Helper's ${step.wp}`);
      for (const id of [...(line.hl?.npc ?? []), ...(line.hl?.obj ?? [])]) if (!step.ids.includes(id)) fails.push(`${where}: highlight ${id} is not a Quest Helper id`);
      if (!line.s.trim() || line.s.length > 70) fails.push(`${where}: the short line must be 1 to 70 characters, has ${line.s.length}`);
      if (!line.t.trim()) fails.push(`${where}: no full text`);
      // The game shows one name for one instruction, so the same full text keeps the same short line.
      const named = names.get(line.t);
      if (named !== undefined && named !== line.s) fails.push(`${where}: the same full text is short "${named}" elsewhere`);
      names.set(line.t, named ?? line.s);
    }
  }
  if (draft.step.membersOnly !== qh.members) fails.push(`members ${draft.step.membersOnly} is not Quest Helper's ${qh.members}`);
  if (draft.step.qp !== (startOnly ? 0 : draft.facts.rewards.questPoints)) fails.push(`quest points ${draft.step.qp} are not the quest card's ${draft.facts.rewards.questPoints}`);
  if (draft.facts.source.revision !== draft.sources.wiki.revision) fails.push('facts and step come from different Wiki revisions');
  for (const item of draft.step.itemsRequired) {
    if (!Number.isInteger(item.amount) || item.amount < 1) fails.push(`item "${item.nameEn}": amount ${item.amount}`);
    const known = draft.unknown.some((line) => line.startsWith(`item "${item.nameEn}": where`));
    if (!item.howToGet && !known) fails.push(`item "${item.nameEn}": no source and not listed as unknown`);
  }
  return fails;
}

export interface Replay { located: number; proven: number; unproven: string[]; unchecked: number; fails: string[] }

const CARDINAL = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;

/** A player walking the quest's located lines in stage order, over the planner's own surface collision data. A tile
 * with no walkable tile within 3 is a wrong coordinate (a fail). A covered surface leg with neither a route nor a reached
 * tile near its end is not proven: a boat, an entrance or a locked door may be the way. Upper floors, dungeons and
 * regions the data does not cover are counted as not checked, never as passed. */
export function replayStages(stages: QuestDraft['stages']['stages'], start: { x: number; y: number; plane: number } | null, topology: SurfaceTopology, walk = true): Replay {
  const out: Replay = { located: 0, proven: 0, unproven: [], unchecked: 0, fails: [] };
  const walkable = (x: number, y: number) => CARDINAL.some(([dx, dy]) => topology.canStep(x, y, dx, dy));
  let from = start;
  for (const stage of stages) for (const line of stage.do) {
    if (!line.at) continue;
    out.located++;
    const to = { x: line.at[0], y: line.at[1], plane: line.at[2] };
    const where = `stage ${stage.at} "${line.k}" ${line.at}`;
    // An object or a wall tile is fine (Quest Helper points at the thing), but it needs ground beside it.
    let ground = !topology.covers(to);
    for (let dx = -3; dx <= 3 && !ground; dx++) for (let dy = -3; dy <= 3 && !ground; dy++) ground = walkable(to.x + dx, to.y + dy);
    if (!ground) out.fails.push(`${where}: no walkable tile within 3`);
    else if (!walk || !from || !topology.covers(from) || !topology.covers(to)) out.unchecked++;
    else {
      const [route] = walkRoutes(topology, from, [to]);
      if (route.status === 'ESTIMATED' || route.nearest) out.proven++;
      else out.unproven.push(`${where}: no surface route from ${from.x},${from.y}`);
    }
    from = to;
  }
  return out;
}
