import { describe, expect, it } from 'vitest';
import {
  EXCHANGE, NET, OPPORTUNISTIC_MAX_COST, cooldownText, OPPORTUNISTIC_MAX_DETOUR_TILES, OPPORTUNISTIC_MIN_SAVING_TILES, TELEPORTS, dist, travelOptions, type TravelInput, type TravelOption,
} from '../src/domain/travel/travel';
import { nameKey } from '../src/domain/items/itemKey';
import { recommendedTransport } from '../src/domain/travel/transport';
import { parseSeconds } from '../src/services/bridgeEvents';
import type { GearItem } from '../src/services/runeliteBridge';

const at = (x: number, y: number, plane = 0) => ({ x, y, plane });
const bag = (...rows: [string, number][]): GearItem[] => rows.map(([name, count], i) => ({ id: i + 1, name, count }));
const run = (over: Partial<TravelInput>): TravelOption[] => travelOptions({ from: at(3222, 3218), to: at(2780, 3613), levels: {}, carried: null, bankSeen: false, ...over });
const find = (opts: TravelOption[], id: string) => opts.find((o) => o.id === id);

describe('transport networks: the data generated from the wiki', () => {
  it('fairy rings: unique three-letter codes in the real code alphabet, tiles on the map, some underground', () => {
    const codes = NET.fairyRings.map((r) => r.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.length).toBeGreaterThanOrEqual(45);
    for (const r of NET.fairyRings) {
      expect(r.code, r.code).toMatch(/^[A-D][I-L][P-S]$/);
      expect(r.x).toBeGreaterThan(1000);
      expect(r.x).toBeLessThan(4000);
      expect(r.place.length, r.code).toBeGreaterThan(3);
      expect(r.underground, r.code).toBe(r.y >= 4000);
    }
    expect(NET.fairyRings.find((r) => r.code === 'AIQ')).toMatchObject({ x: 2996, y: 3114 });
    expect(NET.fairyRings.some((r) => r.underground)).toBe(true);
  });

  it('charter: a square fare table with no fare to the same port, and the wiki example fare', () => {
    const { ports, fares } = NET.charter;
    expect(ports.length).toBeGreaterThanOrEqual(15);
    expect(fares.length).toBe(ports.length);
    fares.forEach((row, i) => {
      expect(row.length).toBe(ports.length);
      expect(row[i], ports[i].name).toBeNull();
      for (const f of row) if (f !== null) expect(f).toBeGreaterThanOrEqual(200);
      for (const f of row) if (f !== null) expect(f).toBeLessThanOrEqual(5200);
    });
    const idx = (n: string) => ports.findIndex((p) => p.name === n);
    expect(fares[idx('Brimhaven')][idx('Civitas illa Fortis')]).toBe(2400); // the example on the wiki page
    expect(ports.find((p) => p.name === 'Port Sarim')).toMatchObject({ x: 3038, y: 3191 });
  });

  it('the tablets point at existing spells, and the exchange is the Grand Exchange tile', () => {
    for (const t of NET.tablets) expect(TELEPORTS.some((s) => s.id === t.spell), t.id).toBe(true);
    expect(NET.tablets.map((t) => t.item)).toEqual(['Varrock teleport', 'Lumbridge teleport', 'Falador teleport', 'Camelot teleport', 'Ardougne teleport', 'Kourend castle teleport', 'Civitas illa fortis teleport']);
    expect(dist(EXCHANGE, at(3165, 3490))).toBeLessThan(5);
  });
});

describe('teleport items, members\' spells and quetzals', () => {
  const castleWars = at(2445, 3085), camelot = at(2757, 3478);

  it('uses the ring in the bag for the landing nearest the target, whatever its charges', () => {
    const o = run({ to: castleWars, members: true, carried: bag(['Ring of dueling(3)', 1]) });
    expect(find(o, 'ring-of-dueling')).toMatchObject({ availability: 'ready', title: 'Ring of dueling(3) → Castle Wars Arena', walkTiles: 5 });
    expect(recommendedTransport(o)).toMatchObject({ type: 'item_teleport', item: 'Ring of dueling(3)', summary: expect.stringContaining('Use Ring of dueling(3) → Castle Wars Arena') });
  });

  it('takes a ring from the bank, buys a cheap one at the exchange, and never one that is dear or not sold', () => {
    const price: Record<string, number> = { 'Ring of dueling(8)': 855, 'Amulet of glory(6)': 10_336 };
    const from = at(3165, 3485), over = { from, members: true, bankSeen: true, priceOf: (n: string) => price[n] };
    expect(find(run({ ...over, to: castleWars, carried: [], bank: new Map([[nameKey('Ring of dueling(5)'), 1]]) }), 'ring-of-dueling-acquire')!.needs[0].text).toContain('Ring of dueling(5) in the bank');
    expect(find(run({ ...over, to: castleWars, carried: bag(['Coins', 5000]) }), 'ring-of-dueling-acquire')).toMatchObject({ acquire: { cost: 855, source: 'exchange' } });
    const karamja = run({ ...over, to: at(2918, 3170), carried: bag(['Coins', 50_000]) });
    expect(find(karamja, 'amulet-of-glory-acquire')).toBeUndefined();
    expect(run({ ...over, to: at(3660, 3520), carried: bag(['Coins', 50_000]) }).some((x) => x.id.startsWith('ectophial'))).toBe(false);
  });

  it('casts a city spell only after its quest', () => {
    const cast = (over: Partial<TravelInput>) => find(run({ to: at(2662, 3300), members: true, standardSpellbook: true, levels: { magic: 60 }, carried: bag(['Law rune', 2], ['Water rune', 2]), ...over }), 'ardougne-teleport');
    expect(cast({ questsDone: ['Plague City'] })!.availability).toBe('ready');
    expect(cast({ questsDone: [] })!.availability).toBe('locked');
    expect(cast({})!.availability).toBe('maybe');
    const tablet = (questsDone: string[]) => find(run({ to: at(2662, 3300), members: true, carried: bag(['Ardougne teleport', 1]), questsDone }), 'ardougne-tab');
    expect(tablet(['Plague City'])!.availability).toBe('ready');
    expect(tablet([])).toBeUndefined();
  });

  it('flies between the quetzal sites of Varlamore after Twilight\'s Promise', () => {
    const o = run({ from: at(1700, 3140), to: at(1390, 2905), members: true, questsDone: ["Twilight's Promise"] });
    expect(find(o, 'quetzal')).toMatchObject({ availability: 'ready', title: 'Quetzal Civitas illa Fortis → Aldarin' });
    expect(recommendedTransport(o)!.interactionName).toBe('Renu');
  });

  it('leaves all of them out on a free-to-play account', () => {
    const o = run({ to: camelot, members: false, standardSpellbook: true, levels: { magic: 60 }, carried: bag(['Games necklace(8)', 1], ['Law rune', 5], ['Air rune', 20], ['Camelot teleport', 1]) });
    expect(o.filter((x) => /camelot|necklace|quetzal/i.test(x.id))).toEqual([]);
  });
});

describe('what a stop needs', () => {
  const varlamore = { from: at(3129, 3496), to: at(1651, 3010), members: true, fairyRings: true, carried: bag(['Dramen staff', 1]) };

  it('reads the quests of a ring, and a first visit from the quests of that land', () => {
    expect(find(run({ ...varlamore, questsDone: ['Children of the Sun', 'Perilous Moons'] }), 'fairy')).toMatchObject({ availability: 'ready', title: 'Fairy ring DKR → AJP' });
    expect(find(run({ ...varlamore }), 'fairy')).toMatchObject({ availability: 'maybe', title: 'Fairy ring DKR → AJP' });
    for (const questsDone of [['Children of the Sun'], []]) expect(find(run({ ...varlamore, questsDone }), 'fairy')?.title ?? '').not.toContain('AJP');
  });

  it('takes the staff of the rings from the bank first', () => {
    const o = run({ from: at(3165, 3485), to: at(1645, 3860), members: true, fairyRings: true, carried: [], bankSeen: true, bank: new Map([[nameKey('Dramen staff'), 1]]), questsDone: ['Client of Kourend'] });
    expect(find(o, 'fairy')!.availability).toBe('locked');
    expect(recommendedTransport(o)).toMatchObject({ type: 'fairy_ring', prepare: { withdraw: [{ name: 'Dramen staff', quantity: 1 }] } });
  });

  it('flies from Varrock to Varlamore after Children of the Sun', () => {
    const fly = (questsDone: string[]) => recommendedTransport(run({ from: at(3253, 3420), to: at(1690, 3140), members: true, carried: [], bankSeen: true, questsDone }));
    expect(fly(['Children of the Sun'])).toMatchObject({ interactionName: 'Regulus Cento', chip: expect.stringContaining('Quetzal: talk to Regulus Cento') });
    expect(fly([])?.interactionName).not.toBe('Regulus Cento');
  });

  it('prefers a ready way, but not one that leaves a far longer walk', () => {
    const o = run({ from: at(3165, 3485), to: at(1645, 3860), members: true, carried: bag(['Dramen staff', 1]), questsDone: ['Tree Gnome Village', 'The Grand Tree', 'Client of Kourend'] });
    expect([find(o, 'spirit-tree')!.availability, find(o, 'fairy')!.availability]).toEqual(['ready', 'maybe']);
    expect(recommendedTransport(o)!.type).toBe('fairy_ring');
  });

  it('sails to Kourend with Veos first, and never by a stop that needs an earlier visit', () => {
    const o = run({ from: at(3165, 3485), to: at(1826, 3690), members: true, carried: bag(['Coins', 9000], ['Games necklace(8)', 1], ['Skills necklace(4)', 1]), questsDone: ['X Marks the Spot'] });
    expect(recommendedTransport(o)).toMatchObject({ type: 'ferry', interactionName: 'Veos' });
    expect(o.filter((x) => /necklace|charter/.test(x.id) && /Wintertodt|Farming|Woodcutting|Piscarilius/.test(x.title))).toEqual([]);
  });
});

describe('fairy ring routing', () => {
  it('Lumbridge to the Rellekka slayer cave: a ring pair saves a lot, only surface rings, a fairy leg in the middle', () => {
    const o = find(run({ members: true, carried: bag(['Dramen staff', 1]) }), 'fairy')!;
    expect(o).toBeTruthy();
    const direct = dist(at(3222, 3218), at(2780, 3613));
    expect(o.walkTiles).toBeLessThan(direct - 100);
    expect(o.legs.map((l) => l.kind)).toEqual(['walk', 'fairy', 'walk']);
    const [, a, b] = /([A-D][I-L][P-S]) → ([A-D][I-L][P-S])/.exec(o.title)!;
    for (const code of [a, b]) expect(NET.fairyRings.find((r) => r.code === code)!.underground, code).toBe(false);
    expect(o.go).toBeTruthy();
  });

  it('it is never "ready" while the quest is unknown, locked without a staff once the bank was seen, and hidden on a free-to-play account', () => {
    const ok = find(run({ members: true, carried: bag(['Dramen staff', 1]) }), 'fairy')!;
    expect(ok.availability).toBe('maybe');
    expect(ok.needs.find((n) => n.text.includes('Fairytale II'))!.ok).toBeNull();
    expect(ok.needs.find((n) => n.text.includes('dramen'))!.ok).toBe(true);
    expect(find(run({ members: false, carried: bag(['Dramen staff', 1]) }), 'fairy'), 'a known free-to-play account is not offered members-only ways').toBeUndefined();
    expect(find(run({ members: false, carried: bag(['Coins', 9000]) }), 'charter')).toBeUndefined();
    expect(find(run({ members: true, carried: bag(['Coins', 5]), bankSeen: true }), 'fairy')!.availability).toBe('locked');
    const lunar = find(run({ members: true, carried: bag(['Lunar staff', 1]) }), 'fairy')!;
    expect(lunar.needs.find((n) => n.text.includes('dramen'))!.ok).toBe(true);
  });

  it('without game data nothing is invented: the staff and the account are "unknown", not "missing"', () => {
    const o = find(run({}), 'fairy')!;
    expect(o.needs.find((n) => n.text.includes('dramen'))!.ok).toBeNull();
    expect(o.needs.find((n) => n.text.includes('members'))!.ok).toBeNull();
    expect(o.availability).toBe('maybe');
    const bagOnly = find(run({ carried: bag(['Coins', 5]), bankSeen: false }), 'fairy')!;
    expect(bagOnly.needs.find((n) => n.text.includes('dramen'))!.ok, 'the bank was not opened: it may be lying there').toBeNull();
  });

  it('a short trip does not offer a ring', () => {
    expect(find(run({ from: at(3222, 3218), to: at(3213, 3240) }), 'fairy')).toBeUndefined();
  });
});

describe('charter ship routing', () => {
  const sarim = at(3040, 3195);
  const catherby = at(2795, 3420);

  it('Port Sarim to Catherby: a charter with the wiki fare, ready with the coins and a members account', () => {
    const o = find(run({ from: sarim, to: catherby, members: true, carried: bag(['Coins', 5000]) }), 'charter')!;
    expect(o).toBeTruthy();
    expect(o.title).toBe('Charter ship Port Sarim → Catherby');
    expect(o.legs[1]).toMatchObject({ kind: 'charter' });
    expect(o.legs[1].label).toContain('1000 gp');
    expect(o.availability).toBe('ready');
  });

  it('too few coins once the bank was seen locks it; unknown coins do not', () => {
    const poor = find(run({ from: sarim, to: catherby, members: true, carried: bag(['Coins', 100]), bankSeen: true }), 'charter')!;
    expect(poor.availability).toBe('locked');
    const unknown = find(run({ from: sarim, to: catherby, members: true, carried: null }), 'charter')!;
    expect(unknown.needs.find((n) => n.text.includes('gp'))!.ok).toBeNull();
    expect(unknown.availability).toBe('maybe');
  });

  it('a port pair with no route is never chosen', () => {
    const { ports, fares } = NET.charter;
    const a = ports.findIndex((p) => p.name === 'Aldarin');
    const s = ports.findIndex((p) => p.name === 'Sunset Coast');
    expect(fares[a][s]).toBeNull();
    const o = find(run({ from: at(ports[a].x, ports[a].y), to: at(ports[s].x + 2, ports[s].y), members: true }), 'charter');
    if (o) expect(o.title).not.toBe('Charter ship Aldarin → Sunset Coast');
  });

  it('a requirement of a port is shown as a thing to check, not as met', () => {
    const o = find(run({ from: at(3700, 3500), to: at(3668, 2935), members: true, carried: bag(['Coins', 9000]) }), 'charter');
    if (o) for (const n of o.needs.filter((x) => /Priest in Peril|Cabin Fever/.test(x.text))) expect(n.ok).toBeNull();
  });
});

describe('opportunistic routing: fetch the teleport first when it is clearly worth it', () => {
  // Near the Grand Exchange, heading for Falador: the tablet saves the long walk and the exchange is 50 tiles away.
  const nearGE = at(3165, 3440);
  const falador = at(2970, 3380);
  const price = (p: number | undefined) => (name: string) => (name === 'Falador teleport' ? p : undefined);

  it('buy at the exchange: the detour, the price and a point to lead to; the app only suggests it', () => {
    const o = find(run({ from: nearGE, to: falador, carried: bag(['Coins', 5000]), bankSeen: true, priceOf: price(600) }), 'falador-tab-acquire')!;
    expect(o).toBeTruthy();
    expect(o.acquire).toMatchObject({ source: 'exchange', cost: 600, where: 'Grand Exchange' });
    expect(o.legs[0].label).toContain('buy Falador teleport (~600 gp)');
    expect(o.go).toMatchObject({ x: EXCHANGE.x, y: EXCHANGE.y });
    expect(o.walkTiles).toBeLessThan(dist(nearGE, falador) - OPPORTUNISTIC_MIN_SAVING_TILES);
    expect(o.acquire!.tiles).toBeLessThanOrEqual(OPPORTUNISTIC_MAX_DETOUR_TILES);
    expect(o.availability, 'it is a suggestion to act on: never "ready" before the item is in the bag').toBe('maybe');
  });

  it('an unknown price is shown as unknown, never as free', () => {
    const o = find(run({ from: nearGE, to: falador, carried: bag(['Coins', 5000]) }), 'falador-tab-acquire')!;
    expect(o.acquire!.cost).toBeNull();
    expect(o.legs[0].label).toContain('price unknown');
  });

  it('too expensive, too far a detour, or too small a saving: not offered', () => {
    expect(find(run({ from: nearGE, to: falador, priceOf: price(OPPORTUNISTIC_MAX_COST + 1) }), 'falador-tab-acquire')).toBeUndefined();
    // From Lumbridge the exchange is a long detour.
    expect(find(run({ from: at(3222, 3218), to: falador, priceOf: price(600) }), 'falador-tab-acquire')).toBeUndefined();
    // Almost there already.
    expect(find(run({ from: at(3165, 3440), to: at(3165, 3470), priceOf: price(600) }), 'falador-tab-acquire')).toBeUndefined();
  });

  it('not enough coins, with the bank seen, locks the option; unknown coins leave it open', () => {
    expect(find(run({ from: nearGE, to: falador, carried: bag(['Coins', 50]), bankSeen: true, priceOf: price(600) }), 'falador-tab-acquire')!.availability).toBe('locked');
    expect(find(run({ from: nearGE, to: falador, carried: null, priceOf: price(600) }), 'falador-tab-acquire')!.needs[0].ok).toBeNull();
  });

  it('a tablet in the bank is a free withdrawal at the nearest bank, before the exchange', () => {
    const bank = new Map([[nameKey('Falador teleport'), 3]]);
    const o = find(run({ from: nearGE, to: falador, carried: bag(['Coins', 5]), bankSeen: true, bank, priceOf: price(600) }), 'falador-tab-acquire')!;
    expect(o.acquire).toMatchObject({ source: 'bank', cost: 0 });
    expect(o.acquire!.where).toMatch(/Bank/);
    expect(o.legs[0].label).toContain('withdraw Falador teleport (free)');
    expect(o.availability).toBe('maybe');
  });

  it('a tablet already in the bag is just a ready option, with no detour', () => {
    const opts = run({ from: nearGE, to: falador, carried: bag(['Falador teleport', 1]), members: true });
    const o = find(opts, 'falador-tab')!;
    expect(o.availability).toBe('ready');
    expect(o.acquire).toBeUndefined();
    expect(find(opts, 'falador-tab-acquire')).toBeUndefined();
  });

  it('every option keeps a sane total: tiles are never negative and the list is sorted by availability then tiles', () => {
    const opts = run({ from: nearGE, to: falador, members: true, carried: bag(['Coins', 900], ['Dramen staff', 1]), bankSeen: true, priceOf: price(600) });
    for (const o of opts) {
      expect(o.walkTiles, o.id).toBeGreaterThanOrEqual(0);
      for (const l of o.legs) expect(l.tiles, `${o.id}: ${l.label}`).toBeGreaterThanOrEqual(0);
    }
    const rank = (o: TravelOption) => (o.availability === 'ready' ? 0 : o.availability === 'maybe' ? 1 : 2);
    for (let i = 1; i < opts.length; i++) expect(rank(opts[i - 1]) <= rank(opts[i]), `${opts[i - 1].id} before ${opts[i].id}`).toBe(true);
  });
});

describe('Home Teleport cooldown from the game', () => {
  // Draynor to Lumbridge Castle: far enough that Home Teleport is worth listing.
  const far = { from: at(3700, 3500), to: at(3222, 3218), standardSpellbook: true };

  it('ready: a plain ready option; on cooldown: locked, with the time left', () => {
    const ready = find(run({ ...far, homeCooldownKnown: true }), 'lumbridge-home')!;
    expect(ready.availability).toBe('ready');
    const wait = find(run({ ...far, homeCooldownSec: 12 * 60 }), 'lumbridge-home')!;
    expect(wait.availability).toBe('locked');
    expect(wait.needs[0]).toMatchObject({ ok: false });
    expect(wait.needs[0].text).toContain('ready in 12 min');
  });

  it('an unread cooldown stays unverified; a known ready cooldown permits the standard home spell', () => {
    for (const v of [null, undefined, 0]) {
      expect(find(run({ ...far, homeCooldownSec: v }), 'lumbridge-home')!.availability).toBe('maybe');
      expect(find(run({ ...far, homeCooldownSec: v, homeCooldownKnown: true }), 'lumbridge-home')!.availability).toBe('ready');
    }
  });

  it('the time is said in minutes, or in seconds when it is nearly over', () => {
    expect(cooldownText(1800)).toBe('30 min');
    expect(cooldownText(61 * 1)).toBe('61 s');
    expect(cooldownText(89)).toBe('89 s');
    expect(cooldownText(90)).toBe('2 min');
    expect(cooldownText(0)).toBe('1 s');
  });
});

describe('the cooldown field from /status', () => {
  it('a whole number of seconds up to an hour; anything else is unknown', () => {
    expect(parseSeconds(600)).toBe(600);
    for (const bad of [0, -1, 3601, 1.5, '600', null, undefined, NaN, {}]) expect(parseSeconds(bad), String(bad)).toBeNull();
  });
});
