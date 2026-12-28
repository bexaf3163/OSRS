import { describe, expect, it } from 'vitest';
import { stepById } from '../../data';
import { tripRoom, foodBags, brewedStats, tripBrews, prayerPotions, type FightEstimate, estimateFight, estimateStepFights, fightLine, withAmmunition, stepFightFoes, tripFood } from './fightEstimate';
import { COMBAT_FOES } from './combatEstimate';
import { allSteps } from '../../data';
import { FIGHT_MECHANICS } from '../../data/fightMechanics';
import { hideFor } from './spares';
import { gearById, gearPieceByName } from './gearAdvisor';
import type { GearState } from '../../services/runeliteBridge';
import { retiredStep } from '../../../tests/fixtures/retiredSteps';

// Combat estimate group 7: the quest fights of the route, one fight each, with the player's real kit.
const id = (n: string) => [...gearById.values()].find((p) => p.name === n)!.id;
const gearOf = (names: string[]): GearState => ({ equipment: names.map((n) => ({ id: id(n), name: n })), inventory: [], coins: 0, bankCoins: 0 });
const IRON = ['Mithril scimitar', 'Iron full helm', 'Iron platebody', 'Iron plateskirt', 'Iron kiteshield'];
const foe = (name: string) => COMBAT_FOES.find((f) => f.name === name && !f.members)!;

describe('one quest fight with your kit', () => {
  it('keeps missing equipment bonuses, unread magic defence and a new incoming attack formula out of readiness proof', () => {
    const base = { foe: foe('Black Knight'), levels: { attack: 40, strength: 40, defence: 40, hitpoints: 40 },
      weapon: gearById.get(id('Mithril scimitar'))!, neck: null, armour: [], food: { name: 'Trout', heals: 7 } };
    expect(estimateFight({ ...base, unknownPieces: 1 })?.unmodelled).toContain('worn equipment without verified combat bonuses');
    expect(estimateFight({ ...base, foe: foe('Ithoi the Navigator') })?.unmodelled).toContain('unread Magic level for incoming magic defence');
    expect(estimateFight({ ...base, foe: { ...base.foe, name: 'Synthetic ranged foe', attackStyle: 'ranged' } })?.unmodelled)
      .not.toContain('unsupported incoming ranged attack model');
  });
  it('rolls a magic foe with its infobox magic attack bonus and widens the band only when that bonus is missing', () => {
    const base = { levels: { attack: 80, strength: 75, defence: 76, hitpoints: 76, prayer: 47, magic: 41 }, weapon: gearById.get(id('Mithril scimitar'))!,
      neck: null, armour: IRON.slice(1).map((n) => gearById.get(id(n))!), food: { name: 'Lobster', heals: 12 } };
    const mage = { ...foe('Black Knight'), attackStyle: 'magic' };
    const unknown = estimateFight({ ...base, foe: mage })!, known = estimateFight({ ...base, foe: { ...mage, magicBonus: 0 } })!;
    expect(unknown.assumed.join(' ')).toMatch(/magic attack bonus counted as 0/);
    expect(known.assumed.join(' ')).not.toMatch(/counted as 0/);
    expect(known.damage.high).toBeLessThan(unknown.damage.high);
    expect(estimateFight({ ...base, foe: { ...mage, magicBonus: 100 } })!.foeHitChance).toBeGreaterThan(known.foeHitChance);
  });

  it('a plain "Melee" foe hits the weakest melee defence, and a prayer that leaves attacks still costs food (Land of the Goblins)', () => {
    const base = { levels: { attack: 80, strength: 75, defence: 76, hitpoints: 76, prayer: 47, magic: 41 }, weapon: gearById.get(id('Mithril scimitar'))!,
      neck: null, armour: IRON.slice(1).map((n) => gearById.get(id(n))!), food: { name: 'Lobster', heals: 12 } };
    const named = (name: string) => COMBAT_FOES.find((f) => f.name === name)!;
    const melee = estimateFight({ ...base, foe: named('Snailfeet') });
    expect(melee?.unmodelled).toEqual([]);
    for (const attackStyle of ['stab', 'slash', 'crush']) {
      expect(melee!.foeHitChance).toBeGreaterThanOrEqual(estimateFight({ ...base, foe: { ...named('Snailfeet'), attackStyle } })!.foeHitChance);
    }
    // Up close Mosschin uses melee and Magic, so no prayer stops everything.
    expect(estimateFight({ ...base, foe: named('Mosschin') })?.food.high).toBeGreaterThan(0);
    expect(estimateFight({ ...base, foe: named('Strongbones') })?.food.high).toBeGreaterThan(0);
  });
  it('a foe that attacks with "All" styles lands as often as its best one (Tormented Demon)', () => {
    const demon = COMBAT_FOES.find((f) => f.name === 'Tormented Demon')!, base = { levels: { attack: 80, strength: 80, defence: 80, hitpoints: 80, prayer: 70, magic: 75 }, weapon: gearById.get(id('Mithril scimitar'))!, neck: null, armour: [], food: { name: 'Shark', heals: 20 } };
    const chance = (attackStyle: string) => estimateFight({ ...base, foe: { ...demon, attackStyle } })!.foeHitChance;
    expect(chance('all')).toBe(Math.max(chance('melee'), chance('ranged'), chance('magic')));
    expect(estimateFight({ ...base, foe: demon })!.unmodelled).toEqual([]);
  });

  it('a foe hurt half of the time takes twice as long, and a withstood one lasts its attacks (Twilight\'s Promise, Darkness of Hallowvale)', () => {
    const base = { levels: { attack: 80, strength: 75, defence: 76, hitpoints: 76, prayer: 47, magic: 41 }, weapon: gearById.get(id('Mithril scimitar'))!,
      neck: null, armour: IRON.slice(1).map((n) => gearById.get(id(n))!), food: { name: 'Lobster', heals: 12 } };
    const named = (name: string) => COMBAT_FOES.find((f) => f.name === name)!;
    const knight = named('Knight of Varlamore (Twilight\'s Promise)');
    const once = estimateFight({ ...base, foe: { ...knight, name: 'Any knight' } })!;
    expect(estimateFight({ ...base, foe: knight })!.seconds.mid / once.seconds.mid).toBeCloseTo(2, 0);
    const vanstrom = estimateFight({ ...base, foe: named('Vanstrom Klause') })!;
    expect(vanstrom.seconds.mid).toBeCloseTo(5 * 8 * 0.6, 5);
    expect(vanstrom.food.high).toBe(0);
    // A Soul's Bane kills 5 fear reapers in a row: five times the time of one.
    const reaper = named('Fear reaper');
    const one = estimateFight({ ...base, foe: { ...reaper, name: 'Any reaper' } })!;
    expect(estimateFight({ ...base, foe: reaper })!.seconds.mid / one.seconds.mid).toBeCloseTo(5, 0);
  });
  it('spells cast by turns share the runes, and the colours no spell hurts are waited out (Horror from the Deep)', () => {
    const stats = { attack: 40, strength: 40, defence: 40, hitpoints: 45, prayer: 43, magic: 35 };
    const gear: GearState = { equipment: [], inventory: [], coins: null, bankCoins: null };
    const step = withAmmunition(stepById.get('S9-107')!, stats);
    const [first, mother] = estimateStepFights(step, stats, gear);
    expect(first.food.high + mother.food.high).toBe(0);
    expect(mother.seconds.mid / mother.casts!.mid).toBeCloseTo(3 / 0.6667, 2);
    expect(fightLine(mother)).toContain('casts of the bolt spell of her colour');
    const rune = (name: string) => step.itemsRequired!.find((i) => i.nameEn === name)!.amount as number;
    expect(rune('Chaos rune')).toBeGreaterThanOrEqual(Math.ceil(first.casts!.high) + Math.ceil(mother.casts!.high));
    expect(rune('Air rune')).toBe(1); // the Staff of air of the step gives the rest
    // The Gelatinnoth Mother hits back while the bolts hurt her: no safespot in the line.
    const last = estimateStepFights(withAmmunition(stepById.get('S9-124')!, stats), stats, gear).find((e) => e.foe.name === 'Gelatinnoth Mother')!;
    expect(fightLine(last)).toMatch(/casts of the bolt spell of her colour .* you take about \d+ damage/);
  });

  it('a full metal kit that no spell gets through is taken off for the casting (Mage Arena II)', () => {
    const kit = Object.entries({ head: 'Adamant full helm', boots: 'Rune boots', shield: 'Neitiznot shield', body: 'Rune platebody', legs: 'Rune platelegs', weapon: 'Rune mace' }).map(([slot, name]) => ({ id: gearPieceByName(name)!.id, name, slot }));
    const fights = estimateStepFights(allSteps.find((s) => s.title === 'Mage Arena II')!, { attack: 51, strength: 61, defence: 65, ranged: 70, prayer: 50, magic: 75, hitpoints: 63 },
      { equipment: kit, inventory: [], coins: null, bankCoins: null });
    expect(fights).toHaveLength(3);
    expect(fights[0].assumed).toContain('the worn pieces that lower the magic attack bonus are taken off for the casting');
  });

  it('a fight from a distance is shot with the bow the Ranged level allows, whatever is worn (Monkey Madness I)', () => {
    const base = { attack: 42, strength: 31, defence: 24, hitpoints: 20, prayer: 43, magic: 40 }, gear: GearState = { equipment: [{ id: id('Mithril scimitar'), name: 'Mithril scimitar', slot: 'weapon' }], inventory: [], coins: null, bankCoins: null };
    const at = (ranged: number) => {
      const step = withAmmunition(stepById.get('S9-04')!, { ...base, ranged });
      return { step, demon: estimateStepFights(step, { ...base, ranged }, gear)[0], names: step.itemsRequired!.map((i) => i.nameEn) };
    };
    expect(at(1).demon.cannot).toBe('Oak shortbow needs Ranged 5');
    const low = at(14), high = at(60);
    expect(low.names).toEqual(expect.arrayContaining(['Oak shortbow', 'Steel arrow']));
    expect(low.names).not.toContain('Maple shortbow');
    expect(high.names).toEqual(expect.arrayContaining(['Maple shortbow', 'Mithril arrow']));
    expect(low.demon).toMatchObject({ worstHit: 0, food: { high: 0 } });
    expect(low.step.itemsRequired!.find((i) => i.nameEn === 'Steel arrow')!.amount).toBeGreaterThanOrEqual(Math.ceil(low.demon.shots!.high));
    expect(high.demon.seconds.mid).toBeLessThan(low.demon.seconds.mid);
  });

  it('a hard fight with one attack style takes the prayer the player has, and an easy one does not (Holy Grail)', () => {
    const at = (prayer: number, level: number) => estimateStepFights(allSteps.find((s) => s.title === 'Holy Grail')!, { attack: level, strength: level, defence: level, hitpoints: level, prayer, magic: 1 },
      { equipment: [{ id: id('Mithril scimitar'), name: 'Mithril scimitar', slot: 'weapon' }], inventory: [], coins: null, bankCoins: null }).find((f) => f.foe.name === 'Black Knight Titan')!;
    expect(at(42, 40)).not.toHaveProperty('protect');
    expect(at(42, 40).food.high).toBeGreaterThan(2);
    expect(at(43, 40)).toMatchObject({ protect: 'Protect from Melee', food: { high: 0 } });
    // Sir Mordred's few hits are not worth it.
    const easy = estimateStepFights(allSteps.find((s) => s.title === "Merlin's Crystal")!, { attack: 70, strength: 70, defence: 70, hitpoints: 70, prayer: 43, magic: 1 },
      { equipment: [{ id: id('Mithril scimitar'), name: 'Mithril scimitar', slot: 'weapon' }], inventory: [], coins: null, bankCoins: null });
    expect(easy.filter((f) => f.protect)).toEqual([]);
  });

  it('a bare-handed fight ignores the kit, and a level cap fights at the capped levels', () => {
    const base = { foe: foe('Black Knight'), levels: { attack: 40, strength: 40, defence: 40, hitpoints: 40 }, weapon: gearById.get(id('Mithril scimitar'))!, neck: null, armour: [], food: { name: 'Trout', heals: 7 } };
    const guardian = COMBAT_FOES.find((f) => f.name === 'Moss Guardian')!;
    const armed = estimateFight({ ...base, foe: guardian, armour: IRON.map((n) => gearById.get(id(n))!) });
    expect(armed?.maxHit).toBeGreaterThan(0);
    expect(armed).toEqual(estimateFight({ ...base, foe: guardian, weapon: null }));
    // fightMechanics.json lowers every level of the Mourner's opponent to 20; the same foe under another name keeps them.
    const strong = { ...base, levels: { attack: 90, strength: 90, defence: 90, hitpoints: 90 } };
    const capped = estimateFight({ ...strong, foe: { ...foe('Black Knight'), name: 'Mourner' } });
    expect(capped?.maxHit).toBe(estimateFight({ ...base, levels: { attack: 20, strength: 20, defence: 20, hitpoints: 20 } })?.maxHit);
    expect(capped?.maxHit).toBeLessThan(estimateFight(strong)!.maxHit);
  });

  it('a fight that allows no food warns only when it would need some', () => {
    const leye = COMBAT_FOES.find((f) => f.name === 'Sir Leye')!;
    const at = (lv: number) => estimateFight({ foe: leye, levels: { attack: lv, strength: lv, defence: lv, hitpoints: Math.max(10, lv) }, weapon: null, neck: null, armour: [], food: { name: 'Trout', heals: 7 } })!;
    expect(at(40).assumed).not.toContain('no food is allowed, and the fight may need some');
    expect(at(1).assumed).toContain('no food is allowed, and the fight may need some');
  });

  it('a fight with its own bow and arrow shoots them whatever weapon is worn', () => {
    const knight = COMBAT_FOES.find((f) => f.name === 'Black Knight')!;
    const warrior = { ...knight, name: 'Fire Warrior of Lesarkus' };
    const at = (ranged?: number) => estimateFight({ foe: warrior, levels: { attack: 40, strength: 40, defence: 40, hitpoints: 40, ranged }, weapon: gearPieceByName('Bronze sword'), neck: null, armour: [], food: { name: 'Trout', heals: 7 } });
    expect(at(40)?.style).toBe('rapid');
    expect(at()).toBeNull();
  });
  it('every route quest fight the table knows has a free version', () => {
    for (const n of ['Count Draynor', 'Ithoi the Navigator', 'Brutus', 'Melzar the Mad', 'Lesser demon', 'Elvarg', 'Black Knight', 'Ancient Guardian']) {
      expect(foe(n), n).toBeTruthy();
    }
  });

  it('Count Draynor is estimated with the Wiki\'s mechanics: regeneration, the garlic and the stake', () => {
    const step = stepById.get('S2-08')!, lv = { attack: 20, strength: 20, defence: 1, hitpoints: 20 };
    const [e] = estimateStepFights(step, lv, gearOf(IRON));
    expect(e.foe.name).toBe('Count Draynor');
    expect(e.seconds.mid).toBeGreaterThan(5);
    expect(e.seconds.mid).toBeLessThan(120);
    expect(e.damage.low).toBeLessThanOrEqual(e.damage.mid);
    expect(e.damage.mid).toBeLessThanOrEqual(e.damage.high);
    expect(fightLine(e)).toMatch(/^Count Draynor: about \d+ s on (Accurate|Aggressive|Defensive); you take about \d+ damage \(up to \d+\); /);
    expect(e.unmodelled).toEqual([]);
    expect(fightLine(e)).not.toContain('Partial estimate');
    expect(e.assumed.join(' ')).toMatch(/restores 1 hit point.*every 5 ticks/);
    // Without the garlic the step carries, he keeps his 35 hit points and his Defence: the same kit takes longer.
    const without = (name: string) => ({ ...step, itemsRequired: step.itemsRequired!.filter((item) => item.nameEn !== name) });
    const [plain] = estimateStepFights(without('Garlic'), lv, gearOf(IRON));
    expect(plain.cannot ?? plain.seconds.mid).not.toBe(e.seconds.mid);
    if (!plain.cannot) expect(plain.seconds.mid).toBeGreaterThan(e.seconds.mid);
    // The killing blow needs the stake and the hammer: a step that does not carry them is not assessed.
    expect(estimateStepFights(without('Stake'), lv, gearOf(IRON))[0].unmodelled.join(' ')).toMatch(/killing blow needs Stake/);
    // Hits that do not outpace 1 hit point every 3 seconds never win: said, and more levels change it.
    const weak = estimateStepFights(step, { attack: 5, strength: 5, defence: 1, hitpoints: 12 }, gearOf(['Bronze shortsword']))[0];
    expect(weak.cannot).toMatch(/do not outpace Count Draynor's regeneration/);
    expect(fightLine(weak)).toMatch(/regeneration/);
    expect(weak.unmodelled).toEqual([]);
  });

  it('Delrith is fought with Silverlight after the dark wizards, whatever weapon is worn now', () => {
    const step = stepById.get('S3-03')!, lv = { attack: 30, strength: 30, defence: 30, hitpoints: 30, magic: 20 };
    const [bare] = estimateStepFights(step, lv, gearOf([])), [armed] = estimateStepFights(step, lv, gearOf(['Mithril scimitar']));
    expect(bare.foe.name).toBe('Delrith');
    expect(bare.unmodelled).toEqual([]);
    expect(armed.seconds.mid).toBeCloseTo(bare.seconds.mid, 6); // Silverlight is the weapon; the scimitar changes nothing.
    // The wizards that come first are part of it: Delrith alone, doubled damage against 7 hit points, is much shorter.
    const alone = estimateFight({ foe: foe('Delrith'), levels: lv, weapon: null, neck: null, armour: [], food: { name: 'Trout', heals: 7 } })!;
    expect(alone.seconds.mid).toBeLessThan(bare.seconds.mid / 2);
    expect(bare.worstHit).toBe(6); // The level 20 wizard's magic.
  });

  it('Brutus\'s special is counted: one hit of each, a share of your Hitpoints up to 19', () => {
    const fight = (hitpoints: number) => estimateStepFights(stepById.get('S4-02')!, { attack: 30, strength: 30, defence: 30, hitpoints }, gearOf(IRON))[0];
    expect(fight(30)).toMatchObject({ worstHit: 12, unmodelled: [], extra: [] });
    expect(fight(60).worstHit).toBe(19);
    // The same fight without the special would take only his plain hits of up to 3.
    const plain = estimateFight({ foe: { ...foe('Brutus'), name: 'Synthetic bull' }, levels: { attack: 30, strength: 30, defence: 30, hitpoints: 30 },
      weapon: gearById.get(id('Mithril scimitar'))!, neck: null, armour: IRON.slice(1).map((n) => gearById.get(id(n))!), food: { name: 'Trout', heals: 7 } })!;
    expect(fight(30).damage.mid).toBeGreaterThan(plain.damage.mid * 2);
  });

  it('better armour means less damage taken from the same fight', () => {
    const lv = { attack: 30, strength: 30, defence: 20, hitpoints: 30 };
    const bare = estimateStepFights(stepById.get('S4-02')!, lv, gearOf(['Mithril scimitar']))[0];
    const iron = estimateStepFights(stepById.get('S4-02')!, lv, gearOf(IRON))[0];
    expect(bare.foe.name).toBe('Brutus');
    expect(iron.damage.mid).toBeLessThan(bare.damage.mid);
  });

  it('the bandages found in the Theatre of Blood feed its next bosses, in one bag', () => {
    const lv = { attack: 70, strength: 70, defence: 70, hitpoints: 72, prayer: 70 }, fights = estimateStepFights(stepById.get('S9-164')!, lv, gearOf(IRON));
    const eaten = fights.slice(2).reduce((sum, f) => sum + f.food.high, 0), bag = foodBags(fights).get('theatre')!;
    expect(bag).toBeLessThan(eaten);
    expect(bag).toBeGreaterThanOrEqual(eaten - 20);
    expect(tripRoom('theatre')).toBe(18);
  });

  it('a recommended Strength potion counts once it is in the bag', () => {
    const lv = { attack: 30, strength: 30, defence: 20, hitpoints: 30, magic: 1 }, gear = gearOf(IRON);
    const [plain] = estimateStepFights(stepById.get('S4-01')!, lv, gear);
    const [boosted] = estimateStepFights(stepById.get('S4-01')!, lv, { ...gear, inventory: [{ id: 113, name: 'Strength potion(4)', count: 1 }] });
    expect(boosted.seconds.mid).toBeLessThan(plain.seconds.mid);
  });

  it('a magic attacker (Ithoi) is not soft on iron armour: its accuracy is rolled against magic defence, and that is said', () => {
    const e = estimateStepFights(stepById.get('S4-01')!, { attack: 30, strength: 30, defence: 20, hitpoints: 30, magic: 1 }, gearOf(IRON))[0];
    expect(e.foe.name).toBe('Ithoi the Navigator');
    expect(e.foeHitChance).toBeGreaterThan(0.3);
    expect(e.assumed.join(' ')).toMatch(/attacks with magic/);
  });

  it('more health above two max hits means fewer pieces of food', () => {
    // Its numbers without the route's safespot: a plain melee opponent.
    const base = { foe: { ...foe('Lesser demon'), name: 'Synthetic demon' }, weapon: gearById.get(id('Mithril scimitar'))!, neck: null, armour: [], food: { name: 'Swordfish', heals: 14 } };
    const low = estimateFight({ ...base, levels: { attack: 40, strength: 40, defence: 30, hitpoints: 30 } })!;
    const high = estimateFight({ ...base, levels: { attack: 40, strength: 40, defence: 30, hitpoints: 60 } })!;
    expect(high.food.high).toBeLessThan(low.food.high);
  });

  it('the Lesser demon is fought from the safespot with Water Strike: its water weakness, no damage, the casts the runes pay for', () => {
    const base = { foe: foe('Lesser demon'), weapon: null, neck: null, armour: [], food: { name: 'Salmon', heals: 9 }, casts: 50 };
    const lv = { attack: 30, strength: 30, defence: 30, hitpoints: 30 };
    const e = estimateFight({ ...base, levels: { ...lv, magic: 20 } })!;
    expect(e).toMatchObject({ spell: 'Water Strike', maxHit: 11, worstHit: 0, food: { high: 0 }, damage: { high: 0 }, unmodelled: [] });
    expect(e.cannot).toBeUndefined();
    expect(e.seconds.mid).toBeCloseTo(e.casts!.mid * 3, 6);
    expect(e.casts!.high).toBeLessThan(50);
    expect(fightLine(e)).toMatch(/^Lesser demon[^:]*: about \d+ casts of Water Strike \(up to \d+\), about .* from the safespot; it cannot reach you there\.$/);
    // Nothing reaches you there: metal armour, which lowers the magic bonus, comes off before you cast (a full iron set would stop every cast).
    const piece = (n: string) => gearById.get(id(n))!;
    const armoured = estimateFight({ ...base, armour: IRON.slice(1).map(piece), levels: { ...lv, magic: 20 } })!;
    expect(armoured.cannot).toBeUndefined();
    expect(armoured.casts).toEqual(e.casts);
    expect(estimateFight({ ...base, levels: { ...lv, magic: 4 } })!.cannot).toBe('Water Strike needs Magic 5');
    expect(estimateFight({ ...base, casts: 5, levels: { ...lv, magic: 20 } })!.cannot).toMatch(/runes pay for 5 casts of Water Strike; up to \d+ may be needed/);
    expect(estimateFight({ ...base, levels: lv })!.unmodelled).toContain('unread Magic level');
  });

  it('Kolodion is fought with Fire Blast behind Protect from Magic, which needs Prayer 37', () => {
    const base = { foe: COMBAT_FOES.find((f) => f.name === 'Kolodion')!, weapon: null, neck: null, armour: [], food: { name: 'Lobster', heals: 12 }, casts: 300 };
    const lv = { attack: 40, strength: 40, defence: 40, hitpoints: 40, magic: 60 };
    const e = estimateFight({ ...base, levels: { ...lv, prayer: 43 } })!;
    expect(e).toMatchObject({ spell: 'Fire Blast', prayer: 'Protect from Magic', damage: { high: 0 } });
    expect(fightLine(e)).toMatch(/behind Protect from Magic; it cannot hurt you through it\.$/);
    expect(estimateFight({ ...base, levels: { ...lv, prayer: 30 } })!.cannot).toBe('Protect from Magic needs Prayer 37');
  });

  it('a bow has no melee hit: no melee fight is estimated with one worn, as with a weapon the data does not know', () => {
    const lv = { attack: 40, strength: 40, defence: 40, hitpoints: 40 };
    expect(estimateStepFights(stepById.get('S2-08')!, lv, gearOf(['Mithril scimitar'])).length).toBeGreaterThan(0);
    expect(estimateStepFights(stepById.get('S2-08')!, lv, gearOf(['Shortbow']))).toEqual([]);
  });

  it('a bow user\'s fight is estimated with rapid shots from the worn arrows at the Ranged level', () => {
    const step = stepById.get('S2-08')!, lv = { attack: 1, strength: 1, defence: 30, hitpoints: 40, ranged: 50 };
    const archer = (arrows: boolean): GearState => ({ equipment: [{ id: id('Maple shortbow'), name: 'Maple shortbow', slot: 'weapon' },
      ...(arrows ? [{ id: 884, name: 'Mithril arrow', slot: 'ammo', count: 500 }] : [])], inventory: [], coins: 0, bankCoins: 0 }) as GearState;
    const [fight] = estimateStepFights(step, lv, archer(true));
    expect(fight).toMatchObject({ style: 'rapid', unmodelled: [] });
    expect(fight.hitChance).toBeGreaterThan(0.3);
    expect(fightLine(fight)).toMatch(/ on Rapid; .*; up to \d+ arrows\.$/);
    // Each attack is a shot with an arrow; a melee fight shoots none.
    expect(fight.shots!.mid).toBeGreaterThan(0);
    expect(fight.shots!.high).toBeGreaterThanOrEqual(fight.shots!.mid);
    expect(estimateStepFights(step, { ...lv, attack: 40, strength: 40 }, gearOf(['Mithril scimitar']))[0].shots).toBeUndefined();
    // No arrows worn, arrows this bow cannot fire (adamant from an oak shortbow), or no Ranged level read: no estimate.
    expect(estimateStepFights(step, lv, archer(false))).toEqual([]);
    const oak = { equipment: [{ id: id('Oak shortbow'), name: 'Oak shortbow', slot: 'weapon' }, { id: 890, name: 'Adamant arrow', slot: 'ammo', count: 500 }], inventory: [], coins: 0, bankCoins: 0 } as GearState;
    expect(estimateStepFights(step, lv, oak)).toEqual([]);
    expect(estimateStepFights(step, { ...lv, ranged: undefined as unknown as number }, archer(true))).toEqual([]);
  });

  it('Melzar\'s Maze: Melzar the Mad in melee, the demon with the 50 casts of runes the step carries', () => {
    const fights = estimateStepFights(stepById.get('S5-03')!, { attack: 40, strength: 40, defence: 40, hitpoints: 40, magic: 20 }, gearOf(['Mithril scimitar']));
    expect(fights.map((f) => [f.foe.name, f.spell ?? 'melee'])).toEqual([['Melzar the Mad', 'melee'], ['Lesser demon', 'Water Strike']]);
    expect(fights[1].cannot).toBeUndefined();
  });

  it('Elvarg\'s dragonfire is counted for every attack: up to 10 behind the Anti-dragon shield, up to 70 without it', () => {
    const base = { foe: foe('Elvarg'), levels: { attack: 40, strength: 40, defence: 30, hitpoints: 40 }, weapon: gearById.get(id('Mithril scimitar'))!, neck: null, armour: [], food: { name: 'Lobster', heals: 12 } };
    const bare = estimateFight(base)!, shielded = estimateFight({ ...base, worn: ['Anti-dragon shield'] })!;
    expect(bare).toMatchObject({ worstHit: 70, unmodelled: [], extra: [] });
    expect(shielded).toMatchObject({ worstHit: 10, unmodelled: [], extra: [] });
    expect(shielded.damage.mid).toBeLessThan(bare.damage.mid / 5);
    expect(fightLine(bare)).toMatch(/that is \d+ Lobster, more than a bag holds/);
    expect(shielded.assumed.join(' ')).toMatch(/takes the worse of them for every attack/);
    // An attack the mechanics do not cover still keeps a fight out of the model.
    const odd = estimateFight({ ...base, foe: { ...base.foe, name: 'Brutus', maxHit: 1 }, levels: { ...base.levels, hitpoints: 99 } })!;
    expect(odd.extra).toEqual(['3 (melee)']);
    expect(odd.unmodelled).toContain('additional attack: 3 (melee)');
  });

  it('a training step is left to the training estimate; no game data, no estimate', () => {
    expect(stepFightFoes(retiredStep('S3-08')!)).toEqual([]);
    expect(estimateStepFights(stepById.get('S2-08')!, null, gearOf(IRON))).toEqual([]);
    expect(estimateStepFights(stepById.get('S2-08')!, { attack: 20, strength: 20, defence: 1, hitpoints: 20 }, null)).toEqual([]);
  });

  it('S03: an unread Hitpoints level gives no estimate, never a guessed full health', () => {
    const step = stepById.get('S2-08')!;
    expect(estimateStepFights(step, { attack: 20, strength: 20, defence: 1, hitpoints: 20 }, gearOf(IRON))).toHaveLength(1);
    expect(estimateStepFights(step, { attack: 20, strength: 20, defence: 1 }, gearOf(IRON))).toEqual([]);
  });

  it('Desert Treasure I: a prayer leaves a boss\'s weaker attack at its own max hit, and bosses on their own trips are packed apart', () => {
    const fights = estimateStepFights(stepById.get('S9-121')!, { attack: 70, strength: 70, defence: 70, hitpoints: 70, prayer: 50 }, gearOf(IRON));
    expect(fights.find((f) => f.foe.name === 'Dessous')!.worstHit).toBe(5);
    expect(tripFood(fights)).toBeLessThan(Math.ceil(fights.reduce((n, f) => n + f.food.high, 0)));
  });
});

describe('the opponents of a step (combat audit, 2.66.0)', () => {
  it('a members quest fight is estimated with its members version when there is no free one', async () => {
    const { stepFightFoes, stepFightNames } = await import('./fightEstimate');
    const { stepById } = await import('../../data');
    expect(stepFightFoes(stepById.get('S8-01')!).map((f) => [f.name, f.members])).toEqual([['Temple Guardian', true]]);
    expect(stepFightFoes(stepById.get('S8-02')!).map((f) => f.name)).toEqual(['Ghast']);
    // A free version wins where there is one: the level 82 demon of Melzar's Maze, fought from the safespot.
    expect(stepFightFoes(stepById.get('S5-03')!).map((f) => [f.name, f.members])).toEqual([['Melzar the Mad', false], ['Lesser demon', false]]);
    expect(stepFightNames(stepById.get('S3-04')!)).toEqual(['Ancient Guardian']);
    expect(stepFightNames(retiredStep('S4-03')!)).toEqual([]);
    // fightMechanics.json version: Between a Rock's scorpions and its avatar after 15 gold ore.
    expect(stepFightFoes(stepById.get('S9-113')!).map((f) => [f.name, f.combat])).toEqual([['Scorpion', 14], ['Arzinian Avatar of Ranging', 75]]);
    // Forms that share one pool of Hitpoints split it (the Strange Creature's 550, and its shield of 75).
    const forms = stepFightFoes(stepById.get('S9-157')!).filter((f) => f.name.startsWith('Strange Creature'));
    expect(forms.map((f) => f.version)).toEqual(['Ranged', 'Melee', 'Shielded', 'Post-shield']);
    expect(forms.reduce((n, f) => n + f.hitpoints, 0)).toBe(550 + 75);
    expect(forms.map((f) => f.beyond)).toEqual([345, 185, 110, 0]);
  });
});

describe('brews', () => {
  it('heal a bag with brews and one super restore dose for three brew doses (two from level 90), at one dose of drain', () => {
    // 10 pieces of 20-heal food at 85% use is 170 Hitpoints; a dose heals ⌊87 × 15/100⌋ + 2 = 15, so 12 doses: 3 brews and 4 restore doses, or 6.
    const fight = { foe: { name: 'Goblin' }, food: { low: 0, mid: 0, high: 10 } } as unknown as FightEstimate;
    expect(tripBrews([fight], 20, { hitpoints: 87, attack: 89 }, () => 0).get('')).toEqual([3, 1]);
    expect(tripBrews([fight], 20, { hitpoints: 87, attack: 90 }, () => 0).get('')).toEqual([3, 2]);
    expect(brewedStats({ attack: 75, strength: 1, defence: 60 })).toEqual({ attack: 66, strength: 1, defence: 60 });
  });

  it('a melee-only fight (Knight Waves) has no estimate with a bow, so the setup fights with a melee weapon', () => {
    const step = stepById.get('S9-141')!, lv = { attack: 70, strength: 70, defence: 70, hitpoints: 70, ranged: 70 };
    const bow = { equipment: [{ id: id('Maple shortbow'), name: 'Maple shortbow', slot: 'weapon' }, { id: 884, name: 'Mithril arrow', slot: 'ammo', count: 500 }], inventory: [], coins: 0, bankCoins: 0 } as GearState;
    expect(estimateStepFights(step, lv, bow)).toEqual([]);
    expect(estimateStepFights(step, lv, gearOf(['Mithril scimitar']))).toHaveLength(8);
  });

  it('a prayer\'s left style hits only its Wiki share of the attacks (Typhor: melee or magic at random)', () => {
    const base = { levels: { attack: 85, strength: 85, defence: 85, hitpoints: 85, prayer: 70 }, weapon: null, neck: null, armour: [], food: { name: 'Shark', heals: 20 } };
    // Typhor's infobox (OSRS Wiki Typhor rev 15425135); The Fremennik Exiles is held, so the foe is not in combatFoes.json.
    const typhor = { name: 'Typhor', combat: 218, members: true, hitpoints: 360, attackLevel: 186, strengthLevel: 186, defenceLevel: 186, magicLevel: 186, attackBonus: 0, defence: { stab: 30, slash: 30, crush: 0, magic: 30, ranged: 0 }, attackStyle: 'magic', maxHit: 20, speedTicks: 4, aggressive: true, magicBonus: 0 };
    const mech = FIGHT_MECHANICS.Typhor!;
    (FIGHT_MECHANICS as Record<string, typeof mech>)['Typhor (every attack)'] = { ...mech, prayer: { ...mech.prayer!, leftShare: undefined } };
    const half = estimateFight({ ...base, foe: typhor })!, all = estimateFight({ ...base, foe: { ...typhor, name: 'Typhor (every attack)' } })!;
    expect(half.damage.mid).toBeLessThan(all.damage.mid);
  });

  it('a prayer that lessens a foe\'s hits lets its cut share through instead of blocking them (Vanstrom Klause)', () => {
    const base = { levels: { attack: 85, strength: 85, defence: 85, hitpoints: 85, prayer: 70 }, weapon: null, neck: null, armour: [], food: { name: 'Shark', heals: 20 } };
    const vanstrom = { ...COMBAT_FOES.find((f) => f.name === 'Kolodion')!, name: 'Vanstrom (cut test)', maxHit: 24 };
    (FIGHT_MECHANICS as Record<string, (typeof FIGHT_MECHANICS)[string]>)['Vanstrom (cut test)'] = { url: '', facts: [], prayer: { name: 'Protect from Magic', level: 37, distance: 'anywhere', cut: 0.5 } };
    const cut = estimateFight({ ...base, foe: vanstrom })!, full = estimateFight({ ...base, foe: { ...vanstrom, name: 'Vanstrom (no prayer)' } })!;
    expect(cut.damage.mid).toBeGreaterThan(0);
    expect(cut.damage.mid).toBeLessThan(full.damage.mid);
  });

  it('a bought boost counts only when the step carries its potion (Hopespear\'s Will)', () => {
    const base = { foe: COMBAT_FOES.find((f) => f.name === "Strongbones (Hopespear's Will)")!, levels: { attack: 85, strength: 85, defence: 85, hitpoints: 85, prayer: 70 }, weapon: null, neck: null, armour: [], food: { name: 'Shark', heals: 20 } };
    const plain = estimateFight(base)!, boosted = estimateFight({ ...base, carried: ['Super combat potion(4)'] })!;
    expect(boosted.seconds.mid).toBeLessThan(plain.seconds.mid);
    expect(boosted.food.high).toBeLessThan(plain.food.high);
  });
});

describe('potions of any fight', () => {
  it('count once they are carried, also where the fight has no facts of its own', () => {
    const base = { foe: COMBAT_FOES.find((f) => f.name === 'Moss giant')!, levels: { attack: 40, strength: 40, defence: 40, hitpoints: 40 }, weapon: null, neck: null, armour: [], food: { name: 'Shark', heals: 20 } };
    expect(estimateFight({ ...base, carried: ['Super combat potion(4)'] })!.seconds.mid).toBeLessThan(estimateFight(base)!.seconds.mid);
  });

  it('replace a weaker free one, whose prayers stay on (Perilous Moons)', () => {
    const base = { foe: COMBAT_FOES.find((f) => f.name === 'Blue Moon')!, levels: { attack: 60, strength: 60, defence: 60, hitpoints: 60, prayer: 45 }, weapon: null, neck: null, armour: [], food: { name: 'Shark', heals: 20 } };
    expect(estimateFight({ ...base, carried: ['Super combat potion(4)'] })!.seconds.mid).toBeLessThan(estimateFight(base)!.seconds.mid);
  });

  it('keep a protection prayer on for the length of the fight', () => {
    // 600 seconds drain 200 points; 50 are the player's own, and a dose restores 7 + 50/4 = 19, so 8 doses.
    const fights = [{ foe: { name: 'Ranis Drakan' }, protect: 'Protect from Magic', seconds: { low: 0, mid: 0, high: 600 } }] as unknown as FightEstimate[];
    expect(prayerPotions({}, fights, 50)('Ranis Drakan')).toBe(2);
    expect(prayerPotions({ itemsRequired: [{ nameEn: 'Prayer potion(4)', amount: 3, howToGet: '' }] }, fights, 50)('Ranis Drakan')).toBe(0);
  });
});

describe('a combat spell cast in reach', () => {
  // The foe still attacks, so food counts as in melee; the hits are the spell's (Earth Wave on a mithril dragon, weak to earth), and the runes pay for the casts.
  const dragon = COMBAT_FOES.find((f) => f.name === 'Mithril dragon')!;
  const mech = FIGHT_MECHANICS as Record<string, (typeof FIGHT_MECHANICS)[string]>;
  mech['Mithril dragon (spell test)'] = { url: '', facts: [], spell: 'Earth Wave' };
  const base = { levels: { attack: 75, strength: 75, defence: 75, hitpoints: 80, magic: 75 }, weapon: gearPieceByName('Staff of earth'), neck: null, armour: [], food: { name: 'Shark', heals: 20 } };
  it('Blood Blitz heals its caster, Mystic Might raises its accuracy, and restored brews keep the levels (Fragment of Seren)', () => {
    const seren = COMBAT_FOES.find((f) => f.name === 'Fragment of Seren')!;
    const base = { foe: seren, levels: { attack: 80, strength: 80, defence: 80, hitpoints: 85, magic: 85, prayer: 44 }, weapon: null, neck: null, armour: [], food: { name: 'Shark', heals: 20 } };
    const plain = estimateFight(base)!, might = estimateFight({ ...base, levels: { ...base.levels, prayer: 45 } })!;
    expect(might.hitChance).toBeGreaterThan(plain.hitChance);
    expect(estimateFight({ ...base, levels: { ...base.levels, magic: 79 } })).toBeNull();
    // The other opponents of the step are fought on a brew's drain; hers is undone before it counts.
    const gear = { equipment: [{ id: 0, name: 'Dragon scimitar', slot: 'weapon' }], inventory: [], coins: 0, bankCoins: 0 };
    const step = stepById.get('S9-161')!, [full, brewed] = [false, true].map((b) => estimateStepFights(step, base.levels, gear as never, base.food, undefined, b));
    const time = (fights: FightEstimate[], name: string) => fights.find((e) => e.foe.name === name)!.seconds.mid;
    expect(time(brewed, 'Fragment of Seren')).toBe(time(full, 'Fragment of Seren'));
    expect(time(brewed, 'Arianwyn')).toBeGreaterThan(time(full, 'Arianwyn'));
  });

  it('rolls the spell against the foe and counts the casts the runes must pay for', () => {
    const cast = estimateFight({ ...base, foe: { ...dragon, name: 'Mithril dragon (spell test)' } })!;
    expect(cast.spell).toBe('Earth Wave');
    expect(cast.maxHit).toBeGreaterThan(19);
    expect(cast.casts!.high).toBeGreaterThan(cast.casts!.mid);
    const short = estimateFight({ ...base, foe: { ...dragon, name: 'Mithril dragon (spell test)' }, casts: 3 })!;
    expect(short.cannot).toMatch(/pay for 3 casts of Earth Wave/);
  });
});

it('a second phase whose hits never miss and ignore the prayer costs more than the same Hitpoints of the first', () => {
  const foe = { ...COMBAT_FOES.find((f) => f.name === 'Kolodion')!, maxHit: 24 };
  const mech = FIGHT_MECHANICS as Record<string, (typeof FIGHT_MECHANICS)[string]>;
  const prayer = { name: 'Protect from Magic', level: 37, distance: 'anywhere', cut: 0.5 };
  mech['Enraged test'] = { url: '', facts: [], prayer, enraged: 100 };
  mech['Longer test'] = { url: '', facts: [], prayer, heals: 100 };
  const base = { levels: { attack: 85, strength: 85, defence: 85, hitpoints: 85, prayer: 70 }, weapon: null, neck: null, armour: [], food: { name: 'Shark', heals: 20 } };
  const enraged = estimateFight({ ...base, foe: { ...foe, name: 'Enraged test' } })!, longer = estimateFight({ ...base, foe: { ...foe, name: 'Longer test' } })!;
  expect(enraged.damage.mid).toBeGreaterThan(longer.damage.mid);
});

it('Piety joins a prayed fight once Knight Waves is done, at 70 Prayer and Defence', () => {
  const foe = COMBAT_FOES.find((f) => f.name === 'Kolodion')!;
  (FIGHT_MECHANICS as Record<string, (typeof FIGHT_MECHANICS)[string]>)['Piety test'] = { url: '', facts: [], boost: { flat: 0, percent: 0, prayers: true } };
  const at = (prayer: number, quests: string[]) => estimateFight({ foe: { ...foe, name: 'Piety test' }, levels: { attack: 75, strength: 75, defence: 75, hitpoints: 75, prayer }, weapon: gearPieceByName('Dragon scimitar'), neck: null, armour: [], food: { name: 'Shark', heals: 20 }, quests: new Set(quests) })!.seconds.mid;
  expect(at(70, ['Knight Waves Training Ground'])).toBeLessThan(at(70, []));
  expect(at(59, ['Knight Waves Training Ground'])).toBe(at(59, []));
});

it("a worn item that strengthens the hits counts when the step carries it (Efaritay's aid)", () => {
  const foe = COMBAT_FOES.find((f) => f.name === 'Damien Leucurte')!;
  const at = (carried: string[]) => estimateFight({ foe, levels: { attack: 80, strength: 80, defence: 80, hitpoints: 80 }, weapon: null, neck: null, armour: [], food: { name: 'Shark', heals: 20 }, carried })!;
  expect(at(["Efaritay's aid"]).hitChance).toBeGreaterThan(at([]).hitChance);
  expect(at(["Efaritay's aid"]).seconds.mid).toBeLessThan(at([]).seconds.mid / 1.1);
});

it('a crossbow fight drinks its own Ranging potion beside another potion, and counts Eagle Eye', () => {
  const foe = COMBAT_FOES.find((f) => f.name === 'Galvek')!;
  const at = (carried: string[], prayer = 70) => estimateFight({ foe, levels: { attack: 75, strength: 75, defence: 75, hitpoints: 80, prayer, magic: 80, ranged: 75 }, weapon: null,
    neck: null, armour: [], worn: ['Anti-dragon shield'], food: { name: 'Shark', heals: 20 }, carried })!;
  const potion = at(['Super combat potion(4)', 'Ranging potion(4)']);
  expect(potion.boosts).toEqual(['Eagle Eye']);
  expect(potion.seconds.mid).toBeLessThan(at(['Super combat potion(4)']).seconds.mid);
  expect(at(['Ranging potion(4)'], 40).boosts).toEqual(['Hawk Eye']);
});

it('a fight against magic changes into the dragonhide of the bag when it saves food', () => {
  const step = stepById.get('S9-131')!, quests = new Set(['Dragon Slayer I']);
  const gear = { equipment: ['Dragon scimitar', 'Rune platebody', 'Rune platelegs'].map((name) => ({ id: gearPieceByName(name)!.id, name, slot: gearPieceByName(name)!.slot, count: 1 })), inventory: [], coins: 0, bankCoins: 0 };
  const at = (ranged: number) => {
    const hide = hideFor({ attack: 70, strength: 70, defence: 70, ranged }, quests, () => true) ?? [];
    return estimateStepFights({ ...step, itemsRequired: [...step.itemsRequired ?? [], ...hide.map((nameEn) => ({ nameEn, amount: 0, howToGet: '' }))] },
      { attack: 70, strength: 70, defence: 70, hitpoints: 72, prayer: 60, magic: 70, ranged }, gear, undefined, quests).find((f) => f.foe.name === 'Ranis Drakan')!;
  };
  expect(at(70).spare?.armour).toEqual(["Black d'hide body", "Black d'hide chaps"]);
  expect(at(55).spare?.armour).toEqual(["Blue d'hide body", "Blue d'hide chaps"]);
  expect(at(1).spare).toBeUndefined();
  expect(at(70).food.high).toBeLessThan(at(1).food.high - 2);
});
