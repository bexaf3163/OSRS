// Builds src/data/generated/stageItems.json: until which quest line each item of a quest's list is needed, and how many of it, so a used
// item is not asked for again. Needs come from the Quest Helper steps (tools/qh-machines/qhm/stage_items.py) and from the lines' own words.
// A quest whose stages carry their own item lists is left out. Run: npm run build-stage-items.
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

const quests: Record<string, Record<string, ItemUntil[]>> = {};
for (const step of steps) {
  const stages = stagesOf[step.id];
  if (!stages || !needs[step.id] || stages.stages.some(stage => stage.items)) continue;
  const rows = (step.itemsRequired ?? []).flatMap(item => {
    // Fight kit and food follow the fights (encounters), not the hand-ins.
    if (item.phase || item.heals || !item.wikiItemId) return [];
    const uses = usesOf(step, item, stages);
    return uses.length ? [[nameKey(item.nameEn), untilOf(item, uses)] as const] : [];
  });
  if (rows.length) quests[step.id] = Object.fromEntries(rows);
}
writeFileSync(`${root}src/data/generated/stageItems.json`, `${JSON.stringify({ source: 'Zoinkwiz/quest-helper', quests })}\n`);
console.log(`Quests: ${Object.keys(quests).length}, items: ${Object.values(quests).reduce((n, q) => n + Object.keys(q).length, 0)}.`);
