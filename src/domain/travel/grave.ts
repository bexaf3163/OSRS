// The grave after a death (plugin 2.319.0 and later). Its things count as held, so the plan stays as it was before the death, and the
// plan's first action collects them. Before, the plan bought or earned the whole kit again while it lay in the grave.
import type { GearState } from '../../services/runeliteBridge';
import { reclaimsJson } from '../../data';
import { nameKey } from '../items/itemKey';
import type { OwnedState } from '../items/checklist';
import type { CandidateAction, Minutes } from '../planning/contracts';
import type { WorldPoint } from '../player/playerState';

const COINS = 995;
/** Coins that are worth the way. shortcut: two fixed sums, replace with the trip's time once a real case misleads. */
const WORTH = { grave: 1_000, office: 10_000 };

export function withGrave(gear: GearState | null, owned: OwnedState | null, dismissedAt: number): { gear: GearState | null; owned: OwnedState | null } {
  const grave = gear?.grave;
  if (!gear || !grave) return { gear, owned };
  const value = grave.items.reduce((sum, i) => sum + (i.value ?? 0), 0);
  // Things without a price cannot be bought again.
  const worth = grave.items.some(i => !i.value) || value >= (grave.at ? WORTH.grave : WORTH.office);
  if (!owned || !worth || grave.since <= dismissedAt) return { gear: { ...gear, grave: undefined }, owned };
  const items = new Map(owned.items);
  for (const { name, count = 1 } of grave.items) {
    const key = nameKey(name), row = items.get(key) ?? { name, carried: 0, noted: 0 };
    items.set(key, { ...row, carried: row.carried + count });
  }
  const coins = grave.items.find(i => i.id === COINS)?.count ?? 0;
  // Not in the bag: the way back must not use a teleport whose runes lie in the grave.
  return { gear: { ...gear, coins: gear.coins === null ? null : gear.coins + coins }, owned: { ...owned, items } };
}

export const collectsGrave = (action: CandidateAction): boolean => action.id === 'grave:GATHER' || action.id === 'office:GATHER';

const far = (a: WorldPoint, b: WorldPoint) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** The first action of every plan while the things are away; `own` is what the plan does after it. */
export function graveAction(own: CandidateAction, grave: NonNullable<GearState['grave']>, here: WorldPoint, snapshotRevision: number, walk: (from: WorldPoint, to: WorldPoint) => Minutes | null): CandidateAction {
  // Death has a door near every respawn point, so the nearest one is always open to the player.
  const door = reclaimsJson.offices.map(o => ({ ...o, plane: 0 })).sort((a, b) => far(a, here) - far(b, here))[0];
  const to = grave.at ? { ...grave.at, label: 'Your grave' } : { x: door.x, y: door.y, plane: door.plane, label: `Death's Domain, ${door.place}` };
  const source = grave.at ? 'grave' : 'office';
  return {
    // The way back is no part of an earning trip: remembered as one, it stayed on the card after the things were back.
    ...own, earning: undefined, id: `${source}:GATHER`, kind: 'GATHER', title: grave.at ? 'Collect your things from your grave' : "Collect your things from Death's Office",
    feasibility: 'READY', prerequisites: [], expectedEffects: [], time: walk(here, to), gpCost: null, destination: to, sourceIds: [source],
    completionEvidence: [{ source: 'Bag and worn items from the game', snapshotRevision, predicate: 'Your things are back' }],
    reasons: [grave.at
      ? 'You died and your things lie in your grave. It stands for 15 minutes of play, then Death keeps them for a higher fee.'
      : 'Your grave is gone and Death keeps your things. Items worth 100,000 coins or more cost 5% of their price, the others are free.'],
  };
}
