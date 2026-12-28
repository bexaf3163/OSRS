import { methodById } from './methods';
import { GRAND_EXCHANGE } from './plan';
import type { Flow, FundingMethod, Place } from './types';

export type Work = Pick<FundingMethod, 'guide'> & { clicks?: WorkClicks } & Partial<Pick<FundingMethod, 'family' | 'inputs' | 'outputs'>> & { spot?: Place };
/** Coins the planner finds outside the catalogue (planning/earn.ts), by their source. */
const OTHER_WORK: Record<string, Work> = {
  grave: { guide: [
    { kind: 'perform', text: 'Go back to where you died. After a boss fight the grave stands outside its room.' },
    { kind: 'perform', text: 'Loot the grave: it can be reached from 7 tiles away.' },
  ], clicks: { npcs: ['Grave'] } },
  office: { guide: [
    { kind: 'perform', text: "Enter Death's Domain." },
    { kind: 'perform', text: 'Right-click Death and choose Collect.' },
  ], clicks: { npcs: ['Death'], objects: ["Death's Domain"] } },
  heldProducts: { spot: GRAND_EXCHANGE, guide: [{ kind: 'sell', text: 'Withdraw them from the bank and sell them at the Grand Exchange.' }] },
  cropRuns: { guide: [
    { kind: 'perform', text: 'Harvest and replant every herb patch of the run: the Advice tab lists them.' },
    { kind: 'sell', text: 'Sell the herbs at the Grand Exchange.' },
  ] },
};
/** What the work clicks: people and objects, what it takes from the bag, and what it picks up from the ground (plugin 2.326.0 and later). */
export type WorkClicks = NonNullable<FundingMethod['clicks']> & { items?: string[]; loot?: string[] };

export function workClicks(work: Work | undefined): WorkClicks | undefined {
  // As many names as Clicks.java takes.
  const names = (flows: readonly Flow[] = []) => [...new Set(flows.map((f) => f.item.name))].slice(0, 8);
  const items = names(work?.inputs), loot = work?.family === 'collecting' || work?.family === 'combat' ? names(work.outputs) : [];
  const clicks = { ...work?.clicks, ...(items.length ? { items } : {}), ...(loot.length ? { loot } : {}) };
  return Object.keys(clicks).length ? clicks : undefined;
}

/** How a planned action earns its coins: a money method's source is `funding:<method>`. */
export function methodOf(sourceIds: readonly string[] = []): Work | undefined {
  const work: Work | undefined = OTHER_WORK[sourceIds[0]] ?? methodById(sourceIds.find((id) => id.startsWith('funding:'))?.slice(8) ?? '');
  return work && { ...work, clicks: workClicks(work) };
}
