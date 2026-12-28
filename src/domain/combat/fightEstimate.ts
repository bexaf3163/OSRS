// One quest fight with the kit the player has now (combat estimate group 7, 2.63.0): Count Draynor, Ithoi, Brutus, Melzar, the Lesser demon, Elvarg,
// the Black Knights, the Ancient Guardian. The same rolls as the training estimate (combatEstimate.ts): the player's hits against the opponent's
// defence, its swings while the fight lasts against the worn armour, and the fight's own mechanics from data (fightMechanics.json). One fight,
// at the current levels, with the safest melee style (the least damage taken), or the route's spell from a spot it cannot reach. It is an
// estimate: the range holds about 9 outcomes in 10, and no kit guarantees survival.

import { stepFood as foodOfStep } from '../player/foodStock';
import { ARMOUR_SLOTS, equippedBySlot, EXTRA_SLOTS, gearData, gearPieceByName, meleeAs, openPrayer, relevantDefence, shootsOnly, SLOTS, wornBonus, type TrainStyle } from './gearAdvisor';
import type { GearState } from '../../services/runeliteBridge';
import type { GearPiece, Step, StepItemRequirement } from '../../types';
import { attacksToKill, boltCounts, chainDamage, COMBAT_FOES, foeLabel, hitChance, prayedFoe, spread, swingDamage, swingsOfFight, type CombatFoe, type Range, EAT_SECONDS } from './combatEstimate';
import { THREATS } from '../../data/threats';
import { FIGHT_MECHANICS, POTIONS, PRAYED, PROTECTIONS, type FightMechanics } from '../../data/fightMechanics';
import { nameKey } from '../items/itemKey';
import { ALL_SPELLS, spellHit, STAFFS } from './magicPlan';
import { BOLT_EFFECTS, rangedHit } from './rangedAmmo';
import { arrowsFor } from './rangedLoadout';
import { hideFor, sparesFor } from './spares';
import { canWear } from '../items/gearRequirements';
import { PRAYER_POTION } from './combatRates';

const TICK = 0.6;
const STYLES: TrainStyle[] = ['accurate', 'aggressive', 'controlled', 'defensive'];
const STYLE_WORD: Record<FightStyle, string> = { accurate: 'Accurate', aggressive: 'Aggressive', controlled: 'Controlled', defensive: 'Defensive', rapid: 'Rapid' };
/** A melee style, or a bow's rapid shots. */
type FightStyle = TrainStyle | 'rapid';
/** Overheal and eating early waste part of each piece (as the training estimate). */
const USABLE: [number, number] = [0.85, 1];

export interface FightEstimate {
  foe: CombatFoe;
  style: FightStyle;
  /** The fight alone, seconds. */
  seconds: Range;
  /** Damage taken over the fight, before eating. */
  damage: Range;
  /** Pieces of the given food: the damage beyond the health kept above its worst hits. */
  food: Range;
  foodName: string;
  /** The player's chance to hit and max hit with that style. */
  hitChance: number;
  maxHit: number;
  /** Its chance to hit the player. */
  foeHitChance: number;
  /** The largest single hit the fight can land with the kit as estimated (a special, unprotected dragonfire). */
  worstHit: number;
  assumed: string[];
  /** Its other attacks from the wiki (a special, dragonfire) that no mechanic entry covers: said, not modelled. */
  extra: string[];
  /** Ordinary damage rolls cannot prove readiness when a required mechanic is outside the model. */
  unmodelled: readonly string[];
  /** Modelled, and these levels and kit cannot win it (his regeneration outpaces the hits): more levels or kit change it. */
  cannot?: string;
  /** Cast with this spell, from a safespot or in the foe's reach (fightMechanics.json safespot, spell): the casts it takes. */
  spell?: string;
  casts?: Range;
  /** The prayer that blocks every attack while the spell is cast (Kolodion's Protect from Magic). */
  prayer?: string;
  /** Shot with a bow: the shots it takes, each with an arrow from the quiver. */
  shots?: Range;
  /** Its bow and arrows, when they are not the worn ones. */
  ammo?: { bow: string; item: string };
  /** The prayer kept on for the whole fight. */
  protect?: string;
  /** The boost prayers the estimate counts on. */
  boosts?: readonly string[];
  /** What of the bag's spares it is fought with. */
  spare?: FightInput['spare'];
}

export interface FightInput {
  foe: CombatFoe;
  levels: { attack: number; strength: number; defence: number; hitpoints: number; magic?: number; ranged?: number; prayer?: number };
  weapon: GearPiece | null;
  neck: GearPiece | null;
  /** The finished quests, for the prayers they open; absent: only the prayers every player has. */
  quests?: ReadonlySet<string>;
  armour: GearPiece[];
  unknownPieces?: number;
  food: { name: string; heals: number };
  currentHp?: number | null;
  /** What the step's kit puts in the inventory: a carried mechanic (garlic, the stake) counts only with its item among them. */
  carried?: readonly string[];
  /** Worn item names, for a named protection (the Anti-dragon shield). */
  worn?: readonly string[];
  /** Taken from the bag for this fight, in place of the worn weapon (spares.ts). */
  spare?: { ammo?: { bow: string; item: string }; spell?: string; armour?: readonly string[] };
  /** A protection prayer against its one attack style (fightMechanics.json prayed). */
  pray?: FightMechanics['prayer'];
  /** The opponents its mechanics say come first (fightMechanics.json company), from the same table. */
  company?: readonly CombatFoe[];
  /** Casts of a safespot fight's spell that the step's runes pay for. */
  casts?: number;
  /** The worn arrows, for a bow (a weapon that only shoots). */
  ammo?: string;
}

/** Its chance to hit the player: melee against the worn armour's bonus of its type; magic against the player's magic defence. */
function foeChance(foe: CombatFoe, inp: FightInput, style: TrainStyle, weapon: GearPiece | null): number {
  // "All" (the Tormented Demon) attacks with every style: the one that lands most often counts.
  if (foe.attackStyle === 'all') return Math.max(...['melee', 'ranged', 'magic'].map((attackStyle) => foeChance({ ...foe, attackStyle }, inp, style, weapon)));
  const gear = [weapon, inp.neck, ...inp.armour];
  const stance = style === 'defensive' ? 3 : 0;
  const effDef = inp.levels.defence + stance + 8;
  if (foe.attackStyle === 'magic') {
    // OSRS (the Wiki DPS calculator): magic level 70%, defence level 30%, then the stance and +8. Its own magic attack bonus comes from the infobox, counted as 0 when absent.
    const magic = inp.levels.magic ?? 1;
    const eff = Math.floor(magic * 0.7) + Math.floor(inp.levels.defence * 0.3) + stance + 8;
    const bonus = gear.reduce((s, p) => s + (p?.defence.magic ?? 0), 0);
    return hitChance((foe.magicLevel + 9) * ((foe.magicBonus ?? 0) + 64), eff * (bonus + 64));
  }
  // The Wiki's plain "Melee" names no style, so the weakest melee defence counts.
  const type = (['stab', 'slash', 'crush', 'ranged'] as const).find((t) => t === foe.attackStyle) ?? (foe.attackStyle === 'melee' ? null : 'crush');
  const bonus = gear.reduce((s, p) => s + relevantDefence(p, type), 0);
  return hitChance((foe.attackLevel + 9) * (foe.attackBonus + 64), effDef * (bonus + 64));
}

const keysOf = new WeakMap<readonly string[], ReadonlySet<string>>();
function held(names: readonly string[] | undefined, item: string): boolean {
  if (!names) return false;
  let keys = keysOf.get(names);
  if (!keys) keysOf.set(names, keys = new Set(names.map(nameKey)));
  return keys.has(nameKey(item));
}
/** Regeneration is a rate against the player's own: past this many hit points of work the fight is not one to plan. */
const REGEN_CAP = 600;

interface Rolls { style: FightStyle; atkMean: number; atkVar: number; secMean: number; secVar: number; dmgMean: number; dmgVar: number; chance: number; max: number; foeC: number; worst: number; keep: number }

/**
 * One opponent with the safest style: the player's hits against its defence, its swings against the worn armour, and what the wiki says of
 * this fight beyond that (fightMechanics.json): levels an item drains and their return, regeneration, the weapon the fight is done with,
 * a special after every few attacks, another attack with no known share. 'cannot' - the hits do not outpace its regeneration.
 */
function rolls(foe: CombatFoe, inp: FightInput, mech: FightMechanics | null, multiplier: number): Rolls | 'cannot' | null {
  const carried = (mech?.carried ?? []).filter((c) => held(inp.carried, c.item));
  const weapon = mech?.ammo ? null : mech?.weapon ? gearPieceByName(mech.weapon.item) : inp.weapon;
  if (mech?.melee && shootsOnly(weapon)) return null;
  const aid = mech?.aid && held(inp.carried, mech.aid.item) ? mech.aid : null;
  const drain = (key: 'hitpoints' | 'attack' | 'strength' | 'defence') => carried.reduce((n, c) => n + (c.drain[key] ?? 0), 0);
  const restoreTicks = carried.length ? Math.min(...carried.map((c) => c.restoreTicks)) : Infinity;
  const bonus = carried.reduce((n, c) => n + (c.maxHitBonus ?? 0), 0);
  // Another attack whose share the wiki does not give always lands and rolls 0..max: the worse one stands for every swing.
  const others = (mech?.attacks ?? []).map((a) => (a.protection && !PROTECTIONS[a.protection]?.some((name) => held(inp.worn, name)) ? a.unprotected ?? a.maxHit : a.maxHit));
  const special = mech?.specials?.[0];
  const specialHit = special ? Math.min(special.maxHit, Math.ceil(special.hitpointsShare * inp.levels.hitpoints)) : 0;
  const share = special ? 1 / (special.afterAttacks + 1) : 0;
  const bolt = BOLT_EFFECTS[mech?.ammo?.item ?? ''];
  // A magic prayer raises the accuracy of the spell, not the level that opens it.
  const mystic = mech?.spell && mech.boost?.prayers ? openPrayer('magic', inp.levels, inp.quests)?.mult ?? 1 : 1;
  let best: Rolls | null = null;
  let outpaced = false;
  for (const style of STYLES) {
    // Drained levels come back 1 every restoreTicks: the fight is rolled at their mean level over its length, to a fixed point. Only the
    // kill's length decides that point; the opponent's swings (swingsOfFight) are counted once, at the settled levels.
    let settled: { weakened: CombatFoe; hit: Hit; max: number; hp: number; a: { mean: number; variance: number; counts?: number[] } } | null = null;
    for (let pass = 0, restored = 0; pass < 6; pass++) {
      const level = (now: number, lost: number) => Math.min(now, Math.max(0, now - lost) + restored);
      const weakened = { ...foe, attackLevel: level(foe.attackLevel, drain('attack')), defenceLevel: level(foe.defenceLevel, drain('defence')) };
      const hit = playerHit(inp, weapon, style, weakened, mech?.ammo, mech?.spell, (mech?.weapon?.accuracy ?? 1) * (aid?.accuracy ?? 1) * mystic);
      if (!hit) { settled = null; break; }
      const max = hit.maxHit + bonus;
      let hp = Math.ceil(Math.max(1, foe.hitpoints + (mech?.heals ?? 0) - drain('hitpoints')) / (multiplier * (aid?.damage ?? 1)));
      if (mech?.regenTicks) {
        // The player's mean damage a tick (a successful 0 counted as 1, as the rolls below) against 1 hit point every regenTicks.
        const perTick = (hit.hitChance * (max * (max + 1) / 2 + 1)) / (max + 1) / (hit.speed / TICK);
        const scaled = perTick > 1 / mech.regenTicks ? Math.ceil((hp * perTick) / (perTick - 1 / mech.regenTicks)) : Infinity;
        if (scaled > REGEN_CAP) { outpaced = true; settled = null; break; }
        hp = scaled;
      }
      const a = bolt ? boltCounts(hp, max, hit.hitChance, bolt, foe.beyond) : attacksToKill(hp, max, hit.hitChance);
      if (!Number.isFinite(a.mean)) { settled = null; break; }
      settled = { weakened, hit, max, hp, a };
      const next = Number.isFinite(restoreTicks) ? Math.floor(a.mean * hit.speed / (2 * restoreTicks * TICK)) : 0;
      if (next <= restored) break;
      restored = next;
    }
    if (!settled) continue;
    const { weakened, hit, max, hp, a } = settled;
    const foeC = foeChance(weakened, inp, style, weapon);
    const plain = mech?.chain ? chainDamage(foeC, mech.chain) : swingDamage(foeC, foe.maxHit);
    const other = others.map((n) => swingDamage(1, n)).sort((x, y) => y.mean - x.mean)[0];
    const swing = other && other.mean > plain.mean ? other : plain;
    const sw = swingsOfFight(a, hp, max, hit.hitChance, true, Math.round(hit.speed / TICK), foe.speedTicks);
    const perSwing = (1 - share) * swing.mean + share * specialHit;
    const rolled = Math.max(foe.maxHit, ...others);
    const row: Rolls = {
      style: shootsOnly(weapon) || mech?.ammo ? 'rapid' : style, atkMean: a.mean, atkVar: a.variance, secMean: a.mean * hit.speed, secVar: a.variance * hit.speed ** 2, dmgMean: sw.mean * perSwing + (bolt ? a.mean * bolt.chance * bolt.ownShare * inp.levels.hitpoints : 0),
      dmgVar: sw.mean * (1 - share) * (swing.square - swing.mean ** 2) + sw.variance * perSwing ** 2,
      chance: hit.hitChance, max, foeC, worst: Math.max(rolled, specialHit), keep: Math.max(2 * rolled, specialHit + foe.maxHit),
    };
    if (!best || row.dmgMean < best.dmgMean - 1e-9 || (Math.abs(row.dmgMean - best.dmgMean) <= 1e-9 && row.secMean < best.secMean)) best = row;
  }
  return best ?? (outpaced ? 'cannot' : null);
}

interface Hit { hitChance: number; maxHit: number; speed: number }
/** The player's hit: melee with the weapon in the style, or a bow's rapid shots with the worn arrows (rangedAmmo.rangedHit), one style only.
 * A fight's own bow and arrow (fightMechanics.json ammo) replace the worn weapon and arrows. */
function playerHit(inp: FightInput, weapon: GearPiece | null, style: TrainStyle, foe: CombatFoe, ammo?: FightMechanics['ammo'], spell?: string, accuracy = 1): Hit | null {
  // A spell cast in the foe's reach (fightMechanics.json spell): the worn magic attack bonus counts, armour that lowers it too, one cast every 5 ticks.
  if (spell) {
    const known = ALL_SPELLS.find((s) => s.name === spell);
    const bonus = [weapon, inp.neck, ...inp.armour].reduce((n, p) => n + (p?.attack.magic ?? 0), 0);
    const h = known && style === 'accurate' && inp.levels.magic !== undefined ? spellHit(known, inp.levels.magic, bonus, foe, accuracy) : null;
    return h ? { hitChance: h.chance, maxHit: h.maxHit, speed: SPELL_TICKS * TICK } : null;
  }
  const bow = ammo?.bow ?? (shootsOnly(weapon) ? weapon!.name : null);
  if (bow === null) return meleeAs({ attack: inp.levels.attack, strength: inp.levels.strength, defence: inp.levels.defence }, weapon, wornBonus([inp.neck, ...inp.armour]), style, foe, { accuracy });
  const arrow = ammo?.item ?? inp.ammo;
  // A bow fires only the arrows its tier takes (rangedLoadout.arrowsFor): others cannot be shot, so there is no estimate.
  if (style !== 'accurate' || inp.levels.ranged === undefined || !arrow || (!ammo && !arrowsFor(bow).includes(arrow))) return null;
  const worn = (inp.worn ?? []).filter((n) => !ammo || n !== inp.weapon?.name);
  const r = rangedHit(inp.levels.ranged, bow, arrow, worn, foe, 'rapid');
  return r ? { hitChance: r.chance, maxHit: r.maxHit, speed: r.speedTicks * TICK } : null;
}

/** The encounter search asks for the same fight many times (each kit, each trained level): identical inputs give the same estimate. */
const estimates = new Map<string, FightEstimate | null>();
/** The best way to fight one foe with a step's kit: each answer compares up to 16 of the estimates above. */
const chosen = new Map<string, FightEstimate[]>();
const pieceKey = (p: GearPiece | null) => p?.id ?? '-';
const ids = new WeakMap<object, number>(), texts = new Map<string, number>();
let nextId = 0;
/** A number for a part of the key: one foe, bag and armour serve every kit of a step, and writing them out each time cost as much as the fights. */
function idOf(value: object | undefined, text = () => JSON.stringify(value)): number | null {
  if (!value) return null;
  let id = ids.get(value);
  if (id === undefined) {
    const written = text();
    texts.set(written, id = texts.get(written) ?? nextId++);
    ids.set(value, id);
  }
  return id;
}
export function estimateFight(inp: FightInput): FightEstimate | null {
  const mech = FIGHT_MECHANICS[inp.foe.name];
  const key = JSON.stringify([inp.spare, inp.pray?.name, idOf(inp.foe), idOf(inp.levels), pieceKey(inp.weapon), pieceKey(inp.neck), idOf(inp.armour, () => inp.armour.map(pieceKey).join()),
    inp.unknownPieces ?? 0, inp.food, inp.currentHp ?? null, mech?.boost?.prayers ? openPrayer('attack', inp.levels, inp.quests)?.name : null,
    Object.keys(POTIONS).find((name) => held(inp.carried, name)) ?? null, mech ? [idOf(inp.carried), idOf(inp.worn), (inp.company ?? []).map(f => [f.name, f.version]), inp.casts ?? null] : null, inp.ammo ?? null, shootsOnly(inp.weapon) ? idOf(inp.worn) : null]);
  if (estimates.has(key)) return estimates.get(key)!;
  // One Members turn asks for about 7,000 fights: a 2,000 cap computed half of them again.
  if (estimates.size > 20_000) { estimates.clear(); chosen.clear(); texts.clear(); }
  const result = rollFight(inp);
  estimates.set(key, result);
  return result;
}

/** The boost a fight has with this carried potion: a stronger one replaces the fight area's own (the moonlight potion), whose prayers stay on. */
function boostOf(mech: FightMechanics | null, potion = ''): FightMechanics['boost'] {
  const own = mech?.boost && (!mech.boost.item || mech.boost.item === potion) ? mech.boost : undefined, carried = POTIONS[potion];
  return own && carried && own.percent && own.percent < carried.percent ? { ...carried, prayers: own.prayers } : own ?? carried;
}

/** The Ranged level the weakest of the foe's bows needs; 0 without such a list. */
export const bowLevel = (foe: string) => gearPieceByName(FIGHT_MECHANICS[foe]?.bows?.at(-1)?.bow ?? '')?.req?.ranged ?? 0;

/** The strongest of the foe's bows these levels can wield, else the weakest. */
function bowFor(foe: string, levels: Partial<Record<string, number>>): FightMechanics['ammo'] {
  const bows = FIGHT_MECHANICS[foe]?.bows;
  return bows?.find((b) => canWear(gearPieceByName(b.bow)!, levels)) ?? bows?.at(-1);
}

/** How long a fight takes with its eating, for comparing ways to fight it. */
export const fightWork = (e: FightEstimate) => (e.cannot ? Infinity : e.seconds.mid + e.food.mid * EAT_SECONDS);

/** A spell cast in the foe's reach: in the worn armour, or without the pieces that lower the magic attack bonus. */
function rollFight(input: FightInput): FightEstimate | null {
  const worn = rollIn(input, false), bare = FIGHT_MECHANICS[input.foe.name]?.spell || input.spare?.spell ? rollIn(input, true) : null;
  // In a full metal kit no spell lands, so only the way without it has numbers (Mage Arena II had none at all).
  return bare && (!worn || fightWork(bare) < fightWork(worn)) ? bare : worn;
}

function rollIn(input: FightInput, strip: boolean): FightEstimate | null {
  const own = FIGHT_MECHANICS[input.foe.name] ?? null, ammo = own?.ammo ?? bowFor(input.foe.name, input.levels) ?? input.spare?.ammo;
  const mech = ammo || input.spare || input.pray
    ? { ...(own ?? { url: '', facts: [] }), ...input.spare, ...(ammo ? { ammo } : {}), ...(input.pray ? { prayer: input.pray } : {}) } : own;
  if (own?.finish) input = { ...input, foe: { ...input.foe, hitpoints: own.finish } };
  // A prayer that blocks one of the foe's styles leaves the others hitting the armour.
  const foe = mech?.prayer?.leaves ? { ...input.foe, attackStyle: mech.prayer.leaves, maxHit: mech.prayer.leftMax ?? input.foe.maxHit, speedTicks: input.foe.speedTicks / (mech.prayer.leftShare ?? 1) }
    : mech?.prayer?.cut ? { ...input.foe, maxHit: Math.ceil(input.foe.maxHit * mech.prayer.cut) } : input.foe;
  if (foe.hitpoints <= 0) return null;
  // The fight's own potion comes first: Super combat for Robert the Strong is in the same bag as Galvek's Ranging potion.
  const boost = boostOf(mech, [mech?.boost?.item ?? '', ...Object.keys(POTIONS)].find((name) => held(input.carried, name)));
  // The fight area's own potion raises Attack, Strength and Defence for the whole fight; where it restores prayer, the best boost prayer of each stays on.
  const raise = (k: 'attack' | 'strength' | 'defence' | 'ranged', b: NonNullable<typeof boost>, level = input.levels[k] ?? 1) => Math.floor((level + Math.floor((level * b.percent) / 100) + b.flat)
    * (b.prayers ? openPrayer(k, input.levels, input.quests)?.mult ?? 1 : 1));
  const boosted: FightInput = boost && !mech?.spell ? {
    ...input,
    levels: { ...input.levels, ...Object.fromEntries((boost.only ? [boost.only] : ['attack', 'strength', 'defence'] as const).map((k) => [k, raise(k, boost)])) },
  } : input;
  const lowers = (p: GearPiece | null) => (p?.attack.magic ?? 0) < 0;
  const stripped = strip && !!mech?.spell && (lowers(boosted.neck) || boosted.armour.some(lowers));
  const caster: FightInput = stripped ? { ...boosted, neck: lowers(boosted.neck) ? null : boosted.neck, armour: boosted.armour.filter((p) => !lowers(p)) } : boosted;
  const hide = (mech?.armour ?? []).flatMap((n) => gearPieceByName(n) ?? []), swapped = (p: GearPiece | null | undefined) => hide.some((h) => h.slot === p?.slot);
  const dressed: FightInput = hide.length ? { ...caster, armour: [...caster.armour.filter((p) => !swapped(p)), ...hide],
    worn: [...(caster.worn ?? []).filter((n) => !swapped(gearPieceByName(n))), ...hide.map((p) => p.name)] } : caster;
  const bare: FightInput = mech?.bare ? { ...dressed, weapon: null, armour: [], unknownPieces: 0, ammo: undefined, worn: [] } : dressed;
  const cap = mech?.levelCap;
  const inp: FightInput = cap === undefined ? bare : {
    ...bare,
    levels: Object.fromEntries(Object.entries(bare.levels).map(([k, v]) => [k, Math.min(v, cap)])) as FightInput['levels'],
    currentHp: Math.min(bare.currentHp ?? cap, cap),
  };
  const assumed: string[] = [];
  if (foe.attackStyle === 'magic') assumed.push(`${foeLabel(foe)} attacks with magic: ${foe.magicBonus === undefined ? 'its magic attack bonus counted as 0' : `magic attack bonus ${foe.magicBonus}`}${inp.levels.magic === undefined ? ', your Magic as 1' : ''}`);
  if (inp.unknownPieces) assumed.push(`${inp.unknownPieces} worn item${inp.unknownPieces > 1 ? 's' : ''} without data counted as no armour`);
  if (inp.currentHp == null) assumed.push('you start at full health');
  if (stripped) assumed.push('the worn pieces that lower the magic attack bonus are taken off for the casting');
  if (mech) assumed.push(...mech.facts);
  if (mech?.safespot) return fromSafespot(inp, mech, mech.safespot, assumed);
  // Those that come first are fought with the same weapon, without its bonus against the main opponent.
  const first = mech?.weapon || mech?.ammo ? { ...mech, weapon: mech.weapon, carried: undefined, regenTicks: undefined, specials: undefined, attacks: undefined } : null;
  const main = rolls(foe, inp, mech, mech?.weapon?.damageMultiplier ?? 1);
  // Hurt only part of the time, the fight lasts 1/share as long and her hits land all of it; withstood, it lasts that many of its attacks.
  const scale = !main || main === 'cannot' ? 1
    : mech?.withstand ? mech.withstand * foe.speedTicks * TICK / main.secMean : 1 / (mech?.hurtShare ?? 1);
  // Kills in a row are independent fights: their means and variances both add up.
  const kills = mech?.kills ?? 1;
  // A blood spell heals a share of what it deals, however long the fight takes.
  const leech = (ALL_SPELLS.find((s) => s.name === mech?.spell)?.leech ?? 0) * (foe.hitpoints + (mech?.heals ?? 0)) * kills + (mech?.restores ?? 0);
  const enraged = mech?.enraged
    ? [rolls({ ...input.foe, hitpoints: mech.enraged }, inp, { ...mech, attacks: [{ label: 'second phase', maxHit: input.foe.maxHit }] }, mech.weapon?.damageMultiplier ?? 1)] : [];
  const parts = [...(inp.company ?? []).map((f) => rolls(f, inp, first, 1)), ...enraged, main && main !== 'cannot' && (scale !== 1 || kills !== 1 || leech)
    ? { ...main, atkMean: main.atkMean * kills, atkVar: main.atkVar * kills, secMean: main.secMean * scale * kills, secVar: mech?.withstand ? 0 : main.secVar * scale ** 2 * kills,
      dmgMean: Math.max(0, main.dmgMean * scale * kills - leech), dmgVar: main.dmgVar * scale ** 2 * kills } : main];
  if (parts.some((part) => part === null)) return null;
  const won = parts.filter((part): part is Rolls => part !== 'cannot' && part !== null);
  const best = won[won.length - 1] as Rolls | undefined;
  const sum = (key: 'atkMean' | 'atkVar' | 'secMean' | 'secVar' | 'dmgMean' | 'dmgVar', parts = won) => parts.reduce((n, part) => n + part[key], 0);
  const worstHit = Math.max(foe.maxHit, ...won.map((part) => part.worst));
  const margin = (inp.unknownPieces ? 0.35 : 0.15) + (foe.aggressive ? 0.1 : 0) + (foe.attackStyle === 'magic' && foe.magicBonus === undefined ? 0.15 : 0);
  const seconds = spread(sum('secMean'), sum('secVar'), margin);
  const damage = spread(sum('dmgMean'), sum('dmgVar'), margin);
  const startHp = Math.min(inp.levels.hitpoints, inp.currentHp ?? inp.levels.hitpoints);
  const buffer = Math.max(0, startHp - Math.max(2 * foe.maxHit, ...won.map((part) => part.keep)));
  const net = (d: number) => Math.max(0, d - buffer);
  const heals = inp.food.heals;
  const food: Range = {
    low: Math.floor(net(damage.low) / (heals * USABLE[1])),
    mid: Math.round(net(damage.mid) / (heals * ((USABLE[0] + USABLE[1]) / 2))),
    high: Math.ceil(net(damage.high) / (heals * USABLE[0])),
  };
  // A wiki attack above its plain hit is covered when a mechanic entry gives it (the special, the fire with and without the shield).
  const covered = new Set([...(mech?.specials ?? []).map((sp) => sp.maxHit), ...(mech?.attacks ?? []).flatMap((a) => [a.maxHit, ...(a.unprotected ? [a.unprotected] : [])])]);
  const threat = Object.values(THREATS).find((t) => t.page === foe.name);
  const extra = (threat?.hits ?? []).filter((h) => h.n > foe.maxHit && !covered.has(h.n)).map((h) => `${h.n}${h.label ? ` (${h.label})` : ''}`);
  if (extra.length) assumed.push(`its other attacks (${extra.join(', ')}) are not counted: the food is a lower bound`);
  // A warning, not a gap, so the planner can still time the step.
  if (mech?.noFood && food.high > 0) assumed.push('no food is allowed, and the fight may need some');
  const finisher = (mech?.finisher ?? []).filter((item) => !held(inp.carried, item));
  const unmodelled = [...extra.map(hit => `additional attack: ${hit}`),
    ...(finisher.length ? [`the killing blow needs ${finisher.join(' and ')} in the inventory, and this step does not carry ${finisher.length > 1 ? 'them' : 'it'}`] : []),
    ...[mech?.weapon?.item ?? [], mech?.armour ?? []].flat().filter((n) => !gearPieceByName(n)).map((n) => `no combat data for ${n}`),
    ...(mech?.spell && !ALL_SPELLS.some((s) => s.name === mech.spell) ? [`no spell data for ${mech.spell}`] : []),
    ...(mech?.spell && inp.levels.magic === undefined ? ['unread Magic level'] : []),
    ...(inp.unknownPieces ? ['worn equipment without verified combat bonuses'] : []),
    ...(foe.attackStyle === 'magic' && inp.levels.magic === undefined ? ['unread Magic level for incoming magic defence'] : []),
    ...(foe.maxHit > 0 && !['stab', 'slash', 'crush', 'melee', 'magic', 'ranged', 'all'].includes(foe.attackStyle) ? [`unsupported incoming ${foe.attackStyle} attack model`] : [])];
  // A spell cast in reach takes a cast an attack on the main opponent, which the step's runes pay for.
  const casts = mech?.spell && best ? spread(best.atkMean, best.atkVar, margin) : undefined;
  const unpaid = casts && inp.casts !== undefined && casts.high > inp.casts ? `the step's runes pay for ${inp.casts} casts of ${mech!.spell}; up to ${Math.ceil(casts.high)} may be needed` : undefined;
  const cannot = (parts.includes('cannot') ? `your hits do not outpace ${foeLabel(foe)}'s regeneration with these levels and this weapon` : undefined) ?? unpaid;
  // A prayer that blocks every attack the foe can make at the player's distance: no damage while it is on.
  const prayer = mech?.prayer;
  const blocked = prayer && !prayer.leaves && !prayer.cut;
  const unprayed = prayer && (inp.levels.prayer ?? 0) < prayer.level ? `${prayer.name} needs Prayer ${prayer.level}`
    : (inp.levels.ranged ?? 1) < bowLevel(foe.name) ? `${ammo!.bow} needs Ranged ${bowLevel(foe.name)}` : undefined;
  if (prayer) assumed.push(`${prayer.name} stays on for the whole fight (${prayer.distance}); it drains 1 prayer point every 3 seconds, and the kit brings prayer potions for what your own points do not cover`);
  const shot = won.filter((part) => part.style === 'rapid');
  const kinds = mech?.spell ? ['magic'] as const : boost?.only === 'ranged' ? ['ranged'] as const : ['strength', 'attack'] as const;
  const boosts = boost?.prayers ? [...new Set(kinds.flatMap((kind) => openPrayer(kind, input.levels, input.quests)?.name ?? []))] : [];
  return {
    foe, style: best?.style ?? 'accurate', seconds: cannot ? NEVER : seconds, damage: cannot ? NEVER : blocked ? NONE : damage, food: cannot ? NEVER : blocked ? NONE : food, foodName: inp.food.name,
    hitChance: best?.chance ?? 0, maxHit: best?.max ?? 0, foeHitChance: best?.foeC ?? 0, worstHit: blocked ? 0 : worstHit,
    assumed: [...new Set(assumed)], extra, unmodelled, ...(cannot ?? unprayed ? { cannot: cannot ?? unprayed } : {}),
    ...(casts && !cannot ? { spell: mech!.spell, casts } : {}),
    ...(ammo ? { ammo } : {}), ...(prayer ? { protect: prayer.name } : {}), ...(boosts.length ? { boosts } : {}), ...(input.spare ? { spare: input.spare } : {}), ...(shot.length && !cannot ? { shots: spread(sum('atkMean', shot), sum('atkVar', shot), margin) } : {}),
  };
}
const NEVER: Range = { low: Infinity, mid: Infinity, high: Infinity };
const NONE: Range = { low: 0, mid: 0, high: 0 };
const SPELL_TICKS = 5;

/** From a spot it cannot reach: no damage and no food. The fight is the casts until it dies, at the Magic level and the worn magic attack
 * bonus; nothing can hit you there, so a piece that lowers that bonus is taken off (the route says so). 'cannot' below the spell's level
 * or when the step's runes pay for fewer casts than the estimate's high end. */
function fromSafespot(inp: FightInput, mech: FightMechanics, { spell: name }: NonNullable<FightMechanics['safespot']>, assumed: string[]): FightEstimate {
  const { prayer, kills = 1 } = mech;
  if (prayer) assumed.push(`${prayer.name} stays on for the whole fight (${prayer.distance}); it drains 1 prayer point every 3 seconds, and the kit brings prayer potions for what your own points do not cover`);
  const unprayed = prayer && (inp.levels.prayer ?? 0) < prayer.level ? `${prayer.name} needs Prayer ${prayer.level}` : undefined;
  const spell = ALL_SPELLS.find((s) => s.name === name);
  const magic = inp.levels.magic;
  const bonus = [inp.weapon, inp.neck, ...inp.armour].reduce((n, p) => n + Math.max(0, p?.attack.magic ?? 0), 0);
  const hit = spell && magic !== undefined ? spellHit(spell, magic, bonus, inp.foe) : null;
  const a = hit ? attacksToKill(inp.foe.hitpoints, hit.maxHit, hit.chance, false) : null;
  const casts = a && Number.isFinite(a.mean) ? spread(a.mean * kills, a.variance * kills, inp.unknownPieces ? 0.35 : 0.15) : null;
  const cannot = spell && magic !== undefined && magic < spell.level ? `${spell.name} needs Magic ${spell.level}`
    : casts && inp.casts !== undefined && casts.high > inp.casts ? `the step's runes pay for ${inp.casts} casts of ${name}; up to ${Math.ceil(casts.high)} may be needed`
      : unprayed;
  const unmodelled = [...(!spell ? [`no spell data for ${name}`] : []), ...(magic === undefined ? ['unread Magic level'] : []),
    ...(inp.unknownPieces ? ['worn equipment without verified combat bonuses'] : [])];
  // In the colours no spell hurts, the player waits.
  const perCast = SPELL_TICKS * TICK / (mech.hurtShare ?? 1);
  const seconds = casts && !cannot ? { low: casts.low * perCast, mid: casts.mid * perCast, high: casts.high * perCast } : NEVER;
  return {
    foe: inp.foe, style: 'accurate', seconds, damage: NONE, food: NONE, foodName: inp.food.name, hitChance: hit?.chance ?? 0, maxHit: hit?.maxHit ?? 0,
    foeHitChance: 0, worstHit: 0, assumed: [...new Set(assumed)], extra: [], unmodelled, ...(cannot ? { cannot } : {}),
    spell: name, ...(casts ? { casts } : {}), ...(prayer ? { prayer: prayer.name, protect: prayer.name } : {}),
  };
}

/** The quest fights of a step: its foes and its threats. */
export function stepFightNames(step: Pick<Step, 'foes' | 'threats' | 'pacing'>): string[] {
  if (step.pacing) return [];
  return [...new Set([...(step.foes ?? []), ...(step.threats ?? [])])];
}

/** Whether a fight of the step models its opponent's regeneration (fightMechanics.json regenTicks): then a modelled, safe estimate of that
 * fight is the proof a quest's "regeneration" capability asks for; without it regeneration stays unknown. */
export function modelsRegeneration(step: Pick<Step, 'foes' | 'threats' | 'pacing'>): boolean {
  return stepFightFoes(step).some((foe) => FIGHT_MECHANICS[foe.name]?.regenTicks !== undefined);
}

// The monsters of a name never change, and walking the whole list for every fight was 2% of an F2P plan.
const foesOf = new Map<string, CombatFoe[]>();
function namedFoes(n: string): CombatFoe[] {
  const version = FIGHT_MECHANICS[n]?.version;
  const all = COMBAT_FOES.filter((f) => f.name === n && (!version || f.version === version));
  const phases = FIGHT_MECHANICS[n]?.phases;
  if (phases) return Object.entries(phases).flatMap(([form, hitpoints], i, forms) => all.filter((f) => (f.version ?? '') === form)
    .map((f) => ({ ...f, hitpoints, beyond: forms.slice(i + 1).reduce((n, [, left]) => n + left, 0) })));
  const free = all.filter((f) => !f.members);
  // A monster fought in consecutive forms (Witch's experiment) is every version, in order.
  return (free.length ? free : all).slice(0, FIGHT_MECHANICS[n]?.forms ? undefined : 1);
}

/** The quest fights of a step the table knows: the free version where there is one, else the members one (a members quest: Temple Guardian, Ghast). */
export function stepFightFoes(step: Pick<Step, 'foes' | 'threats' | 'pacing'>): CombatFoe[] {
  return stepFightNames(step).flatMap((n) => {
    if (!foesOf.has(n)) foesOf.set(n, namedFoes(n));
    return foesOf.get(n)!;
  });
}

/** The potion a setup of the step can add: the one it recommends, else (`buys`) one off the Grand Exchange for a melee fight. */
export function boostPotions(step: Pick<Step, 'foes' | 'threats' | 'pacing' | 'itemsRequired' | 'itemsRecommended'>, buys: boolean): StepItemRequirement[] {
  const listed = (step.itemsRecommended ?? []).filter((i) => i.nameEn in POTIONS);
  if (listed.length || !buys || step.itemsRequired?.some((i) => i.nameEn in POTIONS)) return listed;
  const best = 'Super combat potion(4)';
  const helped = stepFightFoes(step).some(({ name }) => { const m = FIGHT_MECHANICS[name] ?? null; return !m?.spell && !m?.safespot && !m?.ammo && !m?.bows && boostOf(m, best) !== boostOf(m); });
  return helped ? [{ nameEn: best, amount: 1, howToGet: '' }] : [];
}

/** How many fights the step has: one per opponent, or one per form; an opponent without numbers still counts one. */
export function stepFightCount(step: Pick<Step, 'foes' | 'threats' | 'pacing'>): number {
  const foes = stepFightFoes(step);
  return stepFightNames(step).reduce((n, name) => n + Math.max(1, foes.filter((f) => f.name === name).length), 0);
}

/** Food pieces per bag: fights on a trip of their own (`trip`) are packed apart, every other fight of the step shares one bag (''). */
export function foodBags(fights: readonly FightEstimate[], eats = (f: FightEstimate) => f.food.high, piece = 1): Map<string, number> {
  const bags = new Map<string, number>(), eaten = new Map<string, number>(); // eaten: what the trip has eaten so far, less what it found
  for (const f of fights) {
    const { trip, finds = 0 } = FIGHT_MECHANICS[f.foe.name] ?? {}, key = trip === true ? f.foe.name : trip || '', sum = (eaten.get(key) ?? 0) + eats(f);
    bags.set(key, Math.max(bags.get(key) ?? 0, sum));
    eaten.set(key, sum - finds * piece);
  }
  return bags;
}

const ROOMS = new Map(Object.entries(FIGHT_MECHANICS).flatMap(([name, { trip, room }]) => (room ? [[typeof trip === 'string' ? trip : name, room] as const] : [])));
/** The most food a bag of `foodBags` or `tripBrews` can hold. */
export const tripRoom = (key: string) => ROOMS.get(key) ?? 26;

/** The most food carried at once. */
export function tripFood(fights: readonly FightEstimate[]): number {
  return Math.ceil(Math.max(0, ...foodBags(fights).values()));
}

/**
 * Prayer potions a bag needs for the protection prayers of its fights: 1 point every 3 seconds past the player's own points
 * (OSRS Wiki Prayer), and a dose restores 7 + a quarter of the level (OSRS Wiki Prayer potion). A step that lists them brings its own.
 */
export function prayerPotions(step: Pick<Step, 'itemsRequired'>, fights: readonly FightEstimate[], level = 1): (key: string) => number {
  if (step.itemsRequired?.some((i) => i.nameEn === PRAYER_POTION)) return () => 0;
  const points = foodBags(fights, (f) => (f.protect ? f.seconds.high / 3 : 0), 0);
  return (key) => Math.ceil(Math.max(0, (points.get(key) ?? 0) - level) / (7 + Math.floor(level / 4)) / 4);
}

export const BREW = 'Saradomin brew(4)', RESTORE = 'Super restore(4)';
export const brewDose = (hitpoints: number): number => Math.floor(hitpoints * 15 / 100) + 2;
/**
 * The same bags healed with Saradomin brews instead of food `heals` a piece: a dose heals ⌊Hitpoints × 15/100⌋ + 2, four a potion, and a super
 * restore dose undoes the drain of three brew doses, from level 90 of two (OSRS Wiki Saradomin brew). The restores also keep the protection prayer on (`prayers`). Per bag: [brews, restores].
 */
export function tripBrews(fights: readonly FightEstimate[], heals: number, levels: Readonly<Record<string, number>>, prayers: (key: string) => number): Map<string, [number, number]> {
  const dose = brewDose(levels.hitpoints!), perRestore = ['attack', 'strength', 'ranged', 'magic'].some((skill) => levels[skill]! >= 90) ? 2 : 3;
  const need = foodBags(fights, (f) => f.food.high * heals * USABLE[0], heals * USABLE[0]);
  return new Map([...need].map(([key, hp]) => {
    const doses = Math.ceil(hp / dose);
    return [key, [Math.ceil(doses / 4), Math.max(prayers(key), Math.ceil(doses / (FIGHT_MECHANICS[key]?.brewsPerRestore ?? perRestore) / 4))]];
  }));
}

/** A brew dose drains Attack, Strength, Ranged and Magic by ⌊level × 10/100⌋ + 2; with a restore every three doses the fight averages one dose's drain. */
export function brewedStats<T extends Partial<Record<string, number>>>(stats: T): T {
  const drained = ['attack', 'strength', 'ranged', 'magic'].flatMap(k => stats[k] === undefined ? [] : [[k, Math.max(1, stats[k]! - Math.floor(stats[k]! * 10 / 100) - 2)]]);
  return { ...stats, ...Object.fromEntries(drained) };
}

/** The estimate for each quest fight of the step with the player's worn gear and levels; empty when the game has not given them. */
export function estimateStepFights(
  step: Pick<Step, 'foes' | 'threats' | 'pacing' | 'itemsRequired' | 'itemsRecommended' | 'membersOnly'>, stats: Partial<Record<string, number>> | null, gear: GearState | null,
  food?: { name: string; heals: number }, quests?: ReadonlySet<string>, brewed = false,
): FightEstimate[] {
  const foes = stepFightFoes(step);
  if (!foes.length || !stats || !gear?.equipment) return [];
  const need = (k: string) => (typeof stats[k] === 'number' && (stats[k] as number) >= 1 ? (stats[k] as number) : null);
  const lv = { attack: need('attack'), strength: need('strength'), defence: need('defence'), hitpoints: need('hitpoints') };
  if (Object.values(lv).some((v) => v === null)) return [];
  const eq = equippedBySlot(gear, gearData);
  const ranged = need('ranged'), ammo = gear.equipment.find((p) => p.slot === 'ammo')?.name;
  // An unknown weapon has no estimate (unless every fight is bare-handed, where it is banked); a bow shoots with the worn arrows at the Ranged level, both read from the game.
  const allBare = foes.every((f) => FIGHT_MECHANICS[f.name]?.bare);
  if (!allBare && eq.weapon && (!eq.weapon.piece || (shootsOnly(eq.weapon.piece) && (ranged === null || !ammo)))) return [];
  const armour = ARMOUR_SLOTS.map((s) => eq[s]?.piece).filter((p): p is GearPiece => Boolean(p));
  const unknownPieces = SLOTS.filter((s) => s !== 'weapon' && !EXTRA_SLOTS.includes(s) && eq[s] && !eq[s]!.piece).length;
  const stepFood = foodOfStep(step);
  const f = food ?? (stepFood ? { name: stepFood.nameEn, heals: stepFood.heals! } : { name: 'Trout', heals: 7 });
  const magic = need('magic'), prayer = need('prayer');
  // The step's own kit is what the fight is done with: an item it requires is carried there, whatever the bag holds now.
  const carried = (step.itemsRequired ?? []).flatMap((item) => [item.nameEn, ...(item.anyOf ?? [])])
    .concat(Object.keys(POTIONS).filter((name) => gear.inventory?.some((i) => i.name === name)));
  const worn = gear.equipment.map((piece) => piece.name);
  const spares = carried.map((n) => gearPieceByName(n)).filter((p): p is GearPiece => p?.slot === 'weapon' && !shootsOnly(p) && p.id !== eq.weapon?.piece?.id && !(p.twoHanded && eq.shield));
  // A safespot spell's casts: the fewest its runes pay for, a rune the staff gives counted as endless (worn, or in the step's
  // kit: it is wielded to cast, and nothing reaches the player on the spot).
  const castsOf = (foe: string) => {
    const paid = Object.entries(castRunes(foe)).filter(([element]) => !(STAFFS[element] && (held(worn, STAFFS[element].name) || held(carried, STAFFS[element].name))))
      .map(([element, qty]) => Math.floor((step.itemsRequired ?? []).filter((item) => nameKey(item.nameEn) === nameKey(`${element} rune`))
        .reduce((n, item) => n + (typeof item.amount === 'number' ? item.amount : 0), 0) / qty));
    return paid.length ? Math.min(...paid) : undefined;
  };
  const levels: FightInput['levels'] = { ...(lv as FightInput['levels']), ...(magic !== null ? { magic } : {}), ...(ranged !== null ? { ranged } : {}), ...(prayer !== null ? { prayer } : {}) };
  const state = JSON.stringify([idOf(levels), brewed, idOf(carried), idOf(worn), idOf(armour, () => armour.map(pieceKey).join()), pieceKey(eq.weapon?.piece ?? null), pieceKey(eq.neck?.piece ?? null),
    unknownPieces, f, ammo ?? null, step.membersOnly ?? false, idOf(quests, () => [...quests!].join())]);
  return foes.flatMap((foe) => {
    const casts = FIGHT_MECHANICS[foe.name]?.safespot || FIGHT_MECHANICS[foe.name]?.spell ? { casts: castsOf(foe.name) } : {};
    const key = `${state} ${idOf(foe)} ${idOf(FIGHT_MECHANICS[foe.name])} ${casts.casts}`, known = chosen.get(key);
    if (known) return known;
    const listed = FIGHT_MECHANICS[foe.name]?.company ?? [];
    const company = listed.flatMap((c) => COMBAT_FOES.filter((x) => x.name === c.foe && (!c.version || x.version === c.version)).slice(0, 1).map((x) => prayedFoe(x, c.prayed ?? null)));
    if (company.length !== listed.length) return []; // No numbers for one that comes first: no estimate, never a smaller fight.
    // A melee weapon the step carries is swapped in when it beats this foe faster (each Moon is weak to another hit type).
    const kits: Pick<FightInput, 'weapon' | 'spare'>[] = [...[eq.weapon?.piece ?? null, ...spares].map((weapon) => ({ weapon })), ...sparesFor(foe, levels, (name) => held(carried, name))];
    const best = (pray?: FightInput['pray'], hide?: readonly string[]) => kits.map((kit) => estimateFight({
      foe, levels: brewed && !FIGHT_MECHANICS[foe.name]?.brewsPerRestore ? brewedStats(levels) : levels,
      ...kit, ...(hide ? { spare: { ...kit.spare, armour: hide } } : {}), ...(pray ? { pray } : {}), quests, neck: eq.neck?.piece ?? null, ...(ammo ? { ammo } : {}),
      armour, unknownPieces, food: f, carried, worn, company,
      ...casts,
    })).filter((x): x is FightEstimate => x !== null).sort((a, b) => fightWork(a) - fightWork(b))[0];
    // A prayer is worth it from 3 pieces of food on; a free quest has only the player's own points, no prayer potions.
    const plain = best(), pray = plain?.food.high >= 3 ? PRAYED.get(foe.name) : undefined;
    const prayed = pray && (prayer ?? 1) >= pray.level ? best(pray) : undefined;
    const e = prayed && (step.membersOnly || prayed.seconds.high / 3 <= prayer!) ? prayed : plain;
    // Dragonhide in the bag is worth the change from 3 pieces of food or a minute; most of its use is that the food fits the bag.
    const own = FIGHT_MECHANICS[foe.name], hide = own?.armour || own?.bare || own?.levelCap || own?.safespot ? undefined : hideFor(levels, quests, (name) => held(carried, name));
    const hidden = e && hide && best(e === prayed ? pray : undefined, hide);
    const change = hidden && !hidden.cannot && (e.food.high - hidden.food.high >= 3 || fightWork(e) - fightWork(hidden) >= 60);
    const result = e ? [change ? hidden : e] : [];
    if (chosen.size > 20_000) chosen.clear();
    chosen.set(key, result);
    return result;
  });
}

/** The runes of one cast in this foe's spell fight. */
function castRunes(foe: string): Record<string, number> {
  const mech = FIGHT_MECHANICS[foe];
  return mech.turns?.runes ?? ALL_SPELLS.find((s) => s.name === (mech.safespot?.spell ?? mech.spell))?.runes ?? {};
}

/**
 * The step with the runes its spells and the bow and arrows its shots need at these levels: they are bought, not trained for.
 * Below Magic 9 the 50 runes of Melzar's Maze fell short of 56 casts, and an account with only that quest left had no plan.
 */
export function withAmmunition(step: Step, stats: Parameters<typeof estimateStepFights>[1]): Step {
  if (!stepFightFoes(step).some(({ name }) => FIGHT_MECHANICS[name]?.safespot || FIGHT_MECHANICS[name]?.spell || FIGHT_MECHANICS[name]?.bows)) return step;
  const need = new Map<string, number>(), instead = new Map<string, string>();
  // Without gear, so that any kit of the search has enough.
  for (const { foe, casts, shots, spare } of estimateStepFights(step, stats, { equipment: [], inventory: [], coins: null, bankCoins: null })) {
    if (spare?.ammo || spare?.spell) continue; // spares.ts counts those with the kit in hand
    for (const [element, qty] of Object.entries(casts ? castRunes(foe.name) : {})) {
      if (step.itemsRequired?.some((item) => item.nameEn === STAFFS[element]?.name)) continue;
      const key = nameKey(`${element} rune`);
      need.set(key, (need.get(key) ?? 0) + Math.ceil(Math.ceil(casts!.high) * qty));
    }
    const pick = bowFor(foe.name, stats ?? {});
    for (const { bow, item } of (pick && FIGHT_MECHANICS[foe.name].bows) ?? []) instead.set(bow, pick!.bow).set(item, pick!.item);
    if (pick) need.set(nameKey(pick.item), Math.ceil(shots?.high ?? 0));
  }
  return { ...step, itemsRequired: step.itemsRequired?.map((item) => {
    const nameEn = instead.get(item.nameEn) ?? item.nameEn, least = need.get(nameKey(nameEn)) ?? 0;
    const amount = typeof item.amount === 'number' && item.amount < least ? least : item.amount;
    // Taken out for the shot: worn, the kit's own weapon and the bow replaced each other for good (Monkey Madness I).
    const { equip, ...carried } = item;
    return !instead.has(item.nameEn) ? { ...item, amount } : nameEn === item.nameEn ? { ...carried, amount } : { nameEn, amount, howToGet: item.howToGet };
  }) };
}

const sec = (s: number) => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);

/** "Count Draynor: about 40 s on Aggressive; you take about 5 damage (up to 12); bring 2 Trout or more." */
export function fightLine(e: FightEstimate): string {
  if (e.cannot) return `${foeLabel(e.foe)}: ${e.cannot}.`;
  const mech = FIGHT_MECHANICS[e.foe.name];
  const how = e.casts ? `${Math.round(e.casts.mid)} casts of ${mech?.turns?.label ?? e.spell} (up to ${Math.ceil(e.casts.high)}), about ${sec(e.seconds.mid)}` : `${sec(e.seconds.mid)} on ${STYLE_WORD[e.style]}${e.ammo ? ` with the ${e.ammo.bow}` : ''}${e.spare?.armour ? ` in ${e.spare.armour[0]!.replace(' body', '')}` : ''}`;
  if (mech?.safespot) return `${foeLabel(e.foe)}: about ${how} ${e.prayer ? `behind ${e.prayer}; it cannot hurt you through it` : 'from the safespot; it cannot reach you there'}.`;
  const dmg = `${e.protect ? `with ${e.protect} on ` : ''}you take ${e.damage.high ? `about ${Math.round(e.damage.mid)} damage (up to ${Math.ceil(e.damage.high)})` : 'no damage'}`;
  const [trip] = foodBags([e]).keys();
  const food = !e.damage.high ? 'carry a few pieces of food anyway' : e.food.high <= 0 ? 'your health covers it; carry a few pieces anyway'
    : e.food.high > tripRoom(trip!) ? `that is ${e.food.high} ${e.foodName}, more than a bag holds, so better levels or gear come first`
    : `bring ${e.food.high} ${e.foodName} or more`;
  const arrows = e.shots ? `; up to ${Math.ceil(e.shots.high)} arrows` : '';
  return `${foeLabel(e.foe)}: about ${how}; ${dmg}; ${food}${arrows}.${e.unmodelled.length ? ' Partial estimate: some combat facts or mechanics are not included.' : ''}`;
}
