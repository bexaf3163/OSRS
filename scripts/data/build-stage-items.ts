// Builds src/data/generated/stageItems.json: until which quest line each item of a quest's list is needed, and how many of it, and the last
// line that fights each foe, so a used item or a won fight is not prepared again. Needs come from the Quest Helper steps (tools/qh-machines/qhm/stage_items.py) and from the lines' own words.
// A stage's own item list stays above both (stageScope). Run: npm run build-stage-items.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { nameKey } from '../../src/domain/items/itemKey.ts';
import type { ItemUntil, StepItemRequirement, QuestStages, Step } from '../../src/types/index.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = <T>(rel: string): T => JSON.parse(readFileSync(`${root}${rel}`, 'utf8')) as T;
type Use = readonly [stageAt: number, line: number, count: number];

const steps = read<Step[]>('src/data/authored/steps.json');
const stagesOf = read<{ quests: Record<string, QuestStages> }>('src/data/authored/questStages.json').quests;
/** By route step, quest variable value and Quest Helper step: the count and the ids of each item it needs. */
const needs = read<Record<string, Record<string, Record<string, number[][]>>>>('tools/qh-machines/work/stage_items.json');

const consumed = new Map(read<{ items: { stepIds: string[]; resourceFlow: { consumes: { name: string }[] } | null }[] }>('src/data/generated/questFacts.json').items
  .flatMap(quest => quest.stepIds.map(id => [id, new Set(quest.resourceFlow?.consumes.map(item => nameKey(item.name)))] as const)));

const words = (item: StepItemRequirement) => [item.nameEn, ...(item.anyOf ?? [])].map(name => name.toLowerCase().replace(/\s*\(.*\)|s$/g, ''));

const amountOf = (item: StepItemRequirement) => parseInt(String(item.amount), 10) || 1;

function usesOf(step: Step, item: StepItemRequirement, { stages }: QuestStages): Use[] {
  const uses: Use[] = [];
  for (const [value, byStep] of Object.entries(needs[step.id])) {
    const stage = stages.filter(s => s.at <= Number(value)).at(-1);
    for (const [name, items] of Object.entries(byStep)) {
      const need = items.find(([, ...ids]) => ids.includes(item.wikiItemId!));
      if (!stage || !need) continue;
      const lines = stage.do.flatMap((line, i) => (line.k === name ? [i] : []));
      // A helper step with no line of its own may run anywhere in the stage.
      uses.push(...(lines.length ? lines : [0, stage.do.length - 1]).map(i => [stage.at, i, need[0]] as const));
    }
  }
  const order = (a: Use, b: Use) => a[0] - b[0] || a[1] - b[1] || b[2] - a[2];
  const last = uses.sort(order).at(-1);
  if (!last && !consumed.get(step.id)?.has(nameKey(item.nameEn))) return [];
  // Lines that name the item later than the helper does still need one. With no helper need they are the only evidence, except in the
  // first stage, which only names what to bring.
  for (const stage of last ? stages : stages.slice(1)) stage.do.forEach((line, i) => {
    const use: Use = [stage.at, i, last ? 1 : amountOf(item)];
    if ((!last || order(last, use) < 0) && words(item).some(word => `${line.t} ${line.s ?? ''}`.toLowerCase().includes(word))) uses.push(use);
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

/** The last line that fights each foe. A fight line that names no foe keeps the ones before it, unless a listed fight follows it. */
function foesOf(step: Step, { stages, encounters }: QuestStages): Record<string, Spot> {
  const foes = [...new Set([...(step.foes ?? []), ...(step.threats ?? [])])].map(foe => ({ foe, name: foe.toLowerCase().replace(/^the |\s*\(.*\)|,.*/g, '') }));
  if (encounters?.length) return {};
  const lines = stages.flatMap(stage => stage.do.map((line, i) => ({ at: [stage.at, i] as Spot, text: `${line.t.replace(/ Dialogue:.*/, '')} ${line.s ?? ''}`.toLowerCase() })))
    .filter(line => FIGHT.test(line.text));
  const end = lines.at(-1);
  const unnamed = end && !foes.some(({ name }) => end.text.includes(name)) ? end.at : undefined;
  return Object.fromEntries(foes.flatMap(({ foe, name }) => {
    const own = lines.filter(line => line.text.includes(name)).at(-1)?.at;
    return own ? [[foe, later(own, unnamed)!]] : [];
  }));
}

/** Food is for the fights and for the lines that hurt. Null when a foe's last line is unknown. */
function foodUntil(step: Step, { stages }: QuestStages, foes: Record<string, Spot>): Spot | undefined {
  if ([...(step.foes ?? []), ...(step.threats ?? [])].some(foe => !foes[foe])) return undefined;
  const hurts = stages.flatMap(stage => stage.do.flatMap((line, i) => (line.mh || /\b(food|eat|hits?|damage|poison|trap|health|hitpoints)/i.test(line.t) ? [[stage.at, i] as Spot] : [])));
  return [...Object.values(foes), ...hurts].reduce<Spot | undefined>(later, undefined);
}

const quests: Record<string, Pick<QuestStages, 'until' | 'foesUntil'>> = {};
for (const step of steps) {
  const stages = stagesOf[step.id];
  if (step.type !== 'quest' || !stages) continue;
  const foesUntil = foesOf(step, stages), food = foodUntil(step, stages, foesUntil);
  const until = Object.fromEntries((step.itemsRequired ?? []).flatMap((item): [string, ItemUntil[]][] => {
    if (item.heals) return Object.keys(foesUntil).length && food ? [[nameKey(item.nameEn), [food]]] : [];
    // Fight kit of one bank trip follows the loadouts.
    if (item.phase || !item.wikiItemId || !needs[step.id]) return [];
    const uses = usesOf(step, item, stages);
    return uses.length ? [[nameKey(item.nameEn), untilOf(item, uses)]] : [];
  }));
  if (Object.keys(until).length || Object.keys(foesUntil).length) quests[step.id] = { until, foesUntil };
}
writeFileSync(`${root}src/data/generated/stageItems.json`, `${JSON.stringify({ source: 'Zoinkwiz/quest-helper', quests })}\n`);
const count = (key: 'until' | 'foesUntil') => Object.values(quests).reduce((n, q) => n + Object.keys(q[key] ?? {}).length, 0);
console.log(`Quests: ${Object.keys(quests).length}, items: ${count('until')}, foes: ${count('foesUntil')}.`);
