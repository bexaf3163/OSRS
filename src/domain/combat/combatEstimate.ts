// How long a combat training step takes and how much food it eats — for this player, against this exact opponent.
//
// The player's hit is gearAdvisor's (OSRS Wiki "Damage per second/Melee": max hit, accuracy, a successful 0 counted as 1) in the
// style the step asks for; the opponent's numbers are its own version's infobox (combatFoes.json: the level 12 and the level 27
// Minotaur are separate). From those:
//   - kills: 4 XP per point of damage (with the opponent's own bonus: Brutus doubles it), so a kill gives 4 x its hit points in the trained skill — exact, whatever the hit;
//   - attacks per kill: mean and spread over the hit distribution, by recursion over the hit points left;
//   - damage taken: the opponent swings every speedTicks while the fight lasts; its accuracy against the worn armour's
//     defence bonus, a hit rolls 0..max;
//   - level gains between, a Strength potion while its doses last, eating (3 ticks of attack delay), regeneration (1 hit point a
//     minute), finding the next target, walking to the bank between trips.
// Results are ranges: the luck of the rolls (about 90% of outcomes) plus a margin for what the model cannot see (who swings first,
// misclicks, a second aggressive giant). Measurements from the game, when there are enough, pull the estimate towards them.
// Food is counted by the healing it gives, so Lobsters at hand count as more Salmon. It never guesses missing data: no weapon
// data, no levels — no estimate.

import { combatFoesJson } from '../../data';
import { ARMOUR_SLOTS, equippedBySlot, EXTRA_SLOTS, gearData, meleeAs, relevantDefence, shootsOnly, SLOTS, trainsWith, wornBonus, type TrainStyle } from './gearAdvisor';
import type { GearState } from '../../services/runeliteBridge';
import type { GearData, GearPiece, PacingSkill, Step } from '../../types';
import { effectiveHeal, stepFood } from '../player/foodStock';
import { FOODS } from '../../data/threats';
import { levelForXp, xpForLevel } from '../player/xp';

/** Shared ranged defaults and damage math (OSRS Wiki DPS/Ranged and Arrows). */
export const ARROW_BREAK_RATE = 0.2;
export const trainingRangedStyleBonus = (level: number): number => level < 5 ? 3 : 0;
export const rangedMaximumHit = (level: number, strength: number, styleBonus = 0): number =>
  Math.floor(0.5 + ((level + styleBonus + 8) * (strength + 64)) / 640);

export interface CombatFoe {
  name: string;
  version?: string;
  combat: number;
  members: boolean;
  hitpoints: number;
  attackLevel: number;
  strengthLevel: number;
  defenceLevel: number;
  magicLevel: number;
  attackBonus: number;
  /** ranged: the standard ranged defence (arrows); absent when the infobox has none. heavy: against bolts, where it differs. */
  defence: { stab: number; slash: number; crush: number; magic: number; ranged?: number; heavy?: number };
  attackStyle: string;
  maxHit: number;
  speedTicks: number;
  aggressive: boolean;
  /** The wiki's experience bonus in percent: Brutus +100 (twice the XP for each point of damage). */
  xpBonus?: number;
  weakness?: { element: string; percent: number }; // OSRS Wiki elemental weakness: that % more accuracy and base max hit for its element's spells
  /** The infobox's magic attack bonus, for a foe that attacks with magic; absent when the infobox has none. */
  magicBonus?: number;
  /** Never dies ("∞" hitpoints, the Gemstone Crab): its fights are rated by damage dealt, not kills (combatRates endlessRate). */
  endless?: true;
  /** The Hitpoints of its later forms (fightMechanics.json phases): an enchanted bolt takes a share of all that is left. */
  beyond?: number;
}

/** Combat XP of one kill in the trained skill: 4 per point of damage, with the opponent's own bonus. */
export const xpPerKill = (f: Pick<CombatFoe, 'hitpoints' | 'xpBonus'>): number => 4 * f.hitpoints * (1 + (f.xpBonus ?? 0) / 100);

/**
 * What a fighting spot changes in the estimate (lib/combatRoute/spots.ts): the walk to its bank and back, the wait for a lone boss's respawn, healing
 * that replaces food, a special attack that is eaten for. Absent - the defaults: a 3 to 6 minute bank trip, 2 to 6 seconds to the next target.
 */
export interface SpotTerms {
  /** Minutes to the bank and back, banking included. */
  tripMinutes?: [number, number];
  /** Seconds from a kill to the next fight. */
  betweenKills?: [number, number];
  /** Healing for the asking (a monk): no food; each heal gives 2 + 20% of the Hitpoints level and takes the talk's seconds. */
  freeHeal?: boolean;
  /** A special attack's max hit: health is kept above it. */
  specialMaxHit?: number;
  /** Others of the group join when one is attacked: the estimate is less sure, as with an aggressive opponent. */
  groupAggro?: boolean;
  /** A protection prayer against the opponent's main style. */
  prayer?: Protection;
}

/** A protection prayer the player can pray at a spot: the style it leaves and that style's max hit (none: it blocks every hit). */
export interface Protection { name: string; level: number; leaves?: string; leftMax?: number; /** The share of the attacks in the style left (absent: all). */ leftShare?: number }

export const COMBAT_FOES = (combatFoesJson as { foes: CombatFoe[] }).foes;
/** Every version of a foe. A plan asks thousands of times, so the list is not walked for it. */
const byName = new Map<string, CombatFoe[]>();
for (const foe of COMBAT_FOES) byName.set(foe.name, [...(byName.get(foe.name) ?? []), foe]);
export const foesNamed = (name: string): readonly CombatFoe[] => byName.get(name) ?? [];
/** Two inventory cells kept for potions/other supplies in the default training estimate. */
export const DEFAULT_FOOD_SLOTS = 26;

/** The versions of an opponent the training can be done on, members-only ones left out (the route is free to play). */
/** A foe that never dies (the Gemstone Crab): no kills, food or bank trips to model, so its fights need no combat preparation check. */
const ENDLESS = new Map(COMBAT_FOES.filter((f) => f.endless).map((f) => [f.name, f]));
export const endlessFoe = (name: string): CombatFoe | undefined => ENDLESS.get(name);

/** The opponent behind a protection prayer the player can pray: the style it leaves (none: no hits), at that style's max hit and share. */
// shortcut: a ranged style that is left keeps the melee attack roll, the infobox data has no ranged attack level.
export const prayedFoe = (f: CombatFoe, pray: Pick<Protection, 'leaves' | 'leftMax' | 'leftShare'> | null): CombatFoe => (pray ? {
  ...f, attackStyle: pray.leaves ?? f.attackStyle, maxHit: pray.leftMax ?? 0,
  ...(pray.leaves === 'magic' ? { attackLevel: f.magicLevel, attackBonus: f.magicBonus ?? f.attackBonus } : {}),
  speedTicks: f.speedTicks / (pray.leftShare ?? 1),
} : f);

export function foeVariants(name: string, members = false): CombatFoe[] {
  return foesNamed(name).filter((f) => members || !f.members);
}

/** Why an opponent is not safe for this much health: a hit of more than half of it, or a special attack and a hit together. Null - safe. */
export function unsafe(foe: CombatFoe, spot: { specialMaxHit?: number } | undefined, hp: number): string | null {
  const name = foeLabel(foe);
  if (foe.maxHit * 2 >= hp) return `${name} can hit for ${foe.maxHit}, more than half of your ${hp} health`;
  const special = spot?.specialMaxHit;
  if (special && special + foe.maxHit >= hp) return `${name}'s special attack hits up to ${special}: with ${hp} health one you do not dodge can kill`;
  return null;
}

/** "Minotaur (level 12)"; one version — the name alone. */
export function foeLabel(f: CombatFoe): string {
  // Every version counts, members ones too: a Members foe with two levels still names its level.
  return foesNamed(f.name).length > 1 ? `${f.name} (level ${f.combat})` : f.name;
}

const TICK = 0.6;
type MeleeSkill = 'attack' | 'strength' | 'defence';
export const TRAIN_STYLE: Record<MeleeSkill, TrainStyle> = { attack: 'accurate', strength: 'aggressive', defence: 'defensive' };
const MELEE = new Set<PacingSkill>(['attack', 'strength', 'defence']);

// ---------------------------------------------------------------------------
// The rolls

/** OSRS accuracy: attack roll against defence roll (the same formula both ways). */
export function hitChance(attRoll: number, defRoll: number): number {
  return attRoll > defRoll ? 1 - (defRoll + 2) / (2 * (attRoll + 1)) : attRoll / (2 * (defRoll + 1));
}

/**
 * The player's damage on a successful hit: 0..max with equal chance, a 0 counted as 1 (as gearAdvisor's average assumes). A spell that lands can deal 0:
 * for it (`zeroIsOne` false) the chance is that of landing a hit above 0, and such a hit is 1..max with equal chance.
 */
function playerHitDistribution(maxHit: number, zeroIsOne = true): number[] {
  if (maxHit <= 0) return [0, 1];
  if (!zeroIsOne) return [0, ...new Array<number>(maxHit).fill(1 / maxHit)];
  const q = new Array<number>(maxHit + 1).fill(1 / (maxHit + 1));
  q[0] = 0;
  q[1] = 2 / (maxHit + 1);
  return q;
}

/** The chance an attack moves the fight on: a spell's landed 0 does not (see playerHitDistribution). */
const progressChance = (chance: number, maxHit: number, zeroIsOne: boolean) => (zeroIsOne || maxHit <= 0 ? chance : chance * (maxHit / (maxHit + 1)));

/** Attacks to kill an opponent with `hp` hit points: mean and variance. Infinity when nothing can hit. */
function attacksToKillFresh(hp: number, maxHit: number, landChance: number, zeroIsOne: boolean): { mean: number; variance: number } {
  const chance = progressChance(landChance, maxHit, zeroIsOne);
  if (!(chance > 0) || (!zeroIsOne && maxHit <= 0)) return { mean: Infinity, variance: Infinity };
  const q = playerHitDistribution(maxHit, zeroIsOne);
  const mean = [0];
  const square = [0];
  for (let r = 1; r <= hp; r++) {
    // N_r = 1 + (a miss: N_r again | a hit for d: N_(r-d)); solved for N_r.
    let e = 0;
    let s = 0;
    for (let d = 1; d < q.length; d++) {
      const left = Math.max(0, r - d);
      e += q[d] * mean[left];
      s += q[d] * square[left];
    }
    const m = (1 + chance * e) / chance;
    const next = (1 - chance) * m + chance * e; // E[N'] where N_r = 1 + N'
    square[r] = (1 + 2 * next + chance * s) / chance;
    mean[r] = m;
  }
  return { mean: mean[hp], variance: Math.max(0, square[hp] - mean[hp] ** 2) };
}

/**
 * The chance that a kill takes exactly n attacks, n = 0, 1, 2… (cut where less than 1 in 100 000 is left). The same recursion as
 * attacksToKill, kept whole: the opponent's swings depend on the fight's length in a way the mean alone does not give.
 */
function attackCountsFresh(hp: number, maxHit: number, landChance: number, zeroIsOne: boolean): number[] {
  const chance = progressChance(landChance, maxHit, zeroIsOne);
  if (!(chance > 0)) return [];
  // Every hit from 1 up is as likely as the next, so their sum slides along the hit points.
  const top = Math.max(1, maxHit), each = 1 / (zeroIsOne ? top + 1 : top);
  // left[r] — the chance the opponent has r hit points after the attacks so far.
  let left = new Float64Array(hp + top + 2), next = new Float64Array(hp + top + 2);
  left[hp] = 1;
  const out = [0];
  for (let n = 1, alive = 1; alive > 1e-5 && n < 5000; n++) {
    let hits = 0, still = 0;
    for (let r = hp; r >= 1; r--) {
      hits += left[r + 1] - left[r + 1 + top];
      next[r] = left[r] * (1 - chance) + chance * each * (hits + (zeroIsOne ? left[r + 1] : 0));
      still += next[r];
    }
    out.push(alive - still);
    alive = still;
    [left, next] = [next, left];
  }
  return out;
}

/** An enchanted bolt's effect: on this share of shots, hit or miss, it takes a share of the Hitpoints left, up to a cap. */
export interface BoltEffect { chance: number; share: number; cap: number; ownShare: number }
/** attackCounts for shots with such a bolt; `beyond` is the Hitpoints of the foe's later forms, which the share counts too. */
export function boltCounts(hp: number, maxHit: number, landChance: number, bolt: BoltEffect, beyond = 0): BoltFight {
  const key = [hp, maxHit, landChance, bolt.chance, bolt.share, bolt.cap, beyond].join('|');
  let out = boltMemo.get(key);
  if (!out) {
    if (boltMemo.size > 2_000) boltMemo.clear();
    boltMemo.set(key, out = boltCountsFresh(hp, maxHit, landChance, bolt, beyond));
  }
  return out;
}
interface BoltFight { counts: number[]; mean: number; variance: number }
const boltMemo = new Map<string, BoltFight>();
function boltCountsFresh(hp: number, maxHit: number, landChance: number, bolt: BoltEffect, beyond: number): BoltFight {
  // The ordinary hits slide along the hit points as in attackCountsFresh.
  const land = landChance * (1 - bolt.chance), top = Math.max(1, maxHit), each = 1 / (top + 1);
  let left = new Float64Array(hp + top + 2), next = new Float64Array(hp + top + 2);
  left[hp] = 1;
  const counts = [0];
  let mean = 0, square = 0;
  for (let n = 1, alive = 1; alive > 1e-5 && n < 5000; n++) {
    next.fill(0);
    let hits = 0, still = 0;
    for (let r = hp; r >= 1; r--) {
      hits += left[r + 1] - left[r + 1 + top];
      // The effect moves its share of shots down the hit points; next[r] already has what came from above.
      const to = r - Math.min(bolt.cap, Math.floor((r + beyond) * bolt.share));
      if (to > 0) next[to] += left[r] * bolt.chance;
      next[r] += left[r] * (1 - bolt.chance - land) + land * each * (hits + left[r + 1]);
      still += next[r];
    }
    counts.push(alive - still);
    mean += n * (alive - still); square += n * n * (alive - still);
    alive = still;
    [left, next] = [next, left];
  }
  return { counts, mean, variance: Math.max(0, square - mean ** 2) };
}

// The same kill lengths are asked again for every kit that hits alike.
const swingMemo = new WeakMap<number[], Map<number, { mean: number; variance: number }>>();
/**
 * The opponent's swings in one fight: it answers a tick after the first attack and then every speedTicks while it lives; the kill lands
 * (n - 1) weapon intervals after the first attack, and a swing due on that tick does not come.
 */
function swingsPerFight(counts: number[], weaponTicks: number, foeTicks: number): { mean: number; variance: number } {
  let byTicks = swingMemo.get(counts);
  if (!byTicks) swingMemo.set(counts, byTicks = new Map());
  const key = weaponTicks * 1000 + foeTicks;
  let out = byTicks.get(key);
  if (!out) byTicks.set(key, out = swingsPerFightFresh(counts, weaponTicks, foeTicks));
  return out;
}
function swingsPerFightFresh(counts: number[], weaponTicks: number, foeTicks: number): { mean: number; variance: number } {
  let m = 0;
  let s = 0;
  let total = 0;
  counts.forEach((pr, n) => {
    if (!pr) return;
    const k = (n - 1) * weaponTicks;
    const swings = k >= 2 ? Math.floor((k - 2) / foeTicks) + 1 : 0;
    m += pr * swings;
    s += pr * swings * swings;
    total += pr;
  });
  return { mean: m / total, variance: Math.max(0, s / total - (m / total) ** 2) };
}

const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
/**
 * swingsPerFight from the kill length's mean and variance alone. Over a long fight every point of the opponent's
 * swing cycle is as likely as the next, so the rounding averages out: within 0.05% of the full count, for 2% of its work.
 * Short fights (under 6 hits, or a spread inside one cycle) still count every length.
 */
export function swingsOfFight(kill: { mean: number; variance: number; counts?: number[] }, hp: number, maxHit: number, chance: number, zeroIsOne: boolean, weaponTicks: number, foeTicks: number): { mean: number; variance: number } {
  const cycle = foeTicks / gcd(weaponTicks, foeTicks);
  if (kill.counts || !Number.isInteger(cycle) || kill.mean * chance < 6 || kill.variance < cycle ** 2) return swingsPerFight(kill.counts ?? attackCounts(hp, maxHit, chance, zeroIsOne), weaponTicks, foeTicks);
  let part = 0, square = 0;
  for (let i = 0; i < cycle; i++) {
    const lost = ((i * weaponTicks - 2) % foeTicks + foeTicks) % foeTicks / foeTicks;
    part += lost / cycle;
    square += lost ** 2 / cycle;
  }
  return { mean: (weaponTicks * (kill.mean - 1) - 2) / foeTicks + 1 - part, variance: (weaponTicks / foeTicks) ** 2 * kill.variance + square - part ** 2 };
}

/** One swing of the opponent: mean and second moment of its damage. Its hit rolls 0..max. */
export function swingDamage(chance: number, maxHit: number): { mean: number; square: number } {
  return { mean: (chance * maxHit) / 2, square: (chance * maxHit * (2 * maxHit + 1)) / 6 };
}

/** A series of hits that ends at the first miss: hit k lands only when all before it did, so with chance^k. */
export function chainDamage(chance: number, maxHits: readonly number[]): { mean: number; square: number } {
  let reach = 1, half = 0, mean = 0, square = 0;
  for (const m of maxHits) {
    reach *= chance;
    mean += (reach * m) / 2;
    // Its own second moment plus twice its product with each earlier hit, which always landed with it.
    square += reach * ((m * (2 * m + 1)) / 6 + m * half);
    half += m / 2;
  }
  return { mean, square };
}

/** Incoming damage over the same attack-count distribution used to time the fight. */
export function counterDamage(foe: CombatFoe, maxHit: number, chance: number, attackTicks: number, defenceLevel: number, defenceBonus: number, zeroIsOne = true): { mean: number; variance: number } {
  if (foe.maxHit === 0) return { mean: 0, variance: 0 };
  const swing = swingDamage(hitChance((foe.attackLevel + 9) * (foe.attackBonus + 64), (defenceLevel + 8) * (defenceBonus + 64)), foe.maxHit);
  const sw = swingsOfFight(attacksToKill(foe.hitpoints, maxHit, chance, zeroIsOne), foe.hitpoints, maxHit, chance, zeroIsOne, attackTicks, foe.speedTicks);
  return { mean: sw.mean * swing.mean, variance: sw.mean * (swing.square - swing.mean ** 2) + sw.variance * swing.mean ** 2 };
}

// ---------------------------------------------------------------------------
// The estimate

export type Basis = 'formula' | 'calibrated' | 'basic';
export interface Range { low: number; mid: number; high: number }

/** What the game measured on this opponent version: clean kills, the seconds between them, the damage taken (the plugin's CombatLog). */
export interface Observed { kills: number; seconds: number; damage?: number }

/** One opponent version's fights as the plugin reports them. */
export interface Fights { name: string; combat: number; kills: number; seconds: number; damage: number }

/** Measured kills that make an estimate "calibrated". */
export const CALIBRATED_KILLS = 10;

export interface EstimateInput {
  foe: CombatFoe;
  /** Real levels (not boosted); hitpoints is the level, the maximum health. */
  levels: { attack: number; strength: number; defence: number; hitpoints: number };
  /** XP now; absent — the start of the current level (the estimate is then a little long). */
  xp?: Partial<Record<MeleeSkill, number>>;
  /** The goals in the order they are trained: the step's pacing skill, then its `also` skills. */
  goals: { skill: MeleeSkill; exp: number }[];
  weapon: GearPiece | null;
  neck: GearPiece | null;
  /** Worn armour the gear data knows (helm, body, legs, shield). */
  armour: GearPiece[];
  /** Worn items the gear data does not know: their bonuses are counted as 0 and the estimate is "basic". */
  unknownPieces?: number;
  food: { name: string; heals: number };
  strengthDoses?: number;
  /** Health now; absent — full (the bridge does not send it). */
  currentHp?: number | null;
  /** Bag cells for food. Default 26: the weapon is worn, two for potions or loot. */
  foodSlots?: number;
  /** Minutes to the bank and back between trips. */
  tripMinutes?: [number, number];
  observed?: Observed | null;
  /** Seconds from a kill to the next fight; default BETWEEN_KILLS. */
  betweenKills?: [number, number];
  /** Healing for the asking instead of food (SpotTerms.freeHeal). */
  freeHeal?: boolean;
  /** A special attack's max hit the player eats for (SpotTerms.specialMaxHit). */
  specialMaxHit?: number;
  /** Others join a fight (SpotTerms.groupAggro). */
  groupAggro?: boolean;
}

export interface Phase {
  skill: MeleeSkill;
  style: TrainStyle;
  fromLevel: number;
  toLevel: number;
  kills: number;
  /** Seconds of fighting, mean. */
  seconds: number;
  /** Damage taken, mean. */
  damage: number;
}

export interface CombatEstimate {
  basis: Basis;
  foe: CombatFoe;
  phases: Phase[];
  kills: number;
  /** Fighting only, minutes. */
  combatMinutes: Range;
  /** With finding targets, eating and banking, minutes. */
  totalMinutes: Range;
  /** Damage taken over the whole remaining goal, net of regeneration. */
  damage: Range;
  /** Pieces of food over the remaining goal. */
  food: Range;
  /** No fight can take full health to the eating point and you may rest between fights: food only saves time. */
  foodOptional: boolean;
  foodSlots: number;
  /** Kills one bag of food lasts; Infinity — regeneration keeps up, no food needed. */
  killsPerTrip: number;
  /** Health a kill costs, net of the regeneration while it lasts (mean, never below 0): the game turns the bag's food into kills with it. */
  hpPerKill: number;
  /** Seconds a kill with finding the next target, mean. */
  secondsPerKill: number;
  trips: Range;
  /** Pieces to take on the next trip. */
  nextTrip: number;
  /** Pieces kept beyond the expected for bad luck: the plan is mid + reserve = high. */
  reserve: number;
  /** Assumptions made where data was missing, in words. */
  assumed: string[];
  /** Whole unused Strength doses after this estimate; a partly elapsed dose is conservatively not carried into a later bank visit. */
  strengthDosesLeft?: number;
  /** Opened doses used by this estimate; a partially elapsed dose is consumed, not an intact spare. */
  strengthDosesUsed?: number;
  /** The bank-trip assumptions used in totalMinutes, for a planner that adds required loot trips. */
  bankTripMinutes?: Range;
  /** Heals asked for instead of food (a monk), mean; absent when food is eaten. */
  heals?: number;
}

/** Model margin on top of the luck of the rolls, by how much is known. */
const MARGIN: Record<Basis, number> = { formula: 0.15, calibrated: 0.08, basic: 0.35 };
export const combatMargin = (basis: Basis, aggressive: boolean) => MARGIN[basis] + (aggressive ? 0.1 : 0);
/** About 90% of outcomes lie within this many standard deviations. */
const Z = 1.65;
/** Finding and reaching the next target, seconds a kill. */
const BETWEEN_KILLS: [number, number] = [2, 6];
export const EAT_SECONDS = 3 * TICK;
/** Asking a monk for healing: walk to one, the talk and its options, seconds. */
const HEAL_SECONDS: [number, number] = [8, 15];
/** Natural regeneration: 1 hit point a minute. */
const REGEN_PER_SECOND = 1 / 60;
/** Overheal and eating early waste part of each piece. */
const USABLE: [number, number] = [0.85, 1];
/** How fast the game measurements take over: at this many kills they weigh as much as the formulas. */
const CALIBRATION_KILLS = 30;
const strengthBoost = (level: number) => Math.floor(level / 10) + 3;

export function estimateCombat(inp: EstimateInput): CombatEstimate | null {
  const { foe } = inp;
  if (!inp.goals.length || foe.hitpoints <= 0) return null;
  const assumed: string[] = [];
  const lv = { ...inp.levels };
  const xp: Record<MeleeSkill, number> = {
    attack: inp.xp?.attack ?? xpForLevel(lv.attack),
    strength: inp.xp?.strength ?? xpForLevel(lv.strength),
    defence: inp.xp?.defence ?? xpForLevel(lv.defence),
  };
  if (!inp.xp) assumed.push('XP counted from the start of your current levels');

  // The opponent against the worn armour: its attack type is the defence bonus that counts.
  // The Wiki's plain "Melee" names no style, so the weakest melee defence counts.
  const type = (['stab', 'slash', 'crush', 'magic', 'ranged'] as const).find((t) => t === foe.attackStyle) ?? (foe.attackStyle === 'melee' ? null : 'crush');
  const bonus = wornBonus([inp.neck, ...inp.armour]);
  const defenceBonus = [inp.weapon, inp.neck, ...inp.armour].reduce((sum, p) => sum + relevantDefence(p ?? null, type), 0);
  if (inp.unknownPieces) assumed.push(`${inp.unknownPieces} worn item${inp.unknownPieces > 1 ? 's' : ''} without data counted as no armour`);

  const perKill = xpPerKill(foe);
  const between = inp.betweenKills ?? BETWEEN_KILLS;
  // A Strength potion dose lasts `boost` minutes: it wears off a level a minute, so each boost from the full one down to +1 holds
  // for a minute (the max hit grows in steps, an average boost would hide them).
  const boost = strengthBoost(lv.strength);
  const startingDoses = Number.isFinite(inp.strengthDoses) ? Math.max(0, Math.floor(inp.strengthDoses!)) : 0;
  let potionSeconds = startingDoses * boost * 60;
  const phases: Phase[] = [];
  let kills = 0;
  let fightMean = 0;
  let fightVar = 0;
  let damageMean = 0;
  let damageVar = 0;

  for (const goal of inp.goals) {
    if (!trainsWith(inp.weapon, goal.skill)) return null;
    const style = TRAIN_STYLE[goal.skill];
    const fromLevel = levelForXp(xp[goal.skill]);
    const phase: Phase = { skill: goal.skill, style, fromLevel, toLevel: fromLevel, kills: 0, seconds: 0, damage: 0 };
    let phaseFightVar = 0;
    let phaseDamageVar = 0;
    while (xp[goal.skill] < goal.exp) {
      const level = levelForXp(xp[goal.skill]);
      lv[goal.skill] = level;
      const segment = Math.min(goal.exp, level < 99 ? xpForLevel(level + 1) : goal.exp) - xp[goal.skill];
      let segmentKills = segment / perKill;
      // With a potion first while doses last, then without.
      const runs: { kills: number; boost: number }[] = [];
      if (potionSeconds > 0) {
        const rates = Array.from({ length: boost }, (_, i) => {
          const hit = meleeAs({ attack: lv.attack, strength: lv.strength + i + 1, defence: lv.defence }, inp.weapon, bonus, style, foe)!;
          return 1 / (attacksToKill(foe.hitpoints, hit.maxHit, hit.hitChance).mean * hit.speed); // kills a second at +i+1
        });
        const total = rates.reduce((a, b) => a + b, 0);
        const covered = Math.min(segmentKills, (potionSeconds * total) / boost);
        potionSeconds -= (covered * boost) / total;
        rates.forEach((r, i) => runs.push({ kills: (covered * r) / total, boost: i + 1 }));
        segmentKills -= covered;
      }
      runs.push({ kills: segmentKills, boost: 0 });
      for (const run of runs) {
        if (run.kills <= 0) continue;
        const hit = meleeAs({ attack: lv.attack, strength: lv.strength + run.boost, defence: lv.defence }, inp.weapon, bonus, style, foe)!;
        const a = attacksToKill(foe.hitpoints, hit.maxHit, hit.hitChance);
        if (!Number.isFinite(a.mean)) return null;
        const weaponTicks = hit.speed / TICK;
        const incoming = counterDamage(foe, hit.maxHit, hit.hitChance, weaponTicks, lv.defence + (style === 'defensive' ? 3 : 0), defenceBonus);
        phase.kills += run.kills;
        phase.seconds += run.kills * a.mean * hit.speed;
        phase.damage += run.kills * incoming.mean;
        phaseFightVar += run.kills * a.variance * hit.speed ** 2;
        phaseDamageVar += run.kills * incoming.variance;
      }
      xp[goal.skill] += segment;
      phase.toLevel = levelForXp(xp[goal.skill]);
    }
    if (phase.kills > 0) {
      // The last kill is whole: what it gives over the goal stays in this skill, the next phase starts from its own XP.
      const whole = Math.ceil(phase.kills - 1e-9);
      const f = whole / phase.kills;
      phase.kills = whole;
      phase.seconds *= f;
      phase.damage *= f;
      fightVar += phaseFightVar * f;
      damageVar += phaseDamageVar * f;
      phases.push(phase);
      kills += phase.kills;
      fightMean += phase.seconds;
      damageMean += phase.damage;
    }
    lv[goal.skill] = levelForXp(xp[goal.skill]);
  }

  if (kills === 0) return null;

  // Calibration: the measured seconds a kill and healing a kill pull the formulas their way, a little at a time.
  let basis: Basis = inp.unknownPieces ? 'basic' : 'formula';
  const obs = inp.observed;
  if (obs && obs.kills >= CALIBRATED_KILLS && obs.seconds > 0) {
    const w = obs.kills / (obs.kills + CALIBRATION_KILLS);
    const modelPerKill = fightMean / kills + avg(between);
    const ratio = (1 - w) + (w * (obs.seconds / obs.kills)) / modelPerKill;
    fightMean *= ratio;
    fightVar *= ratio ** 2;
    if (obs.damage !== undefined) {
      const dRatio = (1 - w) + (w * (obs.damage / obs.kills)) / Math.max(1e-6, damageMean / kills);
      damageMean *= dRatio;
      damageVar *= dRatio ** 2;
    }
    basis = 'calibrated';
  }
  // An opponent that picks the fight, or brings its friends, makes the damage and the pace less sure.
  const margin = combatMargin(basis, Boolean(foe.aggressive || inp.groupAggro));

  const recovery = combatRecovery({ ...inp, hitpoints: inp.levels.hitpoints, kills, fightMean, fightVar, damageMean, damageVar, margin });
  if (inp.currentHp == null) assumed.push('you start at full health');

  return {
    basis, foe, phases, kills, ...recovery, assumed,
    strengthDosesLeft: Math.max(0, Math.floor(potionSeconds / (boost * 60))),
    strengthDosesUsed: Math.max(0, startingDoses - Math.max(0, Math.floor(potionSeconds / (boost * 60)))),
  };
}

/** Shared eating, healing and banking for a sequence of fights, independent of attack style. */
export function combatRecovery(inp: SpotTerms & {
  foe: CombatFoe; hitpoints: number; currentHp?: number | null; food: { name: string; heals: number }; foodSlots?: number;
  kills: number; fightMean: number; fightVar: number; damageMean: number; damageVar: number; margin: number;
}) {
  const { foe, kills, fightMean, fightVar, damageMean, damageVar, margin } = inp;
  const between = inp.betweenKills ?? BETWEEN_KILLS;
  const fight = spread(fightMean, fightVar, margin);
  const regen = (fightMean + kills * avg(between)) * REGEN_PER_SECOND;
  const maxHp = inp.hitpoints;
  const startHp = Math.min(maxHp, inp.currentHp ?? maxHp);
  // Health below two of its max hits is where you eat (above a special attack's max hit when it has one); what is above that at the start is free.
  const eatAt = Math.max(2 * foe.maxHit, (inp.specialMaxHit ?? 0) + 1);
  const buffer = Math.max(0, startHp - eatAt);
  // Food is optional when one fight at its worst cannot take full health down to the eating point and the opponent lets
  // you rest (not aggressive, no group): you can always finish the fight and recover before the next, so eating only
  // saves the resting time. Low defence, weak armour or a hard hitter make the worst fight bigger, so food is needed.
  const foodOptional = !foe.aggressive && !inp.groupAggro && kills > 0 && spread(damageMean / kills, damageVar / kills, margin).high < maxHp - eatAt;
  const netMid = Math.max(0, damageMean - regen - buffer);
  const damage = spread(netMid, damageVar, margin);
  // A monk's healing replaces the food: 2 + 20% of the Hitpoints level each time it is asked for.
  // Ordinary food cannot restore more than the missing health of a living player. Keep the existing early-eating margin as well.
  const heals = effectiveHeal({ heals: inp.freeHeal ? 2 + Math.floor(maxHp / 5) : inp.food.heals }, maxHp);
  const asked: Range | null = inp.freeHeal ? {
    low: Math.max(0, Math.floor(damage.low / heals)), mid: Math.max(0, Math.round(damage.mid / (heals * avg(USABLE)))), high: Math.max(0, Math.ceil(damage.high / (heals * USABLE[0]))),
  } : null;
  const food: Range = asked ? { low: 0, mid: 0, high: 0 } : {
    low: Math.max(0, Math.floor(damage.low / (heals * USABLE[1]))),
    mid: Math.max(0, Math.round(damage.mid / (heals * avg(USABLE)))),
    high: Math.max(0, Math.ceil(damage.high / (heals * USABLE[0]))),
  };
  const eatSeconds = (n: number) => n * EAT_SECONDS;
  const healSeconds: Range = asked ? { low: asked.low * HEAL_SECONDS[0], mid: asked.mid * avg(HEAL_SECONDS), high: asked.high * HEAL_SECONDS[1] } : { low: 0, mid: 0, high: 0 };

  const foodSlots = Math.max(1, Math.min(28, inp.foodSlots ?? DEFAULT_FOOD_SLOTS));
  // One bag lasts until its healing and the regeneration on the way are used up.
  const perKillNet = damageMean / kills - (fightMean / kills + avg(between)) * REGEN_PER_SECOND;
  const killsPerTrip = !asked && perKillNet > 0 ? (foodSlots * heals * avg(USABLE)) / perKillNet : Infinity;
  const tripsFor = (n: number) => (n <= 0 ? 0 : Math.ceil(n / foodSlots));
  const trips: Range = { low: Math.max(1, tripsFor(food.low)), mid: Math.max(1, tripsFor(food.mid)), high: Math.max(1, tripsFor(food.high)) };
  const trip = inp.tripMinutes ?? [3, 6];
  const minutes = (s: number) => s / 60;
  const combatMinutes = { low: minutes(fight.low), mid: minutes(fight.mid), high: minutes(fight.high) };
  const totalMinutes: Range = {
    low: minutes(fight.low + kills * between[0] + eatSeconds(food.low) + healSeconds.low) + (trips.low - 1) * trip[0],
    mid: minutes(fight.mid + kills * avg(between) + eatSeconds(food.mid) + healSeconds.mid) + (trips.mid - 1) * avg(trip),
    high: minutes(fight.high + kills * between[1] + eatSeconds(food.high) + healSeconds.high) + (trips.high - 1) * trip[1],
  };
  return { combatMinutes, totalMinutes, damage, food, foodOptional, foodSlots, killsPerTrip, trips,
    hpPerKill: Math.max(0, perKillNet), secondsPerKill: fightMean / kills + avg(between),
    nextTrip: Math.min(foodSlots, food.high), reserve: food.high - food.mid,
    bankTripMinutes: { low: trip[0], mid: avg(trip), high: trip[1] },
    ...(asked ? { heals: asked.mid } : {}),
  };
}

const avg = (r: readonly [number, number]) => (r[0] + r[1]) / 2;

/** Mean with the luck of the rolls (Z standard deviations) and the model margin on both sides. */
export function spread(mean: number, variance: number, margin: number): Range {
  const sd = Math.sqrt(Math.max(0, variance));
  return { low: Math.max(0, mean * (1 - margin) - Z * sd), mid: mean, high: mean * (1 + margin) + Z * sd };
}

// ---------------------------------------------------------------------------
// From a step and the game

/** The step's melee goals in training order, with the XP each ends at. Non-melee pacing — none. */
export function stepGoals(step: Pick<Step, 'pacing'>): { skill: MeleeSkill; exp: number }[] {
  const p = step.pacing;
  if (!p || !MELEE.has(p.skill)) return [];
  const out: { skill: MeleeSkill; exp: number }[] = [{ skill: p.skill as MeleeSkill, exp: p.targetExp }];
  for (const s of p.also ?? []) {
    const g = p.goals?.[s];
    if (MELEE.has(s) && g) out.push({ skill: s as MeleeSkill, exp: g.exp });
  }
  return out;
}

/** Healing of one piece by its name; unknown food — null. */
export function healsOf(name: string): number | null {
  return FOODS.find((f) => f.name.toLowerCase() === name.toLowerCase())?.heals ?? null;
}

export interface StepEstimateContext {
  stats: Partial<Record<string, number>> | null;
  xp?: Partial<Record<string, number>> | null;
  gear: GearState | null;
  strengthDoses?: number;
  foodSlots?: number;
  /** The fights the plugin recorded on this step, per opponent version; each version is calibrated with its own. */
  fights?: Fights[] | null;
  /**
   * A step later on the route: the XP the earlier steps will have reached (never below the real XP) and the weapon the step asks for. The current
   * step leaves both out: its estimate is from the game as it is.
   */
  assume?: { xp?: Partial<Record<MeleeSkill, number>>; weapon?: GearPiece | null } | null;
  data?: GearData;
  /** What each opponent's fighting spot changes, by the opponent's name (lib/combatRoute/spots.ts spotTerms). */
  terms?: Readonly<Record<string, SpotTerms>> | null;
  /** Members-only opponents count too (a members method's kills, the mithril dragons of Barbarian Training). */
  members?: boolean;
}

/** The recorded fights of one opponent version, as an observation. */
export function observedFor(foe: CombatFoe, fights: Fights[] | null | undefined): Observed | null {
  const f = fights?.find((x) => x.name === foe.name && x.combat === foe.combat);
  return f ? { kills: f.kills, seconds: f.seconds, damage: f.damage } : null;
}

/**
 * Estimates for every free version of the step's first opponent (the level 12 and level 27 Minotaur side by side), with the step's
 * required food. Empty — no melee goal, no opponent data, no levels or no gear from the game, or a weapon the gear data does not know:
 * then there is nothing honest to say.
 */
export function estimateStep(step: Pick<Step, 'pacing' | 'foes' | 'itemsRequired' | 'itemsRecommended'>, ctx: StepEstimateContext): CombatEstimate[] {
  const goals = stepGoals(step);
  const name = step.foes?.[0];
  const st = ctx.stats;
  if (!goals.length || !name || !st || !ctx.gear?.equipment) return [];
  const need = (k: string) => (typeof st[k] === 'number' && (st[k] as number) >= 1 ? (st[k] as number) : null);
  const levels = { attack: need('attack'), strength: need('strength'), defence: need('defence'), hitpoints: need('hitpoints') };
  if (Object.values(levels).some((v) => v === null)) return [];
  const later = ctx.assume?.xp ?? {};
  const foodItem = stepFood(step);
  const food = foodItem ? { name: foodItem.nameEn, heals: foodItem.heals! } : null;
  if (!food) return [];
  const equipped = equippedBySlot(ctx.gear, ctx.data ?? gearData);
  if (equipped.weapon && (!equipped.weapon.piece || shootsOnly(equipped.weapon.piece))) return []; // Unknown, or a bow: no melee hit.
  const armour = ARMOUR_SLOTS.map((s) => equipped[s]?.piece).filter((p): p is GearPiece => Boolean(p));
  const unknownPieces = SLOTS.filter((s) => s !== 'weapon' && !EXTRA_SLOTS.includes(s) && equipped[s] && !equipped[s]!.piece).length;
  const xp = ctx.xp ?? null;
  const real = (k: MeleeSkill) => (xp && typeof xp[k] === 'number' ? (xp[k] as number) : undefined);
  const xpOf = (k: MeleeSkill) => {
    const r = real(k);
    return r === undefined ? undefined : Math.max(r, later[k] ?? 0);
  };
  const haveXp = xp && (['attack', 'strength', 'defence'] as const).every((k) => real(k) !== undefined);
  // The levels a later step starts from.
  for (const k of ['attack', 'strength', 'defence'] as const) {
    const x = xpOf(k) ?? later[k];
    if (x !== undefined) levels[k] = Math.max(levels[k]!, levelForXp(x));
  }
  const weapon = ctx.assume?.weapon !== undefined && ctx.assume.weapon !== null ? ctx.assume.weapon : equipped.weapon?.piece ?? null;
  const terms = ctx.terms?.[name] ?? {};
  const pray = terms.prayer && (st.prayer ?? 1) >= terms.prayer.level ? terms.prayer : null;
  return foeVariants(name, ctx.members).map((f) => prayedFoe(f, pray)).flatMap((foe) => {
    const e = estimateCombat({
      ...(terms.tripMinutes ? { tripMinutes: terms.tripMinutes } : {}), ...(terms.betweenKills ? { betweenKills: terms.betweenKills } : {}),
      ...(terms.freeHeal ? { freeHeal: true } : {}), ...(terms.specialMaxHit ? { specialMaxHit: terms.specialMaxHit } : {}), ...(terms.groupAggro ? { groupAggro: true } : {}),
      foe, levels: levels as EstimateInput['levels'], goals, food, armour, unknownPieces,
      ...(haveXp ? { xp: { attack: xpOf('attack'), strength: xpOf('strength'), defence: xpOf('defence') } } : {}),
      weapon, neck: equipped.neck?.piece ?? null,
      strengthDoses: ctx.strengthDoses, foodSlots: ctx.foodSlots, observed: observedFor(foe, ctx.fights),
    });
    return e ? [e] : [];
  });
}

// The route planner asks for the same fights thousands of times a turn; both answers depend only on these four numbers.
// shortcut: callers must not change a returned array or object; the caches are cleared at 50,000 entries.
/** Keyed by numbers: joining the landing chance into a text key took 7% of a route decision. */
function fightMemo<T>(fresh: (hp: number, maxHit: number, landChance: number, zeroIsOne: boolean) => T) {
  const memo = new Map<number, Map<number, T>>();
  let size = 0;
  return (hp: number, maxHit: number, landChance: number, zeroIsOne = true): T => {
    const key = (hp * 4096 + maxHit) * (zeroIsOne ? 1 : -1);
    const hit = memo.get(landChance)?.get(key);
    if (hit !== undefined) return hit;
    if (++size > 50_000) { memo.clear(); size = 1; }
    const out = fresh(hp, maxHit, landChance, zeroIsOne);
    let row = memo.get(landChance);
    if (!row) memo.set(landChance, row = new Map());
    row.set(key, out);
    return out;
  };
}
export const attacksToKill = fightMemo(attacksToKillFresh);
export const attackCounts = fightMemo(attackCountsFresh);
