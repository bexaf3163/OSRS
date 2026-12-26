// Copies of the player's state for training forecasts: the kit bought and the coins earned on the way.
import type { PriceView } from '../market/quotes';
import { nameKey } from '../items/itemKey';
import { rangedEquipment } from '../combat/rangedLoadout';
import { coinsOf, heldExact, withYou, type PlayerState } from '../player/playerState';
import type { MethodNeed } from './trainingRouter';

const purse = (value: number): PlayerState['coins'] => ({ bag: { known: true, value, source: 'profile' }, bank: { known: true, value: 0, source: 'profile' } });

/** Conditional future preparation in a copy: never grant this kit/coins to the live player. */
export function forecastEquipment(state: PlayerState, needs: readonly MethodNeed[], prices?: PriceView | null): PlayerState {
  const equipmentNeeds = needs.filter((n): n is Extract<MethodNeed, { type: 'item' }> => n.type === 'item' && Boolean(n.equip));
  // What is not already held is bought at its price; an untracked stock counts as none, so coins are never invented.
  const cost = equipmentNeeds.reduce<number | null>((sum, n) => {
    const held = heldExact(state, n.name);
    const missing = Math.max(0, (n.count ?? 1) - ((held.total ?? 0) - (held.bag ?? 0) + withYou(held)));
    const price = missing ? prices?.buy(n.name)?.price : 0;
    return sum === null || price == null ? null : sum + price * missing;
  }, 0);
  const cash = coinsOf(state).total, equipment = rangedEquipment(state.equipment, equipmentNeeds);
  // What no purchase replaces stays worn: buying Rune armour at Defence 40 took the scimitar out of the forecast's hand.
  const equipmentItems = [...new Set([...equipmentNeeds.map(n => n.name), ...Object.values(equipment)])].map(name => ({ name, count: Math.max(
    equipmentNeeds.find(n => n.name === name)?.count ?? 1, state.equipmentItems?.find(i => nameKey(i.name) === nameKey(name))?.count ?? 0) }));
  return { ...state, equipment, equipmentItems,
    coins: cash !== null && cost !== null
      ? purse(Math.max(0, cash - cost)) : { bag: { known: false }, bank: { known: false } },
  };
}

/**
 * The coins that training earned pay for the next method: with 900 gp, Herblore 70 to 99 was planned as 700 h of cleaning Harralander.
 * Returns the state with them and the coins not counted yet.
 * shortcut: whole powers of ten, so that forecasts keep sharing their caches; use finer steps once those allow it.
 */
export function withEarned(state: PlayerState, earned: number): [PlayerState, number] {
  const cash = coinsOf(state).total;
  if (cash === null || earned <= 0) return [state, earned];
  const value = 10 ** Math.floor(Math.log10(cash + earned));
  return value > cash ? [{ ...state, coins: purse(value) }, cash + earned - value] : [state, earned];
}
