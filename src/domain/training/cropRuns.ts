// Herb runs (OSRS Wiki Herb patch/Seeds and Farming runs): one seed in every open herb patch, harvested about 80 minutes later.
// The run grows the herb with the most net coins at the Farming level and live prices, and only one that pays (plus-or-zero).
// Trees, fruit trees and bird houses (xpRuns) grow on their own too: they give XP and cost coins.
import { cropRunsJson } from '../../data';
import { netSale } from '../market/ge';
import type { PriceView } from '../market/quotes';

interface Unlock { quest?: string; skill?: string; level?: number; diary?: string }
interface Patch { name: string; unlock: Unlock | null; tile: { x: number; y: number; plane: number }; url: string }
interface Crop { name: string; level: number; xp: number; growMinutes: number; kit: { name: string; count: number }[]; url: string }
interface XpRunData { id: string; here: string; title: string; skill: string; unlock: Unlock | null; tools: string[]; objects: number[]; coins: number; minutes: [number, number]; note: string; crops: Crop[]; places: Patch[] }
interface Herb { seed: string; level: number; product: string; plantXp: number; harvestXp: number; url: string }
const DATA = cropRunsJson as unknown as { growMinutes: number; runMinutes: [number, number]; herbsPerSeed: number; herbs: Herb[]; herbHere: string; herbTools: string[]; herbObjects: number[]; patches: Patch[]; xpRuns: XpRunData[] };

export interface HerbRun {
  herb: Herb;
  patches: readonly Patch[];
  /** Farming XP of the whole run: planting plus the average harvest. */
  xp: number;
  /** Coins after the seeds, the ultracompost and the exchange tax on the herbs. */
  net: number;
  /** Coins spent before the harvest: a seed and an ultracompost per patch. */
  cost: number;
  minutes: { fast: number; typical: number; slow: number };
  /** The herbs are ready again this many minutes after planting. */
  everyMinutes: number;
}

// The game and the Wiki spell some quest names differently (apostrophes, case).
const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** No unlock, a finished quest or the Farming level. A diary cannot be read, so its patch stays out. */
function unlocked(farming: number, questsDone: ReadonlySet<string>): (place: { unlock: Unlock | null }) => boolean {
  const done = new Set([...questsDone].map(key));
  return ({ unlock: u }) => !u || (u.quest ? done.has(key(u.quest)) : u.skill === 'farming' && farming >= (u.level ?? Infinity));
}

/** What a run takes from the bank: the kit of a place once per place, the tools once; what to do at a place, and the patches to outline in the game. */
export interface RunKit { each: { name: string; count: number }[]; tools: string[]; here: string; objects: number[] }

const hasSecateurs = (questsDone: ReadonlySet<string>) => [...questsDone].some((q) => key(q) === key('Fairytale I - Growing Pains'));

export const herbKit = (seed: string, questsDone: ReadonlySet<string>): RunKit => ({
  each: [{ name: seed, count: 1 }, { name: 'Ultracompost', count: 1 }],
  tools: [...DATA.herbTools, ...(hasSecateurs(questsDone) ? ['Magic secateurs'] : [])], here: DATA.herbHere, objects: DATA.herbObjects,
});

export const xpKit = ({ run, crop }: Pick<XpRun, 'run' | 'crop'>): RunKit => ({
  each: [...crop.kit, ...(run.coins ? [{ name: 'Coins', count: run.coins }] : [])], tools: run.tools, here: run.here, objects: run.objects,
});

export const openPatches = (farming: number, questsDone: ReadonlySet<string>): Patch[] => DATA.patches.filter(unlocked(farming, questsDone));

export interface XpRun { run: XpRunData; crop: Crop; places: readonly Patch[]; xp: number; cost: number }

/** The runs of a skill, each with the crop that gives the most XP for the time of a stop and the time its coins take to earn. */
export function xpRuns(skill: string, level: number, questsDone: ReadonlySet<string>, prices: PriceView, coinRate: number | null): XpRun[] {
  const open = unlocked(skill === 'farming' ? level : 0, questsDone);
  return DATA.xpRuns.filter(run => run.skill === skill && open(run)).flatMap(run => {
    const places = run.places.filter(open), stop = (run.minutes[0] + run.minutes[1]) / 2 / places.length;
    const priced = run.crops.filter(crop => crop.level <= level).map(crop => ({ crop,
      cost: crop.kit.reduce((sum, item) => sum + (prices.buy(item.name)?.price ?? NaN) * item.count, run.coins) })).filter(({ cost }) => !Number.isNaN(cost));
    if (!priced.length || !coinRate) return [];
    const pace = ({ crop, cost }: (typeof priced)[number]) => crop.xp / (stop + cost / coinRate);
    const best = priced.reduce((a, b) => (pace(b) > pace(a) ? b : a));
    return [{ run, crop: best.crop, places, xp: Math.round(best.crop.xp * places.length), cost: best.cost * places.length }];
  });
}

// shortcut: the Wiki's 8.8 herbs a seed include magic secateurs (+10%) and the Farming cape (+5%), which act on the chance to save a
// harvest life; dividing the average out is an approximation, replace with the Wiki farming calculator's yield model.
const herbsPerSeed = (questsDone: ReadonlySet<string>) => DATA.herbsPerSeed / 1.05 / (hasSecateurs(questsDone) ? 1 : 1.1);

export function herbRun(farming: number, questsDone: ReadonlySet<string>, prices: PriceView): HerbRun | null {
  const patches = openPatches(farming, questsDone), compost = prices.buy('Ultracompost')?.price;
  if (!patches.length || compost == null) return null;
  const herbs = herbsPerSeed(questsDone), [fast, slow] = DATA.runMinutes;
  let best: HerbRun | null = null;
  for (const herb of DATA.herbs) {
    const seed = prices.buy(herb.seed)?.price, sell = prices.sell(herb.product)?.price;
    if (herb.level > farming || seed == null || sell == null) continue;
    const net = Math.round(patches.length * (netSale(sell, 1, herb.product) * herbs - seed - compost));
    if (net < 0 || (best && net <= best.net)) continue;
    best = { herb, patches, net, cost: patches.length * (seed + compost), xp: Math.round(patches.length * (herb.plantXp + herbs * herb.harvestXp)), minutes: { fast, typical: (fast + slow) / 2, slow }, everyMinutes: DATA.growMinutes };
  }
  return best;
}
