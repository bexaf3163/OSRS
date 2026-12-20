// Herb runs (OSRS Wiki Herb patch/Seeds and Farming runs): one seed in every open herb patch, harvested about 80 minutes later.
// The run grows the herb with the most net coins at the Farming level and live prices, and only one that pays (plus-or-zero).
import { cropRunsJson } from '../../data';
import { netSale } from '../market/ge';
import type { PriceView } from '../market/quotes';

interface Patch { name: string; unlock: { quest?: string; skill?: string; level?: number; diary?: string } | null; tile: { x: number; y: number; plane: number }; url: string }
interface Herb { seed: string; level: number; product: string; plantXp: number; harvestXp: number; url: string }
const DATA = cropRunsJson as unknown as { growMinutes: number; runMinutes: [number, number]; herbsPerSeed: number; herbs: Herb[]; patches: Patch[] };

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

/** Patches open to the player: no unlock, a finished quest or the Farming level. A diary cannot be read, so its patch stays out. */
export function openPatches(farming: number, questsDone: ReadonlySet<string>): Patch[] {
  const done = new Set([...questsDone].map(key));
  return DATA.patches.filter(({ unlock: u }) => !u || (u.quest ? done.has(key(u.quest)) : u.skill === 'farming' && farming >= (u.level ?? Infinity)));
}

// shortcut: the Wiki's 8.8 herbs a seed include magic secateurs (+10%) and the Farming cape (+5%), which act on the chance to save a
// harvest life; dividing the average out is an approximation, replace with the Wiki farming calculator's yield model.
const herbsPerSeed = (questsDone: ReadonlySet<string>) => DATA.herbsPerSeed / 1.05 / ([...questsDone].some((q) => key(q) === key('Fairytale I - Growing Pains')) ? 1 : 1.1);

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
