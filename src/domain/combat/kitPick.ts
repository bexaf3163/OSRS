// One rule for the worn kit of every combat style: per slot the best owned piece is worn, and the best piece the levels allow
// is bought. What the coins do not cover is the funding shortfall the plan sends the player to earn. Styles differ only in their
// candidates and how a piece ranks (Ranged: Ranged attack; melee: strength, attack).

import type { GameMode } from '../../types';

export interface KitSlot {
  slot: string;
  /** Pieces usable now (levels, quests, mode), by name. */
  names: readonly string[];
  /** No purchase in this slot (a weapon is bought through the upgrade evaluator, cosmetic slots are not worth coins). */
  wearOnly?: boolean;
  /** A free piece to wear when nothing better is owned or bought (a starter leather piece). */
  starter?: string | null;
}

export interface KitInput {
  mode: GameMode;
  slots: readonly KitSlot[];
  /** Higher is better, compared element by element (offence first, then defence). */
  rank: (name: string) => readonly number[];
  owned: (name: string) => boolean;
  /** The price to buy it, or null when it cannot be bought now. */
  price: (name: string) => number | null;
  /** Coins left for the kit; null (unknown coins or prices) buys nothing. */
  budget: number | null;
}

const above = (a: readonly number[], b: readonly number[]): boolean => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return false;
};

/** The piece chosen for each slot, in slot order; a slot with nothing to wear is left out. */
/**
 * The plan earns the shortfall only for a piece that takes at most half an hour to earn with the simplest method
 * (cowhides 27,300 gp an hour, ground chocolate about 130,000); a dearer one is bought only from coins in hand. With one limit of
 * 1,000,000 gp for both modes, a level 40 F2P player collected hides for 6.7 hours for rune armour to train one hour in.
 * shortcut: fixed coins at the prices of 2026-12, replace with coinsPerMinute once the Gear page passes a price view.
 */
export const EARN_CAP: Record<GameMode, number> = { f2p: 14_000, members: 65_000 };
/** A weapon raises the damage of every hit, where armour only saves food: a Rune scimitar (15,000 gp) stays a goal in F2P. */
export const WEAPON_CAP = 1_000_000;
/** What gear costs beyond its cap, weighed by the share of the player's coins that it takes: 2 of 3 million gp hurt, 2 of 50 do not. */
export const strain = (price: number, coins: number, cap: number): number => (coins > 0 ? Math.max(0, price - cap) * (price / coins) : 0);
/** Bought up to the cap even if the coins must be earned; dearer gear only from coins at hand, and only while its strain stays under the cap. */
export const withinMeans = (price: number, coins: number, cap: number): boolean => price <= cap || (price <= coins && strain(price, coins, cap) <= cap);

export function pickKit(input: KitInput): { slot: string; name: string; buy: boolean }[] {
  const out: { slot: string; name: string; buy: boolean }[] = [];
  for (const s of input.slots) {
    // Every piece is ranked, priced and looked up once: the sort and the filter repeated that for a tenth of a training forecast.
    const held = new Set(s.names.filter(input.owned));
    const owned = [...held].map(name => ({ name, rank: input.rank(name) })).sort((a, b) => (above(b.rank, a.rank) ? 1 : -1))[0];
    const buys = s.wearOnly || input.budget === null ? [] : s.names.flatMap(name => {
      if (held.has(name)) return [];
      const rank = input.rank(name);
      if (owned && !above(rank, owned.rank)) return [];
      const price = input.price(name);
      return price !== null && withinMeans(price, input.budget!, EARN_CAP[input.mode]) ? [{ name, price, rank }] : [];
    }).sort((a, b) => (above(b.rank, a.rank) ? 1 : above(a.rank, b.rank) ? -1 : a.price - b.price));
    if (buys.length) {
      out.push({ slot: s.slot, name: buys[0].name, buy: true });
    } else if (owned) out.push({ slot: s.slot, name: owned.name, buy: false });
    else if (s.starter) out.push({ slot: s.slot, name: s.starter, buy: false });
  }
  return out;
}
