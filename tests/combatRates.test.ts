// The combat model's own rates for the Skills page's combat methods (2.76, T10): melee, Ranged and Magic from one engine, for this player's levels
// and worn gear, and the spot registry and the Skills catalogue kept in step.

import { describe, expect, it } from 'vitest';
import { buildPlayerState, type PlayerState } from '../src/domain/player/playerState';
import { adviseTraining, methodNeeds, personalize, trainingItemScope, trainingMethods, viewMethod, type TrainingMethod } from '../src/domain/training/trainingRouter';
import { dropValue, guideDropValue } from '../src/domain/market/lootValue';
import { emptyProgress } from '../src/domain/persistence/progress';
import { questCatalogue } from '../src/domain/planning/catalogue';
import { methodRate } from '../src/domain/training/methodRates';
import { attacksToKill } from '../src/domain/combat/combatEstimate';
import { TRAINER_SPOTS } from '../src/domain/combat/spots';
import { market } from './funding/market';
import type { PriceView } from '../src/domain/market/quotes';
import { nameKey } from '../src/domain/items/itemKey';
import { supplyPrice } from '../src/domain/market/itemPrice';

const prices = market();
/** A fixed exchange for the costs: every rune 5 gp, every arrow 3 gp (the recorded market has neither). */
const fixed: PriceView = {
  status: 'live', at: 1, idOf: () => undefined, limitOf: () => undefined, sell: () => null,
  buy: (name) => (/ rune$/.test(name) ? 5 : / arrow$/.test(name) ? 3 : ['Salmon', 'Trout'].includes(name) ? 20 : null) === null ? null
    : { price: / rune$/.test(name) ? 5 : / arrow$/.test(name) ? 3 : 20, basis: 'side', confidence: 'HIGH', ageMinutes: 0, volumePerHour: null, notes: [] },
};
const method = (id: string) => trainingMethods.find((m) => m.id === id) as TrainingMethod;
const state = (stats: Record<string, number>, equipment: [number, string, string, number?][], known = true): PlayerState => buildPlayerState({
  mode: 'f2p', stats: { defence: 1, ...stats } as never, progress: { levels: {} }, owned: null, questsDone: [], connected: true,
  gear: known ? { equipment: equipment.map(([id, name, slot, count]) => ({ id, name, slot, ...(count ? { count } : {}) })), inventory: [], coins: 0, bankCoins: 0 } as never : null,
});
const MELEE: [number, string, string][] = [[1331, 'Adamant scimitar', 'weapon'], [1153, 'Iron full helm', 'head'], [1115, 'Iron platebody', 'body'], [1081, 'Iron plateskirt', 'legs'], [1191, 'Iron kiteshield', 'shield']];
const BOW: [number, string, string, number?][] = [[841, 'Shortbow', 'weapon'], [882, 'Bronze arrow', 'ammo', 100]];
const mid = (r: { xph: [number, number] }) => (r.xph[0] + r.xph[1]) / 2;

describe('one engine for every combat method', () => {
  it('melee: the fight plans\' model, faster with better levels, and nothing for a fight that is not safe', () => {
    const weak = state({ attack: 20, strength: 20, defence: 1, hitpoints: 20 }, MELEE);
    const strong = state({ attack: 40, strength: 40, defence: 30, hitpoints: 40 }, MELEE);
    const frogsWeak = methodRate(method('me-frog'), 'attack', weak)!;
    const frogsStrong = methodRate(method('me-frog'), 'attack', strong)!;
    expect(frogsWeak.xph[0]).toBeLessThan(frogsWeak.xph[1]);
    expect(mid(frogsStrong)).toBeGreaterThan(mid(frogsWeak));
    // Hill Giants hit 4: with 7 health that is more than half - no rate, the wiki's guide stays.
    expect(methodRate(method('me-hill'), 'attack', state({ attack: 20, strength: 20, defence: 1, hitpoints: 7 }, MELEE))).toBeNull();
  });

  it("counts the amulet and the gloves under the game's own slot names", () => {
    const levels = { attack: 40, strength: 40, defence: 30, hitpoints: 40 };
    const rate = (extra: [number, string, string][]) => mid(methodRate(method('me-frog'), 'attack', state(levels, [...MELEE, ...extra]))!);
    const amulet = rate([[1725, 'Amulet of strength', 'amulet']]);
    expect(amulet).toBeGreaterThan(rate([]));
    expect(rate([[1725, 'Amulet of strength', 'amulet'], [7462, 'Barrows gloves', 'gloves']])).toBeGreaterThan(amulet);
  });

  it('Ranged: incoming damage changes which trainer is worthwhile; a bracket cannot override the real kit', () => {
    const at = (level: number) => {
      const s = state({ ranged: level, defence: 1, hitpoints: Math.max(10, level) }, BOW);
      return Object.fromEntries(['ra-lumb', 'ra-monk', 'ra-frog', 'ra-moss'].map((id) => [id, methodRate(method(id), 'ranged', s)]));
    };
    const one = at(1);
    expect(mid(one['ra-lumb']!)).toBeGreaterThan(mid(one['ra-frog']!));
    const thirty = at(30);
    // Bare Defence1 now pays for eating/banking instead of assuming the frogs never hit.
    const safeFrogs = methodRate(method('ra-frog'), 'ranged', state({ ranged: 30, defence: 99, hitpoints: 30 }, BOW))!;
    expect(mid(safeFrogs)).toBeGreaterThan(mid(thirty['ra-frog']!));
    const seventy = at(70);
    const defended = methodRate(method('ra-moss'), 'ranged', state({ ranged: 70, defence: 99, hitpoints: 70 }, BOW))!;
    expect(mid(defended)).toBeGreaterThan(mid(seventy['ra-moss']!));
  });

  it('Ranged: the arrows broken are the cost an hour, at the exchange price', () => {
    // Non-damaging seagulls isolate ammunition cost; damaging trainers also consume food now.
    const r = methodRate(method('ra-lumb'), 'ranged', state({ ranged: 30, hitpoints: 30 }, BOW), { prices: fixed })!;
    // One arrow in five breaks: 3 gp each, a few hundred to a few thousand shots an hour.
    expect(r.costPerHour!).toBeGreaterThan(100);
    expect(r.costPerHour!).toBeLessThan(3 * 0.2 * 2400);
    // No exchange price: the free shop's price of the item data (Lowe's, 1 gp a bronze arrow) - known, cheaper, never free.
    const shop = methodRate(method('ra-lumb'), 'ranged', state({ ranged: 30, hitpoints: 30 }, BOW))!.costPerHour!;
    expect(shop).toBeCloseTo(r.costPerHour! / 3, 5);
  });

  it('a used-up supply is priced at the exchange, else at a shop this account may use, else unknown', () => {
    expect(supplyPrice('Bronze arrow', fixed, 'f2p')).toBe(3);
    expect(supplyPrice('Bronze arrow', null, 'f2p')).toBe(1);
    // Salmon is sold only in members shops: unknown on a free account, the shop's price on a members one.
    expect(supplyPrice('Salmon', null, 'f2p')).toBeNull();
    expect(supplyPrice('Salmon', null, 'members')).toBeGreaterThan(0);
    expect(supplyPrice('No such supply', null, 'members')).toBeNull();
  });

  it('Magic: every strike hits as hard as the tier allows, a landed 0 does no damage, and the runes are the cost', () => {
    // A spell can land for 0: it takes more casts than a melee hit of the same max, whose 0 counts as 1.
    expect(attacksToKill(8, 2, 0.8, false).mean).toBeGreaterThan(attacksToKill(8, 2, 0.8).mean);
    const s = (magic: number) => state({ magic, hitpoints: 10 }, []);
    const low = methodRate(method('ma-strike'), 'magic', s(3), { prices: fixed })!;
    const high = methodRate(method('ma-strike'), 'magic', s(13), { prices: fixed })!;
    // Magic 13 unlocks the strike tier's max hit of 8 (from 2 at Magic 1): more XP an hour on cows, though a kill now takes a few casts and the walk to the next one counts.
    expect(mid(high)).toBeGreaterThan(mid(low) * 1.1);
    expect(low.basis).toBe('Wind Strike');
    // Wind Strike: an air and a mind rune a cast, 10 gp at this exchange; a cast every 3 s at most.
    expect(low.costPerHour!).toBeGreaterThan(0);
    expect(low.costPerHour!).toBeLessThanOrEqual(1200 * 10);
  });

  it('Magic: worn armour that leaves a spell no chance to hit is taken off while casting, and the step says so', () => {
    const armoured = methodRate(method('ma-strike'), 'magic', state({ magic: 1, hitpoints: 10 }, MELEE), { prices: fixed })!;
    expect(armoured.xph[0]).toBeGreaterThan(0);
    expect(armoured.warning).toMatch(/^Take off .*Iron platebody.* while casting/);
  });

  it('never guesses: unread worn items or an unknown level give no rate, and a weapon the data does not know counts as fists', () => {
    expect(methodRate(method('me-frog'), 'attack', state({ attack: 20, strength: 20, defence: 1, hitpoints: 20 }, MELEE, false))).toBeNull();
    expect(methodRate(method('me-frog'), 'attack', state({ strength: 20, defence: 1, hitpoints: 20 }, MELEE))).toBeNull();
    expect(methodRate(method('me-frog'), 'attack', state({ attack: 20, strength: 20, defence: 1, hitpoints: 20 }, [[999999, 'Mystery blade', 'weapon']]))?.basis).toBe('unarmed');
  });

  it('a worn whip trains Attack, and gives way to an owned scimitar for Strength, which it has no style for', () => {
    const owned = { bankSeen: true, items: new Map([['abyssal whip', { name: 'Abyssal whip', carried: 1, noted: 0, bank: 0 }], ['rune scimitar', { name: 'Rune scimitar', carried: 0, noted: 0, bank: 1 }]]) };
    const s = { ...state({ attack: 70, strength: 70, defence: 70, hitpoints: 70 }, [[4151, 'Abyssal whip', 'weapon']]), owned, mode: 'members' as const };
    expect(methodRate(method('me-frog'), 'attack', s)?.basis).toBe('Abyssal whip');
    expect(methodRate(method('me-frog'), 'strength', s)?.basis).toBe('Rune scimitar');
  });

  it('a worn greegree, which cannot attack, gives way to an owned weapon', () => {
    const owned = { bankSeen: true, items: new Map([['rune scimitar', { name: 'Rune scimitar', carried: 0, noted: 0, bank: 1 }]]) };
    const s = { ...state({ attack: 70, strength: 70, defence: 70, hitpoints: 70 }, [[4031, 'Karamjan monkey greegree', 'weapon']]), owned, mode: 'members' as const };
    expect(methodRate(method('me-frog'), 'attack', s)?.basis).toBe('Rune scimitar');
  });

  it('a Slayer plan asks for the best owned weapon that its time counts, and a new whip renews the plan', () => {
    const owned = (...names: string[]) => ({ bankSeen: true, items: new Map(names.map((name) => [nameKey(name), { name, carried: 0, noted: 0, bank: 1 }])) });
    const s = (...names: string[]) => ({ ...state({ attack: 79, strength: 83, defence: 79, hitpoints: 82, slayer: 69 }, []), owned: owned(...names), bankSeen: true, mode: 'members' as const });
    const kit = (at: PlayerState) => methodNeeds(method('sl-vannaka'), at, prices).flatMap((n) => (n.type === 'item' && n.equip ? [n.name] : []));
    expect(kit(s('Rune scimitar'))).toContain('Rune scimitar');
    expect(kit(s('Rune scimitar', 'Abyssal whip'))).toContain('Abyssal whip');
    expect(trainingItemScope('slayer').has(nameKey('Abyssal whip'))).toBe(true);
  });
});

describe('the Skills page reads the same numbers', () => {
  it('a combat method gets the model\'s rate "for you", and the time to the goal is the model\'s', () => {
    const s = state({ ranged: 30, defence: 1, hitpoints: 30 }, BOW);
    const a = adviseTraining({ skill: 'ranged', target: 40, state: s, mode: 'f2p', prices });
    expect(a.best?.method.rateSource).toBe('model');
    expect(a.reason).toMatch(/XP per hour for you/);
    expect(a.time?.source).toBe('model');
  });

  it('without the game the wiki\'s guide stays, said as such', () => {
    const s = state({ ranged: 30 }, [], false);
    const a = adviseTraining({ skill: 'ranged', target: 40, state: s, mode: 'f2p' });
    expect(a.best?.method.rateSource).toBeUndefined();
    expect(a.reason).not.toMatch(/for you/);
  });
});

describe('drops weigh the same on the Skills page as in the fight plans', () => {
  const hero = state({ attack: 30, strength: 21, defence: 1, hitpoints: 24 }, MELEE);
  it('the Big bones of the frogs are banked when they pay: coins an hour, the pickups and bank trips taken from the XP', () => {
    const bare = methodRate(method('me-frog'), 'attack', hero)!;
    const looted = methodRate(method('me-frog'), 'attack', hero, { prices, restriction: 'LIFTED' })!;
    expect(looted.loot).toBe('Big bones');
    expect(looted.drops, 'marked on the ground in the game').toEqual(['Big bones']);
    expect(looted.lootPerHour!).toBeGreaterThan(10000);
    expect(looted.xph[1]).toBeLessThan(bare.xph[1]);
    // A restricted account cannot sell cowhides: the cows bring nothing then.
    expect(methodRate(method('me-cow'), 'attack', hero, { prices, restriction: 'RESTRICTED' })!.lootPerHour).toBeUndefined();
  });

  it('the Skills page picks the spot the fight plan picks for the same character: the frogs with their Big bones', () => {
    const a = adviseTraining({ skill: 'attack', target: 40, state: hero, mode: 'f2p', prices, restriction: 'LIFTED' });
    expect(a.best?.method.id).toBe('me-frog');
    expect(a.reason).toMatch(/Big bones ≈ \+[\d.]+k gp per hour/);
    // The path under it weighs every later level the same way: no switch away from the frogs a level later.
    expect(a.path.map((l) => l.method.id)).toEqual(['me-frog']);
  });
});

describe('the spot registry and the Skills catalogue', () => {
  it('every free melee training spot is a Skills method and every free melee method\'s opponent has a spot: adding one without the other fails', () => {
    const melee = trainingMethods.filter((m) => m.kind === 'method' && !m.members && m.skills.includes('attack') && m.npcNames?.length);
    const spots = TRAINER_SPOTS.filter((t) => !t.members).map((t) => t.foe);
    const methodFoes = melee.map((m) => m.npcNames![0]);
    // Lesser demons and Moss giants are Skills-page methods for later levels, not route spots yet.
    const later = ['Lesser demon', 'Moss giant'];
    expect(methodFoes.filter((f) => !spots.includes(f) && !later.includes(f))).toEqual([]);
    // A spot may serve only Ranged or Magic (Ogress Warriors from a safespot).
    const anyFoes = trainingMethods.filter((m) => m.kind === 'method' && !m.members).flatMap((m) => m.npcNames ?? []);
    expect(spots.filter((f) => !anyFoes.includes(f))).toEqual([]);
  });
});

// Ogress Warriors pay with their drop table (rune armour, runes, gems), so the spot counts the wiki money guide's drops per kill,
// and the method opens only when The Corsair Curse is finished, the bank there (owner, 2026-11-23: follow the player's progress).
describe('Ogress Warriors follow the quest and the money guide', () => {
  const corsair = questCatalogue.find((q) => q.id === 'The Corsair Curse')!.id;
  const archer = (questsDone: string[]) => buildPlayerState({ mode: 'f2p', connected: true, player: 'P', progress: emptyProgress(), questsDone,
    stats: { attack: 40, strength: 40, defence: 40, hitpoints: 50, ranged: 70 }, owned: { bankSeen: true, items: new Map() },
    gear: { equipment: [], inventory: [], coins: 0, bankCoins: 3_000_000 } } as never);
  const ogress = (questsDone: string[]) => viewMethod(personalize(trainingMethods.filter((m) => m.id === 'ra-ogress'), 'ranged', archer(questsDone), prices)[0], archer(questsDone), prices);
  it('a kill is worth more than its bones, and the method waits for The Corsair Curse', () => {
    expect(guideDropValue('killing-ogress-warriors', prices, undefined)!).toBeGreaterThan(2 * dropValue('Big bones', prices, undefined)!);
    expect(ogress([]).status).toBe('LOCKED');
    expect(ogress([corsair]).status).not.toBe('LOCKED');
    expect(ogress([corsair]).method.lootPerHour!).toBeGreaterThan(0);
    expect(ogress([corsair]).method.drops!.length).toBeGreaterThan(1);
  });
  it('a drop worth more alched than sold counts alched only when the player can cast High Alchemy', () => {
    const alching = { ...prices, alchOf: (n: string) => (n === 'Rune battleaxe' ? 1_000_000 : undefined) } as PriceView;
    const sold = guideDropValue('killing-ogress-warriors', alching, undefined, false)!;
    expect(guideDropValue('killing-ogress-warriors', alching, undefined, true)!).toBeGreaterThan(sold);
    expect(guideDropValue('killing-ogress-warriors', prices, undefined, true)).toBe(guideDropValue('killing-ogress-warriors', prices, undefined, false));
  });
});
