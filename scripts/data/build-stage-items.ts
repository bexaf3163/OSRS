// Builds src/data/generated/stageItems.json: until which quest line each item of a quest's list is needed, and how many of it, and the last
// line that fights each foe, so a used item or a won fight is not prepared again. Needs come from the Quest Helper steps (tools/qh-machines/qhm/stage_items.py) and from the lines' own words.
// A stage's own item list stays above both (stageScope). Run: npm run build-stage-items.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { nameKey } from '../../src/domain/items/itemKey.ts';
import type { ItemUntil, StepItemRequirement, QuestStages, Step } from '../../src/types/index.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = <T>(rel: string): T => JSON.parse(readFileSync(`${root}${rel}`, 'utf8')) as T;
const SOURCE = 'tools/qh-machines/work/stage_items.json';
// The Quest Helper export is not committed, so CI has nothing to compare with.
if (process.argv.includes('--check') && !existsSync(`${root}${SOURCE}`)) {
  console.log('Stage items: no Quest Helper export here, not compared.');
  process.exit(0);
}
type Use = readonly [stageAt: number, line: number, count: number];

const steps = read<Step[]>('src/data/authored/steps.json');
const stagesOf = read<{ quests: Record<string, QuestStages> }>('src/data/authored/questStages.json').quests;
/** By route step, quest variable value and Quest Helper step: the count and the ids of each item it needs. */
const needs = read<Record<string, Record<string, Record<string, number[][]>>>>(SOURCE);

const consumed = new Map(read<{ items: { stepIds: string[]; resourceFlow: { consumes: { name: string }[] } | null }[] }>('src/data/generated/questFacts.json').items
  .flatMap(quest => quest.stepIds.map(id => [id, new Set(quest.resourceFlow?.consumes.map(item => nameKey(item.name)))] as const)));

// Hand-ins that neither Quest Helper nor the line's words name, read from the quest's own lines.
const BY_HAND: Record<string, Record<string, readonly [stageAt: number, line: number]>> = {
  'S8-08': { coins: [45, 0] },
  'S8-09': { 'mort myre fungus': [5, 0] },
  'S9-05': { 'eye of newt': [1, 1], "greenman's ale": [1, 1], 'rotten tomato': [1, 1], 'fruit blast': [1, 0], ashes: [1, 0] },
  'S9-16': { 'shantay pass': [6, 0] },
  'S9-19': { 'air rune': [3, 3], 'mind rune': [3, 3] },
  'S9-25': { 'shantay pass': [15, 0] },
  'S9-40': { 'fire rune': [30, 4] },
  'S9-57': { 'raw mackerel': [165, 0] },
  'S9-64': { 'desert shirt': [20, 1], 'desert robe': [20, 1], vial: [20, 1] },
  'S9-68': { 'ball of wool': [11, 20] },
  'S9-71': { coins: [7, 0] },
  'S9-80': { coins: [90, 0] },
  'S9-88': { 'red dye': [5, 10], 'yellow dye': [5, 10], 'green dye': [5, 10], 'blue dye': [5, 10] },
  'S9-103': { 'iron bar': [34, 2] },
  'S9-121': { 'iron bar': [11, 33] },
  'S9-135': { 'cabbages(10)': [16, 8], 'potatoes(10)': [16, 8], 'onions(10)': [16, 8] },
  'S9-138': { 'air rune': [60, 0], 'fire rune': [60, 0], 'chaos rune': [60, 0] },
  'S9-146': { coins: [1, 4] },
  'S9-149': { 'tattered sun page': [1, 4], 'tattered moon page': [1, 4], 'tattered temple page': [1, 4] },
};
/** Ammunition, runes and potions with no line of their own go with the fights, as food does. */
const FIGHT_SUPPLY = /( rune| arrow|bolts( \(e\))?|potion\(4\))$/;

const singular = (text: string) => text.toLowerCase().replace(/s\b/g, '');
const names = (line: { t: string; s?: string }, item: StepItemRequirement) => [item.nameEn, ...(item.anyOf ?? [])]
  .some(name => ` ${singular(`${line.t.replace(/ Dialogue:.*/, '')} ${line.s ?? ''}`)}`.includes(` ${singular(name.replace(/\s*\(.*\)/, ''))}`));

const amountOf = (item: StepItemRequirement) => parseInt(String(item.amount), 10) || 1;

function usesOf(step: Step, item: StepItemRequirement, { stages }: QuestStages): Use[] {
  const uses: Use[] = [], noLine: Use[] = [];
  for (const [value, byStep] of Object.entries(needs[step.id])) {
    const stage = stages.filter(s => s.at <= Number(value)).at(-1);
    for (const [name, items] of Object.entries(byStep)) {
      const need = items.find(([, ...ids]) => ids.includes(item.wikiItemId!));
      if (!stage || !need) continue;
      const lines = stage.do.flatMap((line, i) => (line.k === name ? [i] : []));
      (lines.length ? uses : noLine).push(...(lines.length ? lines : [0, stage.do.length - 1]).map(i => [stage.at, i, need[0]] as const));
    }
  }
  // A helper step with no line of its own may run anywhere in its stage, unless a line of that stage uses the item too.
  uses.push(...noLine.filter(([at]) => !uses.some(use => use[0] === at)));
  const order = (a: Use, b: Use) => a[0] - b[0] || a[1] - b[1] || b[2] - a[2];
  const last = uses.sort(order).at(-1);
  if (!last && !consumed.get(step.id)?.has(nameKey(item.nameEn))) return [];
  // Lines that name the item later than the helper does still need one. With no helper need they are the only evidence, except in the
  // first stage, which only names what to bring.
  for (const stage of last ? stages : stages.slice(1)) stage.do.forEach((line, i) => {
    const use: Use = [stage.at, i, last ? 1 : amountOf(item)];
    if ((!last || order(last, use) < 0) && names(line, item)) uses.push(use);
  });
  return uses.sort(order).filter((use, i) => use[0] !== uses[i - 1]?.[0] || use[1] !== uses[i - 1][1]);
}

/** The whole amount until the first use, then the largest count a line still ahead needs. Counts that do not add up to the amount explain
 * only a part of it (runes for the fights), so the whole amount stays until the last use. */
function untilOf(item: StepItemRequirement, uses: Use[]): ItemUntil[] {
  const amount = amountOf(item), until: ItemUntil[] = [];
  const explained = uses.reduce((sum, use) => sum + use[2], 0) >= amount;
  uses.forEach(([at, line], i) => {
    const count = i && explained ? Math.min(amount, Math.max(...uses.slice(i).map(use => use[2]))) : amount;
    if (until.length && (until.at(-1)![2] ?? amount) === count) until.pop();
    until.push(count === amount ? [at, line] : [at, line, count]);
  });
  return until;
}

type Spot = readonly [stageAt: number, line: number];
const FIGHT = /\b(kill|defeat|fight|slay|battle|attack|beat|boss|combat)/i;
const later = (a: Spot | undefined, b: Spot | undefined) => (!a || (b && (b[0] - a[0] || b[1] - a[1]) > 0) ? b : a);

/** Quest Helper's name of a step in words: "Shoot the Leviathan" is its killLeviathan. */
const wordsOf = (key = '') => /^(kill|defeat|fight|slay|survive|battle|beat)[A-Z\d].*/.exec(key.split('.').at(-1)!)?.[0].replace(/^survive/, 'fight').replace(/([A-Z])/g, ' $1') ?? '';

/** The end of a quest once all is won: only talking and walking is left. */
const HOMEWARD = /^(talk|speak|return|report|tell|watch|finish|claim|give|bring|read|enter|leave|exit|cross|climb|go (to|up|down|back))\b/i;
const WORK = /\b(use|dig|search|mine|cut|chop|light|pick|open|make|mix|cook|fill|buy|collect|take|get|fish|craft|smith|plant|rake|cast|shoot|equip|put)\b/i;

const linesOf = (stages: QuestStages['stages']) => stages.flatMap(stage => stage.do.map((line, i) =>
  ({ at: [stage.at, i] as Spot, line, text: `${line.t.replace(/ Dialogue:.*/, '')} ${line.s ?? ''} ${wordsOf(line.k)}`.toLowerCase() })));
/** The last line before only the way home is left. */
const lastWork = (stages: QuestStages['stages']): Spot | undefined =>
  linesOf(stages).filter(({ line, text }) => line.mh || FIGHT.test(text) || WORK.test(line.s ?? line.t) || !HOMEWARD.test(line.s ?? line.t)).at(-1)?.at;
/** Needed on the way home too: to talk to a ghost, to pass a gate, to climb or to see. */
const ON_THE_WAY = /speak amulet|shantay|waterskin|climbing boots|dramen|lantern|candle|torch|rope|visibility|passage|teleport|certificate|greegree|ice gloves|token|keris|kitten|coins/i;

/**
 * The last line that fights each foe. A fight line that names no foe keeps the ones before it, unless a listed fight follows it.
 * A foe that no line names counts until only the way home is left: at "Talk to Alec Kincade" the plan still trained for Galvek (Dragon Slayer II).
 */
function foesOf(step: Step, { stages, encounters }: QuestStages): Record<string, Spot> {
  const foes = [...new Set([...(step.foes ?? []), ...(step.threats ?? [])])].map(foe => ({ foe, name: foe.toLowerCase().replace(/^the |\s*\(.*\)|,.*/g, '') }));
  const all = linesOf(stages);
  const lines = all.filter(line => FIGHT.test(line.text)), names = (text: string) => foes.some(({ name }) => ` ${text}`.includes(` ${name}`));
  const end = lines.at(-1), unnamed = end && !names(end.text) ? end.at : undefined;
  const busy = lastWork(stages);
  return Object.fromEntries(foes.flatMap(({ foe, name }) => {
    const through = encounters?.find(encounter => encounter.foe === foe)?.throughLine;
    // Fight lines that follow at once without a name are still this foe's: "Hit him after each slam" (Duke Sucellus).
    let at = lines.map(line => ` ${line.text}`.includes(` ${name}`)).lastIndexOf(true);
    while (at >= 0 && lines[at + 1] && !names(lines[at + 1].text) && lines[at + 1].at[0] === lines[at].at[0] && lines[at + 1].at[1] - lines[at].at[1] < 4) at++;
    const own = through ? all.filter(({ line }) => line.k === through).at(-1)?.at : later(lines[at]?.at, unnamed);
    return own ?? busy ? [[foe, (own ?? busy)!]] : [];
  }));
}

/** Food is for the fights and for the lines that hurt. Null when a foe's last line is unknown. */
function foodUntil(step: Step, { stages }: QuestStages, foes: Record<string, Spot>): Spot | undefined {
  if ([...(step.foes ?? []), ...(step.threats ?? [])].some(foe => !foes[foe])) return undefined;
  const hurts = stages.flatMap(stage => stage.do.flatMap((line, i) => (line.mh || /\b(food|eat(ing)?|hits?|damaged?|poison(ed|ous)?|traps?|health|hitpoints)\b/i.test(line.t) ? [[stage.at, i] as Spot] : [])));
  return [...Object.values(foes), ...hurts].reduce<Spot | undefined>(later, undefined);
}

const quests: Record<string, Pick<QuestStages, 'until' | 'foesUntil' | 'portions'>> = {};
for (const step of steps) {
  const stages = stagesOf[step.id];
  if (step.type !== 'quest' || !stages) continue;
  const foesUntil = foesOf(step, stages), food = foodUntil(step, stages, foesUntil);
  const until = Object.fromEntries((step.itemsRequired ?? []).flatMap((item): [string, ItemUntil[]][] => {
    const key = nameKey(item.nameEn), hand = BY_HAND[step.id]?.[key];
    if (hand) return [[key, [hand]]];
    if (item.heals) return Object.keys(foesUntil).length && food ? [[key, [food]]] : [];
    // Fight kit of one bank trip follows the loadouts.
    if (item.phase || !item.wikiItemId || !needs[step.id]) return [];
    const uses = usesOf(step, item, stages), last = Object.values(foesUntil).reduce<Spot | undefined>(later, undefined);
    // More than its lines use is for the fights: 1 fire rune opens the wall, and 49 are cast at the Dagannoth Mother behind it.
    const rest = amountOf(item) - uses.reduce((sum, use) => sum + use[2], 0);
    if (uses.length && last && rest > 0 && / rune$/.test(item.nameEn) && later([uses.at(-1)![0], uses.at(-1)![1]], last) === last) uses.push([...last, rest]);
    if (uses.length) return [[key, untilOf(item, uses)]];
    return FIGHT_SUPPLY.test(item.nameEn) && Object.keys(foesUntil).length && food ? [[key, [food]]] : [];
  }));
  // By the last word too: "essence (rune or pure)" is Rune essence.
  // What no line uses ends with the quest's work: the last talk of Dragon Slayer II asked for a Rune crossbow and a machete.
  const work = lastWork(stages.stages), home = work ? linesOf(stages.stages).filter(({ at }) => later(work, at) === at && at !== work) : [];
  for (const item of work && home.length ? step.itemsRequired ?? [] : []) {
    if (!until[nameKey(item.nameEn)] && !ON_THE_WAY.test(item.nameEn) && !home.some(({ text }) => text.includes(singular(item.nameEn).split(' ').at(-1)!))) until[nameKey(item.nameEn)] = [[...work!]];
  }
  const parts = stages.stages.flatMap(stage => stage.do.filter(line => /bring them all at once|only have some/i.test(line.t)));
  const portions = (step.itemsRequired ?? [])
    .filter(item => consumed.get(step.id)?.has(nameKey(item.nameEn)) && parts.some(line => names(line, item))).map(item => nameKey(item.nameEn));
  if (Object.keys(until).length || Object.keys(foesUntil).length) quests[step.id] = { until, foesUntil, ...(portions.length ? { portions } : {}) };
}
const out = `${root}src/data/generated/stageItems.json`, text = `${JSON.stringify({ source: 'Zoinkwiz/quest-helper', quests })}\n`;
// check-data runs this: a new item or line of a quest moves what is needed until when.
if (process.argv.includes('--check')) {
  if (readFileSync(out, 'utf8').replaceAll('\r\n', '\n') !== text) { console.error('src/data/generated/stageItems.json is out of date: npm run build-stage-items'); process.exit(1); }
} else writeFileSync(out, text);
const count = (key: 'until' | 'foesUntil') => Object.values(quests).reduce((n, q) => n + Object.keys(q[key] ?? {}).length, 0);
console.log(`Quests: ${Object.keys(quests).length}, items: ${count('until')}, foes: ${count('foesUntil')}.`);
