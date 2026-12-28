// Gear analysis: what is worn, how hard it hits at your levels and what to do to get stronger —
// wear owned kit or buy from a trader/exchange; it buys and wears nothing.
//
// Items, bonuses, speed, requirements and shops are from the OSRS Wiki (gear.json, npm run build-gear).
// Damage follows the wiki formulas ("Damage per second/Melee"): max hit, hit chance, average damage
// per second. The target is the step's opponent (monsters.json, its defence from the wiki), and without a step — a cow: this
// compares items with each other and does not promise an exact kill speed. An item is bought for the whole
// training, so the benefit is averaged over the nearest 10 Strength levels: the max hit grows
// in steps, and at the very current level the best sword may hit the same as the old one.

import { combatFoesJson } from '../../data';
import type { Foe, GameMode, GearData, GearPiece, GearSlot, Step } from '../../types';
import type { OwnedState } from '../items/checklist';
import { nameKey } from '../items/itemKey';
import { matchStrict } from '../travel/locations';
import { shopAccess } from '../market/shopAccess';
import { SAVE_GP } from '../market/shopConstants';
import type { GearState, NavTargetPayload } from '../../services/runeliteBridge';
import { gearData, gearById, gearByName, ownedOthers, shootsOnly } from '../items/gearRegistry';
import { canWear, missingRequirements, REQ_SKILLS } from '../items/gearRequirements';
import type { MissingRequirement } from '../items/gearRequirements';
import { EARN_CAP, WEAPON_CAP, withinMeans } from './kitPick';
export { gearData, gearById, gearPieceByName, shootsOnly } from '../items/gearRegistry';
export { canWear, missingRequirements } from '../items/gearRequirements';
export type { MissingRequirement } from '../items/gearRequirements';

export const SLOTS: GearSlot[] = ['weapon', 'neck', 'head', 'body', 'legs', 'shield', 'hands', 'feet', 'ring', 'cape'];
export const SLOT_LABEL: Record<GearSlot, string> = {
  weapon: 'Weapon', neck: 'Amulet', head: 'Helm', body: 'Body', legs: 'Legs', shield: 'Shield', hands: 'Gloves', feet: 'Boots', ring: 'Ring', cape: 'Cape',
};

/** Worn for their bonuses beside the armour. An unknown piece here counts as no bonus and does not stop an estimate. */
export const EXTRA_SLOTS: GearSlot[] = ['hands', 'feet', 'ring', 'cape'];
/** The slots whose pieces defend, besides the weapon and the amulet. */
export const ARMOUR_SLOTS: GearSlot[] = ['head', 'body', 'legs', 'shield', ...EXTRA_SLOTS];
/** The game slots (EquipmentInventorySlot in RuneLite) and the model's own names for them. */
export const GAME_SLOT: Record<string, GearSlot> = { weapon: 'weapon', amulet: 'neck', head: 'head', body: 'body', legs: 'legs', shield: 'shield', gloves: 'hands', boots: 'feet', ring: 'ring', cape: 'cape' };

/** The weapons we advise buying. Axes and pickaxes are tools: we recognise them as weapons but do not advise them. */
const WEAPON_KINDS = new Set(['dagger', 'sword', 'scimitar', 'longsword', 'mace', 'warhammer', 'battleaxe', '2h sword', 'whip']);

/** One version per opponent, as the player meets it: the free-world version, then the lowest combat level (Ghast 30, Flesh Crawler 28). */
const foeByName = new Map<string, Foe>();
for (const f of [...(combatFoesJson as { foes: Foe[] }).foes].sort((a, b) => Number(a.members) - Number(b.members) || a.combat - b.combat)) {
  if (!foeByName.has(f.name)) foeByName.set(f.name, f);
}
/** Without a step we compare with a cow, the weakest common opponent. */
export const DEFAULT_FOE: Foe = foeByName.get('Cow')!;

/** The step's opponents from monsters.json; a step without them is not about melee. */
export function stepFoes(step: Pick<Step, 'foes'>): Foe[] {
  return (step.foes ?? []).map((n) => foeByName.get(n)).filter((f): f is Foe => Boolean(f));
}

export interface Levels { attack: number; strength: number; defence: number; prayer?: number; ranged?: number; magic?: number }

// ---------------------------------------------------------------------------
// Damage (OSRS Wiki, Damage per second/Melee)

/** A neutral target for checking the formulas: Defence 1, defence bonuses 0. */
export const TARGET = { defenceLevel: 1, defenceBonus: 0 };
const TICK = 0.6;
/** Without a weapon — fists: no bonuses, a hit every 4 ticks (OSRS Wiki, Unarmed). */
const UNARMED_SPEED = 4;
/** Over how many Strength levels an item's benefit is averaged (the current and the following). */
export const WINDOW = 10;

export type Style = 'accurate' | 'aggressive' | 'controlled';
/** The style a training phase is fought in: Defensive (+3 Defence) trains Defence and adds nothing to the hit. */
export type TrainStyle = Style | 'defensive';
export type AttackType = 'stab' | 'slash' | 'crush';

/**
 * The Accurate and Aggressive styles of the weapon categories (OSRS Wiki, Weapon types / {{CombatStyles}}) and the hit type
 * of each. Defensive is no better for damage, and Controlled counts only where one of the two is missing (a whip, a spear).
 */
const STYLES: Record<string, { type: AttackType; style: Style }[]> = {
  'stab sword': [{ type: 'stab', style: 'accurate' }, { type: 'stab', style: 'aggressive' }, { type: 'slash', style: 'aggressive' }],
  'slash sword': [{ type: 'slash', style: 'accurate' }, { type: 'slash', style: 'aggressive' }],
  flail: [{ type: 'slash', style: 'accurate' }, { type: 'slash', style: 'aggressive' }],
  spiked: [{ type: 'crush', style: 'accurate' }, { type: 'crush', style: 'aggressive' }],
  blunt: [{ type: 'crush', style: 'accurate' }, { type: 'crush', style: 'aggressive' }],
  axe: [{ type: 'slash', style: 'accurate' }, { type: 'slash', style: 'aggressive' }, { type: 'crush', style: 'aggressive' }],
  '2h sword': [{ type: 'slash', style: 'accurate' }, { type: 'slash', style: 'aggressive' }, { type: 'crush', style: 'aggressive' }],
  pickaxe: [{ type: 'stab', style: 'accurate' }, { type: 'stab', style: 'aggressive' }, { type: 'crush', style: 'aggressive' }],
  unarmed: [{ type: 'crush', style: 'accurate' }, { type: 'crush', style: 'aggressive' }],
  whip: [{ type: 'slash', style: 'accurate' }, { type: 'slash', style: 'controlled' }],
  spear: [{ type: 'stab', style: 'controlled' }, { type: 'slash', style: 'controlled' }, { type: 'crush', style: 'controlled' }],
  polearm: [{ type: 'slash', style: 'aggressive' }, { type: 'stab', style: 'controlled' }],
  claw: [{ type: 'slash', style: 'accurate' }, { type: 'slash', style: 'aggressive' }],
  scythe: [{ type: 'slash', style: 'accurate' }, { type: 'slash', style: 'aggressive' }, { type: 'crush', style: 'aggressive' }],
  partisan: [{ type: 'stab', style: 'accurate' }, { type: 'stab', style: 'aggressive' }, { type: 'crush', style: 'aggressive' }],
  'multi-melee': [{ type: 'stab', style: 'accurate' }, { type: 'slash', style: 'aggressive' }, { type: 'crush', style: 'aggressive' }],
  banner: [{ type: 'stab', style: 'accurate' }, { type: 'slash', style: 'aggressive' }],
  'bladed staff': [{ type: 'stab', style: 'accurate' }, { type: 'slash', style: 'aggressive' }],
  staff: [{ type: 'crush', style: 'accurate' }, { type: 'crush', style: 'aggressive' }],
  polestaff: [{ type: 'crush', style: 'accurate' }, { type: 'crush', style: 'aggressive' }],
  'extending chain mace': [{ type: 'crush', style: 'accurate' }, { type: 'crush', style: 'aggressive' }],
  bludgeon: [{ type: 'crush', style: 'aggressive' }],
  bulwark: [{ type: 'crush', style: 'accurate' }],
};
/** The weapon category by the item kind (the same place on the wiki). */
const CATEGORY: Record<string, string> = {
  dagger: 'stab sword', sword: 'stab sword', scimitar: 'slash sword', longsword: 'slash sword',
  mace: 'spiked', warhammer: 'blunt', battleaxe: 'axe', axe: 'axe', '2h sword': '2h sword', pickaxe: 'pickaxe', whip: 'whip',
};
/** The weapon's style set: by its kind, else the Wiki's own set for quest kit (Silverlight swings like a slash sword), else fists. */
const stylesOf = (weapon: GearPiece | null) =>
  STYLES[weapon ? CATEGORY[weapon.kind] ?? (weapon.category && weapon.category in STYLES ? weapon.category : 'unarmed') : 'unarmed'];
/** Whether a weapon has the style that gives this melee skill all its XP: a whip has none for Strength. */
export const trainsWith = (weapon: GearPiece | null, skill: string): boolean =>
  stylesOf(weapon).some((s) => s.style === (skill === 'strength' ? 'aggressive' : 'accurate'));

export interface MeleeResult {
  maxHit: number;
  hitChance: number;
  /** Average damage per second. */
  dps: number;
  /** The style with higher damage: Accurate (+3 attack) or Aggressive (+3 strength); Defensive when asked for. */
  style: TrainStyle;
  /** The hit type of this style: stab, slash or crush. */
  type?: AttackType;
  /** Seconds between hits. */
  speed: number;
}

export interface Prayers { attack?: number; strength?: number; /** Multiplies the attack roll itself (an item's accuracy bonus). */ accuracy?: number }

/** Damage with one style. All roundings as on the wiki: down, at each step. target — the target's defence. */
export function meleeHit(
  lv: Levels, attackBonus: number, strengthBonus: number, speedTicks: number, style: TrainStyle, prayers: Prayers = {},
  target: { defenceLevel: number; defenceBonus: number } = TARGET,
): MeleeResult {
  const effStr = Math.floor(lv.strength * (prayers.strength ?? 1)) + (style === 'aggressive' ? 3 : 0) + 8;
  const maxHit = Math.floor((effStr * (strengthBonus + 64) + 320) / 640);
  const effAtt = Math.floor(lv.attack * (prayers.attack ?? 1)) + (style === 'accurate' ? 3 : 0) + 8;
  const attRoll = Math.floor(effAtt * (attackBonus + 64) * (prayers.accuracy ?? 1));
  const defRoll = (target.defenceLevel + 9) * (target.defenceBonus + 64);
  const hitChance = attRoll > defRoll ? 1 - (defRoll + 2) / (2 * (attRoll + 1)) : attRoll / (2 * (defRoll + 1));
  const perAttack = hitChance * (maxHit / 2 + 1 / (maxHit + 1));
  return { maxHit, hitChance, dps: perAttack / (speedTicks * TICK), style, speed: speedTicks * TICK };
}

/** The attack and strength bonuses of everything worn beside the weapon, as one piece; null when nothing adds any. */
export function wornBonus(pieces: readonly (GearPiece | null)[]): GearPiece | null {
  const adding = pieces.filter((p): p is GearPiece => !!p && (p.strength !== 0 || p.attack.stab !== 0 || p.attack.slash !== 0 || p.attack.crush !== 0));
  if (adding.length < 2) return adding[0] ?? null;
  const sum = (k: AttackType) => adding.reduce((n, p) => n + p.attack[k], 0);
  return { ...adding[0], strength: adding.reduce((n, p) => n + p.strength, 0), attack: { ...adding[0].attack, stab: sum('stab'), slash: sum('slash'), crush: sum('crush') } };
}

/**
 * The best weapon style (null — no weapon) with an amulet against an opponent: the Accurate and
 * Aggressive styles of the weapon category are tried, each has its own hit type — and the opponent's own defence against it.
 */
export function meleeWith(lv: Levels, weapon: GearPiece | null, neck: GearPiece | null, prayers: Prayers = {}, foe: Foe = DEFAULT_FOE): MeleeResult {
  const styles = stylesOf(weapon);
  const strength = (weapon?.strength ?? 0) + (neck?.strength ?? 0);
  const speed = weapon?.speed ?? UNARMED_SPEED;
  let best: MeleeResult | null = null;
  for (const { type, style } of styles) {
    const attack = (weapon?.attack[type] ?? 0) + (neck?.attack[type] ?? 0);
    const r = meleeHit(lv, attack, strength, speed, style, prayers, { defenceLevel: foe.defenceLevel, defenceBonus: foe.defence[type] });
    if (!best || r.dps > best.dps) best = { ...r, type };
  }
  return best!;
}

/**
 * Damage in one fixed style (the one that trains the phase's skill) with the weapon's best hit type for it: the training
 * estimate needs the style the player is told to use, not the strongest one. Defensive fights with the Accurate hit type.
 */
export function meleeAs(lv: Levels, weapon: GearPiece | null, neck: GearPiece | null, style: TrainStyle, foe: Pick<Foe, 'defenceLevel' | 'defence'>, prayers: Prayers = {}): MeleeResult | null {
  const styles = stylesOf(weapon);
  const strength = (weapon?.strength ?? 0) + (neck?.strength ?? 0);
  const speed = weapon?.speed ?? UNARMED_SPEED;
  let best: MeleeResult | null = null;
  for (const { type } of styles.filter((x) => x.style === (style === 'defensive' ? 'accurate' : style))) {
    const attack = (weapon?.attack[type] ?? 0) + (neck?.attack[type] ?? 0);
    const r = meleeHit(lv, attack, strength, speed, style, prayers, { defenceLevel: foe.defenceLevel, defenceBonus: foe.defence[type] });
    if (!best || r.dps > best.dps) best = { ...r, type };
  }
  return best;
}

/**
 * The value of a weapon and amulet for training: damage per second averaged over the current and following Strength levels
 * (up to 99) and over all the step's opponents. So the max hit steps do not hide an item's benefit.
 */
export function meleeValue(lv: Levels, weapon: GearPiece | null, neck: GearPiece | null, foes: readonly Foe[] = [DEFAULT_FOE]): number {
  let sum = 0;
  let n = 0;
  for (const foe of foes.length ? foes : [DEFAULT_FOE]) {
    for (let s = lv.strength; s <= Math.min(99, lv.strength + WINDOW - 1); s++) {
      sum += meleeWith({ ...lv, strength: s }, weapon, neck, {}, foe).dps;
      n++;
    }
  }
  return sum / n;
}

/** The opponent's attack: from the wiki infobox in combatFoes.json (the version of the same combat level); null when the table does not know it. */
export type IncomingStyle = 'stab' | 'slash' | 'crush' | 'magic' | 'ranged';
export interface FoeAttack { style: IncomingStyle; level: number; bonus: number; maxHit: number }
const ATTACKS = (combatFoesJson as { foes: { name: string; combat: number; attackStyle: string; attackLevel: number; attackBonus: number; maxHit: number }[] }).foes;
const attacks = new Map<string, FoeAttack | null>();
export function foeAttack(foe: Pick<Foe, 'name' | 'combat'>): FoeAttack | null {
  const key = `${foe.name} ${foe.combat}`;
  let out = attacks.get(key);
  if (out === undefined) {
    const list = ATTACKS.filter((f) => f.name === foe.name), v = list.find((f) => f.combat === foe.combat) ?? list[0];
    out = v && ['stab', 'slash', 'crush', 'magic', 'ranged'].includes(v.attackStyle)
      ? { style: v.attackStyle as IncomingStyle, level: v.attackLevel, bonus: v.attackBonus, maxHit: v.maxHit } : null;
    attacks.set(key, out);
  }
  return out;
}

/**
 * The defence of an item that matters: against the opponent's attack style when it is known; otherwise the weakest of the three melee
 * styles, so a gain holds whatever hits. Never the sum of stab, slash and crush: one attack is rolled against one of them.
 */
export function relevantDefence(p: GearPiece | null, style: IncomingStyle | null): number {
  if (!p) return 0;
  return style ? p.defence[style] : Math.min(p.defence.stab, p.defence.slash, p.defence.crush);
}

/** How often a melee opponent hits the player: its attack roll against the player's Defence level and the worn defence bonus of its style. */
export function incomingChance(att: FoeAttack, defenceLevel: number, defenceBonus: number): number | null {
  if (att.style === 'magic' || att.style === 'ranged') return null;
  const attRoll = (att.level + 9) * (att.bonus + 64);
  // A player's defence adds 8 (a monster's adds 9), as in the combat estimate.
  const defRoll = (defenceLevel + 8) * (defenceBonus + 64);
  return attRoll > defRoll ? 1 - (defRoll + 2) / (2 * (attRoll + 1)) : attRoll / (2 * (defRoll + 1));
}

/**
 * The first estimate of a combat step's pace: seconds per opponent — its health divided by the damage per second
 * of the current weapon and amulet at the current levels (against the step's first opponent). Walking between fights
 * is not included, so the estimate is rather fast — in the game a measurement will replace it. null — the step has no opponent,
 * the gear from the game did not come or the weapon in hand is unknown to the app: we do not invent the time then.
 */
export function killSeconds(step: Pick<Step, 'foes'>, levels: Partial<Record<string, number>>, gear: GearState | null, data: GearData = gearData): number | null {
  const foe = stepFoes(step)[0];
  if (!foe || !gear?.equipment) return null;
  const equipped = equippedBySlot(gear, data);
  if (equipped.weapon && (!equipped.weapon.piece || shootsOnly(equipped.weapon.piece))) return null;
  const r = meleeWith(levelsOf(levels), equipped.weapon?.piece ?? null, wornBonus(SLOTS.filter((s) => s !== 'weapon').map((s) => equipped[s]?.piece ?? null)), {}, foe);
  return r.dps > 0 ? foe.hitpoints / r.dps : null;
}

const COMBAT = new Set(['attack', 'strength', 'defence']);

/**
 * A step for the game with the first estimate of the combat pace: seconds per opponent by the current weapon and levels (killSeconds).
 * The plugin shows it marked "estimate" until it collects its own measurements. No estimate — the step as is.
 */
export function withKillEstimate(step: Step, levels: Partial<Record<string, number>>, gear: GearState | null): Step {
  const p = step.pacing;
  if (!p || !COMBAT.has(p.skill) || p.secondsPerAction !== undefined) return step;
  const sec = killSeconds(step, levels, gear);
  // The plugin accepts up to 10 minutes per action; longer is not a pace but an unsuitable weapon.
  if (sec === null || !(sec > 0) || sec > 600) return step;
  return { ...step, pacing: { ...p, secondsPerAction: Math.round(sec * 10) / 10 } };
}

// ---------------------------------------------------------------------------
// Analysis

export type Source =
  | { kind: 'bag' }
  | { kind: 'bank' }
  | { kind: 'shop'; shop: string; location: string; price: number; npc?: string; coords?: { x: number; y: number; plane: number }; toll?: number }
  | { kind: 'ge'; price?: number; priceLabel?: string; priceDetail?: string };

/** The defence numbers of a gain: of one style (the opponent's) or "every melee style" when it is not known. */
export interface DefenceBasis {
  style: IncomingStyle | 'melee';
  /** The opponent's chance to hit with the whole worn set, before and after; absent when its attack is not known or not melee. */
  hitBefore?: number;
  hitAfter?: number;
  foe?: string;
}

export type Gain =
  | ({
    kind: 'dps'; before: MeleeResult; after: MeleeResult;
    /** Training value averaged over future Strength levels; this is not the current damage ratio. */
    ratio: number; defenceBefore?: number; defenceAfter?: number; shieldLoss?: number;
    /** The new kit on the style that is best now, when the best style changes with it: "max hit 7 instead of 6 on Aggressive". */
    kept?: MeleeResult;
  } & Partial<DefenceBasis>)
  | ({ kind: 'defence'; before: number; after: number } & DefenceBasis);

export interface GearAction {
  slot: GearSlot;
  item: GearPiece;
  /** What is in this slot now: a known item, an unknown one (a name only) or empty. */
  current: GearPiece | null;
  currentName?: string;
  how: 'wear' | 'buy';
  source: Source;
  /** Other places to get it (for "or at the exchange"). */
  alternatives: Source[];
  /** The price of the chosen source; 0 — already have; null — the price is unknown. */
  cost: number | null;
  gain: Gain;
  /** By the route this item is bought at a step anyway (the step code). */
  routeStep?: string;
  /** Takes both hands — the shield will have to be taken off. */
  twoHanded?: boolean;
  /** How many coins are missing (for "save up" goals). */
  short?: number;
}

export interface Unlock { item: GearPiece; skill: 'attack' | 'defence' | 'strength'; level: number; have: number }

/**
 * An item better than the worn one that cannot be worn yet: levels or a quest are missing. Shown with a lock
 * "🔒 needs 20 Ranged (now 17)" — instead of silence or advice that cannot be worn.
 */
export interface LockedItem {
  slot: GearSlot;
  item: GearPiece;
  current: GearPiece | null;
  currentName?: string;
  gain: Gain;
  missing: MissingRequirement[];
  /** Already in the bag or bank but cannot be worn yet. */
  owned?: 'bag' | 'bank';
}

/** The lock is shown if the item is at most this many levels away (or already owned) — it is a near goal, not a dream. */
export const LOCK_NEAR = 10;

export interface Equipped { piece: GearPiece | null; id: number; name: string }

export interface GearAdvice {
  planned: GearAction[];
  choices: GearAction[]; // Eligible improvements before the page's budget/slot priority; encounter preparation compares their complete costs.
  /** Whether there is data from the game (worn, bag). */
  live: boolean;
  levels: Levels;
  equipped: Partial<Record<GearSlot, Equipped>>;
  coins: { bag: number | null; bank: number | null; total: number | null };
  /** Coins kept for the next steps' supplies, not spent on gear. */
  reserve: number;
  reserveUnknown?: boolean;
  /** The attack of the first opponent, when the table knows it: defence is judged against its style. */
  incoming: FoeAttack | null;
  /** What the weapon was compared with: the step's opponents or a cow. */
  foes: Foe[];
  /** Damage now — against the first of them, at the current levels. */
  weaponNow: MeleeResult;
  /** The weapon in hand is unknown to the app — the damage "now" is computed without it. */
  weaponUnknown?: string;
  /** Do now for speed: wear the best of what you already have, buy a weapon and an amulet. */
  actions: GearAction[];
  /** Armor within means — from what is left after the weapon and amulet. It does not speed up combat, but saves food. */
  armour: GearAction[];
  /** Better than what is possible now: not enough coins. */
  goals: GearAction[];
  unlocks: Unlock[];
  /** Better than worn but cannot be worn yet: one per slot, first what is already in the bag or bank. */
  locked: LockedItem[];
  /** The prayers for strength and attack that are already unlocked. */
  prayers: { name: string; level: number; effect: string; maxHit?: number }[];
}

export interface AdvisorInput {
  levels: Partial<Record<string, number>>;
  gear: GearState | null;
  owned?: OwnedState | null;
  mode: GameMode;
  /** Exchange prices by ID. */
  gePrices?: ReadonlyMap<number, number>;
  /** Shared acquisition quotes, including cached/indicative labels; preferred over legacy numeric inputs. */
  geQuotes?: ReadonlyMap<number, import('../market/itemPrice').ItemPrice>;
  /** The Al Kharid toll gate is free (Prince Ali Rescue is done). */
  freeToll?: boolean;
  /** Which items the route still buys: nameKey → step code. */
  routeNeeds?: ReadonlyMap<string, string>;
  /** The step's opponents (stepFoes): the weapon is compared with them. Empty — a cow. */
  foes?: readonly Foe[];
  /** Completed quests. An item with a quest in its requirements (Rune platebody — Dragon Slayer I) is not advised without it. */
  questsDone?: ReadonlySet<string>;
  /** Coins kept for the supplies the next steps need (food, runes): gear is bought only from what is left. */
  reserve?: number;
  reserveUnknown?: boolean;
  data?: GearData;
  /** Offer all that the coins cover: a fight plan weighs the coins itself against the training they save. */
  allCoins?: boolean;
  /** Pieces of the plan being carried out, offered (`planned`) whatever they add beside the gear worn now. */
  keep?: readonly string[];
}

/** The gate between Lumbridge and Al Kharid: 10 coins, free after Prince Ali Rescue (OSRS Wiki, Al Kharid). */
export const TOLL = 10;

/** Levels with a default: without data — 1 (so the advice does not promise what cannot be worn yet). */
export function levelsOf(raw: Partial<Record<string, number>>): Levels {
  const n = (k: string) => (typeof raw[k] === 'number' && raw[k]! >= 1 ? raw[k]! : 1);
  const opt = (k: 'prayer' | 'ranged' | 'magic') => (typeof raw[k] === 'number' && raw[k]! >= 1 ? { [k]: raw[k] } : {});
  return { attack: n('attack'), strength: n('strength'), defence: n('defence'), ...opt('prayer'), ...opt('ranged'), ...opt('magic') };
}

const SKILL_EN: Record<(typeof REQ_SKILLS)[number], string> = {
  attack: 'Attack', strength: 'Strength', defence: 'Defence', ranged: 'Ranged', magic: 'Magic', prayer: 'Prayer',
};

/** "20 Ranged (now 17), quest Dragon Slayer I" — what is missing for the item. */
export function missingText(missing: MissingRequirement[]): string {
  return missing.map((m) => (m.kind === 'skill' ? `${m.need} ${SKILL_EN[m.skill]} (now ${m.have})` : `quest ${m.quest}`)).join(', ');
}

function pieceOf(id: number, name: string, data: GearData): GearPiece | null {
  return (data === gearData ? gearById.get(id) ?? gearByName.get(nameKey(name)) : data.items.find((i) => i.id === id || nameKey(i.name) === nameKey(name))) ?? null;
}

/** Worn items by slot: the slot from the game, and for an old plugin (no slot) — from the item database. */
export function equippedBySlot(gear: GearState | null, data: GearData): Partial<Record<GearSlot, Equipped>> {
  const out: Partial<Record<GearSlot, Equipped>> = {};
  for (const it of gear?.equipment ?? []) {
    const piece = pieceOf(it.id, it.name, data);
    const slot = it.slot ? GAME_SLOT[it.slot] : piece?.slot;
    if (slot && !out[slot]) out[slot] = { piece, id: it.id, name: it.name };
  }
  return out;
}

/**
 * Shops reachable with the arrow: they are in the place dictionary. The others (guilds, Wilderness) we do not advise, and a shop the player may not
 * walk into is not advised either (shopAccess.ts: the Champions' Guild's door, Oziach before Dragon Slayer I, the Wilderness).
 */
function shopsOf(p: GearPiece, input: Pick<AdvisorInput, 'freeToll' | 'mode' | 'questsDone' | 'levels'>): Extract<Source, { kind: 'shop' }>[] {
  const freeToll = Boolean(input.freeToll);
  const access = {
    mode: input.mode, qp: null,
    quests: input.questsDone ? { known: true as const, value: [...input.questsDone], source: 'game' as const } : { known: false as const },
    level: (skill: string) => input.levels[skill] ?? null,
  };
  const out: Extract<Source, { kind: 'shop' }>[] = [];
  for (const s of p.shops ?? []) {
    if (shopAccess(s.shop, s.location, access).state !== 'open') continue;
    const place = matchStrict(s.shop);
    if (!place) continue;
    out.push({
      kind: 'shop', shop: s.shop, location: s.location, price: s.price,
      ...(s.owner ? { npc: s.owner } : {}),
      coords: { x: place.x, y: place.y, plane: place.plane },
      ...(s.location === 'Al Kharid' && !freeToll ? { toll: TOLL } : {}),
    });
  }
  return out.sort((a, b) => a.price - b.price);
}

// One advice asks for every piece of the gear data, so the bag is read once.
const bags = new WeakMap<object, { ids: Set<number>; names: Set<string> }>();
function inBag(p: GearPiece, input: AdvisorInput): boolean {
  const inventory = input.gear?.inventory;
  if (!inventory) return false;
  let bag = bags.get(inventory);
  if (!bag) bags.set(inventory, bag = { ids: new Set(inventory.map((i) => i.id)), names: new Set(inventory.map((i) => nameKey(i.name))) });
  return bag.ids.has(p.id) || bag.names.has(nameKey(p.name));
}

/** Where the item already is: in the bag or in the bank (by the plugin's count). Unknown or no — undefined. */
function ownedWhere(p: GearPiece, input: AdvisorInput): 'bag' | 'bank' | undefined {
  if (inBag(p, input)) return 'bag';
  const bank = input.owned?.items.get(nameKey(p.name))?.bank;
  return bank && bank > 0 ? 'bank' : undefined;
}

/** Comparing ranks by the order of numbers: a before b. */
function lexLess(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/** Where to get the item: bag, bank, shops, exchange — the free first, then the cheap. */
function sourcesOf(p: GearPiece, input: AdvisorInput): Source[] {
  const out: Source[] = [];
  if (inBag(p, input)) out.push({ kind: 'bag' });
  const bank = input.owned?.items.get(nameKey(p.name))?.bank;
  if (bank && bank > 0) out.push({ kind: 'bank' });
  const shops = shopsOf(p, input);
  const quote = input.geQuotes?.get(p.id);
  const price = input.geQuotes ? quote?.unit ?? undefined : input.gePrices?.get(p.id);
  const ge: Source[] = p.tradeable ? [{ kind: 'ge', ...(price !== undefined ? { price } : {}),
    ...(quote ? { priceLabel: quote.label, priceDetail: quote.detail } : {}),
  }] : [];
  const priced = [...shops, ...ge].sort((a, b) => priceOf(a, Infinity) - priceOf(b, Infinity));
  // The exchange first whenever it has a price, unless a shop saves SAVE_GP or more: it is simpler, and early on a shop saves
  // 100-200 coins, not worth the walk (owner 2026-11-09). The other stays as "or ...".
  const exchange = priced.findIndex((s) => s.kind === 'ge' && s.price !== undefined);
  if (exchange > 0 && priceOf(priced[exchange], Infinity) - priceOf(priced[0], Infinity) < SAVE_GP) priced.unshift(...priced.splice(exchange, 1));
  return [...out, ...priced];
}

/** The source price: for a shop — with the toll; free — 0; unknown — fallback. */
function priceOf(s: Source, fallback: number): number {
  if (s.kind === 'bag' || s.kind === 'bank') return 0;
  if (s.kind === 'shop') return s.price + (s.toll ?? 0);
  return s.price ?? fallback;
}

function allowed(p: GearPiece, lv: Levels, mode: GameMode, quests?: ReadonlySet<string>): boolean {
  return (!p.members || mode === 'members') && !p.reqUnverified && p.kind !== 'quest' && p.kind !== 'tool' && canWear(p, lv, quests); // A quest hands its own kit out.
}

const slotItems = new WeakMap<GearData, Map<GearSlot, GearPiece[]>>();
/** The items of one slot in list order; walking the whole list for every slot was a third of the advice's time. */
function itemsIn(data: GearData, slot: GearSlot): GearPiece[] {
  let bySlot = slotItems.get(data);
  if (!bySlot) slotItems.set(data, bySlot = new Map(SLOTS.map((s) => [s, data.items.filter((p) => p.slot === s)])));
  return bySlot.get(slot)!;
}

/** Verified melee weapons this account can use; shared by Gear and training upgrade comparisons. */
export function trainingWeapons(lv: Levels, mode: GameMode, quests?: ReadonlySet<string>, data: GearData = gearData): GearPiece[] {
  return itemsIn(data, 'weapon').filter((p) => WEAPON_KINDS.has(p.kind) && allowed(p, lv, mode, quests));
}
/** Owned gear that the app never advises buying (an Abyssal whip): what this account can wear, and hit with. */
export function ownedExtras(owned: OwnedState | null | undefined, lv: Levels, mode: GameMode, quests?: ReadonlySet<string>): GearPiece[] {
  return ownedOthers(owned).filter((p) => allowed(p, lv, mode, quests) && (p.slot !== 'weapon' || !shootsOnly(p)));
}

/** The Members melee prayers open with this activity and a Defence level (OSRS Wiki Chivalry, Piety). */
const KNIGHT_WAVES = 'Knight Waves Training Ground';
/** The boost prayers by prayer level (OSRS Wiki: the level and multiplier of each). Deadeye and Rigour need a scroll. */
const PRAYERS: { name: string; level: number; kind: 'attack' | 'strength' | 'defence' | 'magic' | 'ranged'; mult: number; effect: string; defence?: number; quest?: string }[] = [
  { name: 'Thick Skin', level: 1, kind: 'defence', mult: 1.05, effect: '+5% Defence' },
  { name: 'Rock Skin', level: 10, kind: 'defence', mult: 1.1, effect: '+10% Defence' },
  { name: 'Steel Skin', level: 28, kind: 'defence', mult: 1.15, effect: '+15% Defence' },
  { name: 'Burst of Strength', level: 4, kind: 'strength', mult: 1.05, effect: '+5% Strength' },
  { name: 'Clarity of Thought', level: 7, kind: 'attack', mult: 1.05, effect: '+5% Attack' },
  { name: 'Superhuman Strength', level: 13, kind: 'strength', mult: 1.1, effect: '+10% Strength' },
  { name: 'Improved Reflexes', level: 16, kind: 'attack', mult: 1.1, effect: '+10% Attack' },
  { name: 'Ultimate Strength', level: 31, kind: 'strength', mult: 1.15, effect: '+15% Strength' },
  { name: 'Incredible Reflexes', level: 34, kind: 'attack', mult: 1.15, effect: '+15% Attack' },
  { name: 'Chivalry', level: 60, kind: 'attack', mult: 1.15, effect: '+15% Attack', defence: 65, quest: KNIGHT_WAVES },
  { name: 'Chivalry', level: 60, kind: 'strength', mult: 1.18, effect: '+18% Strength', defence: 65, quest: KNIGHT_WAVES },
  { name: 'Chivalry', level: 60, kind: 'defence', mult: 1.2, effect: '+20% Defence', defence: 65, quest: KNIGHT_WAVES },
  { name: 'Piety', level: 70, kind: 'attack', mult: 1.2, effect: '+20% Attack', defence: 70, quest: KNIGHT_WAVES },
  { name: 'Piety', level: 70, kind: 'strength', mult: 1.23, effect: '+23% Strength', defence: 70, quest: KNIGHT_WAVES },
  { name: 'Piety', level: 70, kind: 'defence', mult: 1.25, effect: '+25% Defence', defence: 70, quest: KNIGHT_WAVES },
  { name: 'Sharp Eye', level: 8, kind: 'ranged', mult: 1.05, effect: '+5% Ranged' },
  { name: 'Hawk Eye', level: 26, kind: 'ranged', mult: 1.1, effect: '+10% Ranged' },
  { name: 'Eagle Eye', level: 44, kind: 'ranged', mult: 1.15, effect: '+15% Ranged' },
  { name: 'Mystic Will', level: 9, kind: 'magic', mult: 1.05, effect: '+5% Magic' },
  { name: 'Mystic Lore', level: 27, kind: 'magic', mult: 1.1, effect: '+10% Magic' },
  { name: 'Mystic Might', level: 45, kind: 'magic', mult: 1.15, effect: '+15% Magic' },
];
/** The best prayer of a kind the player can use; the Members ones need the finished quests to be known. */
export const openPrayer = (kind: 'attack' | 'strength' | 'defence' | 'magic' | 'ranged', lv: { prayer?: number; defence: number }, quests?: ReadonlySet<string>) =>
  PRAYERS.filter((p) => p.kind === kind && (lv.prayer ?? 1) >= p.level && lv.defence >= (p.defence ?? 1) && (!p.quest || !!quests?.has(p.quest))).pop();

/**
 * From what benefit we advise: damage per second at least +3% (averaged over the training), defence at least +3, and against an
 * opponent whose attack is known any armour that makes it hit less often: the player trains in the best gear the levels and
 * coins allow, as the Ranged kit does (owner, 2026-11-02).
 */
const WORTH = { dps: 1.03, defence: 3, hitDrop: 1e-6 };

// Levels, worn gear and foes rarely change between two decisions, coins and the bag do: the gains are kept, not the advice.
const gainMemo = new Map<string, Map<GearPiece, Gain | null>>();
export function adviseGear(input: AdvisorInput): GearAdvice {
  const data = input.data ?? gearData;
  const lv = levelsOf(input.levels);
  const equipped = equippedBySlot(input.gear, data);
  const live = Boolean(input.gear && (input.gear.equipment || input.gear.inventory));
  const bag = input.gear?.coins ?? null;
  const bank = input.gear?.bankCoins ?? null;
  const total = bag === null && bank === null ? null : (bag ?? 0) + (bank ?? 0);

  const weapon = equipped.weapon;
  const weaponPiece = weapon?.piece ?? null;
  /** The bonuses worn beside the weapon, with one slot changed. */
  const beside = (slot?: GearSlot, p: GearPiece | null = null) => wornBonus([...SLOTS.filter((s) => s !== 'weapon' && s !== slot).map((s) => equipped[s]?.piece ?? null), p]);
  const neckPiece = beside();
  const foes = input.foes?.length ? [...input.foes] : [DEFAULT_FOE];
  const weaponNow = meleeWith(lv, weaponPiece, neckPiece, {}, foes[0]);
  const valueNow = meleeValue(lv, weaponPiece, neckPiece, foes);
  const candidates: GearAction[] = [], planned: GearAction[] = [];
  const extras = data === gearData ? ownedExtras(input.owned, lv, input.mode, input.questsDone).filter((p) => ownedWhere(p, input)) : [];
  const weapons = new Set([...trainingWeapons(lv, input.mode, input.questsDone, data), ...extras]);
  const incoming = foeAttack(foes[0]);
  const defStyle = incoming && incoming.style !== 'magic' && incoming.style !== 'ranged' ? incoming.style : null;
  /** The worn defence bonus of the opponent's style, with some slots changed (null takes the slot off). */
  const wornDefence = (over: Partial<Record<GearSlot, GearPiece | null>> = {}) => (defStyle
    ? SLOTS.reduce((a, sl) => a + ((sl in over ? over[sl] : equipped[sl]?.piece)?.defence[defStyle] ?? 0), 0)
    : 0);
  const basis = (slot: GearSlot, p: GearPiece | null): DefenceBasis => {
    const chanceBefore = incoming && defStyle ? incomingChance(incoming, lv.defence, wornDefence()) : null;
    // A two-handed weapon takes the shield off.
    const over: Partial<Record<GearSlot, GearPiece | null>> = p?.twoHanded && slot === 'weapon' ? { weapon: p, shield: null } : { [slot]: p };
    const chanceAfter = incoming && defStyle ? incomingChance(incoming, lv.defence, wornDefence(over)) : null;
    return {
      style: defStyle ?? 'melee',
      ...(chanceBefore !== null && chanceAfter !== null ? { hitBefore: chanceBefore, hitAfter: chanceAfter } : {}),
      foe: foes[0].name,
    };
  };

  const route = (p: GearPiece) => input.routeNeeds?.get(nameKey(p.name));
  /** When the best style changes with the new kit, the same kit on the style that is best now: what the player sees without switching. */
  const kept = (w: GearPiece | null, n: GearPiece | null, after: MeleeResult) => (after.style !== weaponNow.style ? { kept: meleeAs(lv, w, n, weaponNow.style, foes[0]) ?? undefined } : {});

  // Weapon: the best damage per second at your levels. A weapon in hand unknown to the app cannot be compared —
  // then the damage "now" is counted without it, and the advice text speaks only about the new weapon (gainText).
  /**
   * How an item is better than the worn one in the slot — or null if not better by the advice thresholds. A weapon — damage per second;
   * an amulet — damage with the weapon in hand, and for defence — only if the damage does not drop; armor — the sum of defence against
   * stab, slash and crush hits.
   */
  function gainFresh(slot: GearSlot, p: GearPiece, cur: Equipped | undefined, any = false): Gain | null {
    if (slot === 'weapon') {
      const ratio = meleeValue(lv, p, neckPiece, foes) / valueNow;
      if (!any && ratio < WORTH.dps) return null;
      // A two-handed weapon: the shield comes off, and what it gave is lost.
      const shield = p.twoHanded ? equipped.shield?.piece ?? null : null;
      const after = meleeWith(lv, p, neckPiece, {}, foes[0]);
      return {
        kind: 'dps', before: weaponNow, after, ratio, ...kept(p, neckPiece, after),
        ...(shield ? { shieldLoss: relevantDefence(shield, defStyle), ...basis(slot, p) } : {}),
      };
    }
    if (slot === 'neck' || EXTRA_SLOTS.includes(slot)) {
      const with_ = beside(slot, p);
      const ratio = meleeValue(lv, weaponPiece, with_, foes) / valueNow;
      const defBefore = relevantDefence(cur?.piece ?? null, defStyle);
      const defAfter = relevantDefence(p, defStyle);
      if (!any && !(ratio >= WORTH.dps || (ratio >= 0.999 && defAfter - defBefore >= WORTH.defence))) return null;
      const after = meleeWith(lv, weaponPiece, with_, {}, foes[0]);
      return { kind: 'dps', before: weaponNow, after, ratio, ...kept(weaponPiece, with_, after), defenceBefore: defBefore, defenceAfter: defAfter, ...basis(slot, p) };
    }
    const before = relevantDefence(cur?.piece ?? null, defStyle);
    const after = relevantDefence(p, defStyle);
    return !any && after - before < WORTH.defence ? null : { kind: 'defence', before, after, ...basis(slot, p) };
  }
  const gainKey = JSON.stringify([lv, SLOTS.map((s) => equipped[s]?.piece?.id ?? null), foes]);
  const gains = (data === gearData ? gainMemo.get(gainKey) : undefined) ?? new Map<GearPiece, Gain | null>();
  if (data === gearData && !gainMemo.has(gainKey)) { if (gainMemo.size > 2_000) gainMemo.clear(); gainMemo.set(gainKey, gains); }
  function gainOf(slot: GearSlot, p: GearPiece, cur: Equipped | undefined): Gain | null {
    let gain = gains.get(p);
    if (gain === undefined) gains.set(p, gain = gainFresh(slot, p, cur));
    return gain;
  }

  for (const slot of SLOTS) {
    const cur = equipped[slot];
    for (const p of [...itemsIn(data, slot), ...extras]) {
      if (p.slot !== slot || (slot === 'weapon' ? !weapons.has(p) : !allowed(p, lv, input.mode, input.questsDone))) continue;
      if (cur && p.id === cur.id) continue;
      const gain = gainOf(slot, p, cur);
      if (gain) candidates.push(action(slot, p, cur, gain, input, route(p)));
      if (input.keep?.includes(p.name)) planned.push(action(slot, p, cur, gain ?? gainFresh(slot, p, cur, true)!, input, route(p)));
    }
  }

  /**
   * Advice to act on (wear, buy, save up for) must change the fight: a gain that is only defence makes the opponent hit at least 3 points
   * less often when the model knows its attack. The locks below still compare with every candidate: they say what a level opens.
   */
  const worthDoing = (a: GearAction) => {
    const g = a.gain;
    // A projected future breakpoint must not turn a current offensive downgrade into "do now" advice.
    if (g.kind === 'dps' && g.after.dps < g.before.dps * 0.999) return false;
    const defenceOnly = g.kind === 'defence' || (g.kind === 'dps' && g.ratio < WORTH.dps);
    return !defenceOnly || g.hitBefore === undefined || g.hitAfter === undefined || g.hitBefore - g.hitAfter >= WORTH.hitDrop;
  };
  const doable = candidates.filter(worthDoing);
  // In each slot — one best "wear" (free) and one best purchase by money.
  // Damage matters more than defence: an amulet's defence decides only at equal damage. Otherwise the +6 defence of the Amulet of power
  // outweighed the 3% damage of the Amulet of strength, and the amulet advice depended on random numbers.
  const score = (a: GearAction) => (a.gain.kind === 'dps' ? Math.round(a.gain.ratio * 1000) * 1000 + (a.gain.defenceAfter ?? 0) : a.gain.after);
  /** b is noticeably better than a — by the same thresholds as the advice in general. Otherwise it is not worth paying for the difference. */
  const better = (b: GearAction, a: GearAction) => (b.gain.kind === 'dps' && a.gain.kind === 'dps'
    ? b.gain.ratio >= a.gain.ratio * WORTH.dps
      || (b.gain.ratio >= a.gain.ratio * 0.999 && (b.gain.defenceAfter ?? 0) - (a.gain.defenceAfter ?? 0) >= WORTH.defence)
    : score(b) - score(a) >= WORTH.defence);
  const actions: GearAction[] = [];
  const armour: GearAction[] = [];
  const goals: GearAction[] = [];
  const reserve = Math.max(0, input.reserve ?? 0);
  // Gear is bought from what is left after the next steps' supplies: a marginal upgrade never takes the money for the food.
  let left = Math.max(0, (total ?? 0) - reserve);
  const order: GearSlot[] = ['weapon', 'neck', 'hands', 'feet', 'body', 'legs', 'head', 'shield', 'ring', 'cape'];
  // First what is already owned: wear it for free.
  const wearBest = new Map<GearSlot, GearAction>();
  for (const a of doable.filter((c) => c.how === 'wear')) {
    const cur = wearBest.get(a.slot);
    if (!cur || score(a) > score(cur)) wearBest.set(a.slot, a);
  }
  for (const slot of order) if (wearBest.has(slot)) actions.push(wearBest.get(slot)!);
  const best = (list: GearAction[]) => list.reduce((a, b) => (score(b) > score(a) || (score(b) === score(a) && (b.cost ?? Infinity) < (a.cost ?? Infinity)) ? b : a));
  /**
   * What to choose from the list: the strongest, but among nearly equal ones — what the route buys anyway (this money
   * is not extra), and a noticeably cheaper one — only if the saving is real, not 30 coins for a worse item.
   */
  const choose = (list: GearAction[]): GearAction => {
    const strongest = best(list);
    const near = list.filter((a) => !better(strongest, a));
    const onRoute = near.filter((a) => a.routeStep);
    const pool = onRoute.length ? onRoute : near;
    const lead = best(pool);
    if (lead.cost === null) return lead;
    const cheap = pool.filter((a) => a.cost !== null && lead.cost! - a.cost >= SAVE_GP && a.cost * 2 <= lead.cost!);
    return cheap.length ? cheap.reduce((a, b) => (b.cost! < a.cost! || (b.cost === a.cost && score(b) > score(a)) ? b : a)) : lead;
  };
  // Then purchases: the best that the money covers — now; the best overall, if the money is not enough — the goal.
  // A purchase must be noticeably better than what can be worn for free.
  for (const slot of order) {
    const worn = wearBest.get(slot);
    // A two-handed weapon, bought now or saved for, takes the shield slot.
    if (slot === 'shield' && [...actions, ...goals].some((a) => a.slot === 'weapon' && a.item.twoHanded)) continue;
    // Saved up for only up to the caps of the plans (kitPick): a dearer piece waits until the coins cover it.
    const buys = doable.filter((c) => c.slot === slot && c.how === 'buy' && (!worn || better(c, worn)) && ((input.allCoins && (c.cost ?? 0) <= left) || withinMeans(c.cost ?? 0, total === null ? 0 : left, slot === 'weapon' ? WEAPON_CAP : EARN_CAP[input.mode])));
    if (!buys.length) continue;
    const top = choose(buys);
    // "Missing" — from the money to the purchase in this slot: a cheap sword now does not make the goal more expensive.
    const budget = left;
    const affordable = total === null || input.reserveUnknown ? [] : buys.filter((b) => b.cost !== null && b.cost <= budget);
    const pick = affordable.length ? choose(affordable) : null;
    if (pick) {
      (slot === 'weapon' || pick.gain.kind === 'dps' ? actions : armour).push(pick);
      left -= pick.cost!;
    }
    const topAffordable = !input.reserveUnknown && top.cost !== null && total !== null && top.cost <= budget;
    if (!topAffordable && (!pick || better(top, pick))) {
      goals.push({ ...top, ...(!input.reserveUnknown && top.cost !== null && total !== null ? { short: top.cost - budget } : {}) });
    }
  }

  // What opens next: the scimitar and the armor of the next metal.
  const unlocks: Unlock[] = [];
  const nextOf = (kind: string, skill: 'attack' | 'defence') => data.items
    .filter((p) => p.kind === kind && !p.reqUnverified && (!p.members || input.mode === 'members') && (p.req?.[skill] ?? 1) > lv[skill])
    .sort((a, b) => (a.req?.[skill] ?? 1) - (b.req?.[skill] ?? 1))[0];
  const scim = nextOf('scimitar', 'attack');
  if (scim) unlocks.push({ item: scim, skill: 'attack', level: scim.req!.attack!, have: lv.attack });
  const plate = nextOf('platebody', 'defence');
  if (plate) unlocks.push({ item: plate, skill: 'defence', level: plate.req!.defence!, have: lv.defence });

  // Locks: better than worn by the same thresholds as the advice, but the requirements are not met. An item that is not
  // in the requirements database (reqUnverified) or not in the game mode is not shown as a lock — nothing is known about it.
  const locked: LockedItem[] = [];
  const lockBeats = (lock: Gain, g: Gain) => (lock.kind === 'dps' && g.kind === 'dps'
    ? lock.ratio >= g.ratio * WORTH.dps
    : lock.kind === 'defence' && g.kind === 'defence' ? lock.after - g.after >= WORTH.defence : true);
  for (const slot of order) {
    const cur = equipped[slot];
    const open = candidates.filter((c) => c.slot === slot);
    let pick: LockedItem | null = null;
    let pickRank: number[] = [];
    for (const p of itemsIn(data, slot)) {
      if (p.reqUnverified || (p.members && input.mode !== 'members')) continue;
      if (slot === 'weapon' && !WEAPON_KINDS.has(p.kind)) continue;
      if (cur && p.id === cur.id) continue;
      const missing = missingRequirements(p, lv, input.questsDone);
      if (!missing.length) continue;
      const gain = gainOf(slot, p, cur);
      if (!gain) continue;
      const owned = ownedWhere(p, input);
      // Not from the bag or bank — only if it is noticeably better than what can be worn or bought right now:
      // a lock on an item equal to an available one is extra noise.
      if (!owned && open.some((a) => !lockBeats(gain, a.gain))) continue;
      const gap = missing.reduce((s, m) => s + (m.kind === 'skill' ? m.need - m.have : 0), 0);
      if (!owned && gap > LOCK_NEAR) continue;
      // First what is already owned, then the nearest by levels, among equals — the strongest.
      const rank = [owned ? 0 : 1, gap, -(gain.kind === 'dps' ? gain.ratio * 1000 : gain.after)];
      if (pick && !lexLess(rank, pickRank)) continue;
      pick = {
        slot, item: p, current: cur?.piece ?? null, ...(cur && !cur.piece ? { currentName: cur.name } : {}),
        gain, missing, ...(owned ? { owned } : {}),
      };
      pickRank = rank;
    }
    if (pick) locked.push(pick);
  }

  // Prayers: the best unlocked for strength and for attack; how much it adds to a hit with the weapon in hand.
  const prayers: GearAdvice['prayers'] = [];
  for (const kind of ['strength', 'attack'] as const) {
    const open = openPrayer(kind, lv, input.questsDone);
    if (!open) continue;
    const boosted = meleeWith(lv, weaponPiece, neckPiece, { [kind]: open.mult }, foes[0]);
    prayers.push({ name: open.name, level: open.level, effect: open.effect, ...(boosted.maxHit > weaponNow.maxHit ? { maxHit: boosted.maxHit } : {}) });
  }

  return {
    live, planned, choices: doable,
    levels: lv,
    equipped,
    coins: { bag, bank, total },
    reserve,
    ...(input.reserveUnknown ? { reserveUnknown: true } : {}),
    incoming,
    foes,
    weaponNow,
    ...(weapon && !weaponPiece ? { weaponUnknown: weapon.name } : {}),
    actions,
    armour,
    goals,
    unlocks,
    locked,
    prayers,
  };

  function action(slot: GearSlot, p: GearPiece, cur: Equipped | undefined, gain: Gain, inp: AdvisorInput, routeStep: string | undefined): GearAction {
    const sources = sourcesOf(p, inp);
    const source = sources[0] ?? { kind: 'ge' as const };
    const how = source.kind === 'bag' || source.kind === 'bank' ? 'wear' : 'buy';
    const cost = how === 'wear' ? 0 : source.kind === 'shop' ? source.price + (source.toll ?? 0) : source.kind === 'ge' && source.price !== undefined ? source.price : null;
    return {
      slot, item: p,
      current: cur?.piece ?? null,
      ...(cur && !cur.piece ? { currentName: cur.name } : {}),
      how, source,
      alternatives: sources.slice(1).filter((s) => s.kind !== 'bag' && s.kind !== 'bank'),
      cost, gain,
      ...(routeStep ? { routeStep } : {}),
      ...(p.twoHanded ? { twoHanded: true } : {}),
    };
  }
}


const gp = (n: number) => n.toLocaleString('en-US');
const pct = (r: number) => `${Math.round((r - 1) * 100)}%`;

/** "max hit 3 instead of 2, damage per second +45%" — how the action is better. */
const STYLE_WORD: Record<IncomingStyle | 'melee', string> = { stab: 'stab', slash: 'slash', crush: 'crush', magic: 'magic', ranged: 'ranged', melee: 'melee' };
const pc = (x: number) => `${Math.round(x * 100)}%`;
const STYLE_NAME: Record<string, string> = { accurate: 'Accurate', aggressive: 'Aggressive', defensive: 'Defensive' };

/** "Hill Giant hits you 74% → 70% of the time": only when the model has its attack. */
function hitText(g: Partial<DefenceBasis>): string {
  return g.hitBefore !== undefined && g.hitAfter !== undefined && Math.round(g.hitBefore * 100) !== Math.round(g.hitAfter * 100)
    ? `${g.foe ?? 'the opponent'} hits you ${pc(g.hitBefore)} → ${pc(g.hitAfter)} of the time`
    : '';
}

/** The defence of a gain in words: one style, or every melee style when the opponent's is not known. */
function defenceText(d: number, style: IncomingStyle | 'melee' | undefined): string {
  return style === 'melee' || style === undefined ? `defence +${d} against every melee style` : `${STYLE_WORD[style]} defence +${d}`;
}

export function gainText(a: Pick<GearAction, 'gain' | 'slot' | 'currentName'>): string {
  const g = a.gain;
  if (g.kind === 'defence') {
    const hit = hitText(g);
    return `${defenceText(g.after - g.before, g.style)} (${g.before} → ${g.after})${hit ? `: ${hit}` : ''}`;
  }
  // What is in hand now is unknown to the app: there is nothing to compare with, we speak only about the new weapon.
  if (a.currentName && a.slot === 'weapon') {
    return `max hit ${g.after.maxHit}, once every ${g.after.speed.toFixed(1)} s — compare with ${a.currentName} in the Equipment Stats tab`;
  }
  const parts: string[] = [];
  // The best style can change with the kit (the amulet's strength lets Accurate reach the old max hit): the style is named then, and a higher
  // max hit on the style used now comes first, since that is what the player sees without switching.
  const moved = g.after.style !== g.before.style;
  const on = (st: string) => (moved ? ` on ${STYLE_NAME[st] ?? st}` : '');
  if (moved && g.kept && g.kept.maxHit > g.before.maxHit) parts.push(`max hit ${g.kept.maxHit} instead of ${g.before.maxHit}${on(g.before.style)}`);
  else if (g.after.maxHit !== g.before.maxHit) parts.push(`max hit ${g.after.maxHit} instead of ${g.before.maxHit}${on(g.after.style)}`);
  else if (g.after.hitChance - g.before.hitChance >= 0.01) parts.push(`same max hit, more accurate${on(g.after.style)} (hit chance ${pc(g.before.hitChance)} → ${pc(g.after.hitChance)})`);
  // "Faster" only when the attack interval itself changes.
  if (Math.abs(g.after.speed - g.before.speed) > 0.01) parts.push(`one hit every ${g.after.speed.toFixed(1)} s instead of ${g.before.speed.toFixed(1)} s`);
  const currentRatio = g.before.dps > 0 ? g.after.dps / g.before.dps : 1;
  if (currentRatio >= 1.01) parts.push(`expected damage +${pct(currentRatio)}`);
  else {
    if (currentRatio <= 0.99) parts.push(`expected damage ${pct(currentRatio)}`);
    if (g.ratio >= 1.01) parts.push(`training average +${pct(g.ratio)} over up to ${WINDOW} Strength levels`);
  }
  if (g.defenceAfter !== undefined && g.defenceBefore !== undefined && g.defenceAfter > g.defenceBefore) parts.push(defenceText(g.defenceAfter - g.defenceBefore, g.style));
  if (g.shieldLoss) parts.push(`but the shield comes off (${defenceText(g.shieldLoss, g.style).replace('+', '−')})`);
  return parts.join(', ') || 'slightly stronger';
}

/** The item itself, without a comparison: when it is unknown what is worn now (no link with the game). */
export function statsText(a: Pick<GearAction, 'gain' | 'slot' | 'item'>): string {
  const g = a.gain;
  if (g.kind === 'defence') return `defence ${g.after}`;
  if (a.slot === 'neck') {
    // For an amulet — its bonuses: a hit with an unknown weapon says nothing.
    const p = a.item;
    const accuracy = Math.max(p.attack.stab, p.attack.slash, p.attack.crush);
    const parts = [p.strength && `strength +${p.strength}`, accuracy && `accuracy +${accuracy}`, (p.defence.stab || p.defence.slash || p.defence.crush) && `defence ${p.defence.stab}/${p.defence.slash}/${p.defence.crush} (stab/slash/crush)`];
    return parts.filter(Boolean).join(', ');
  }
  return `max hit ${g.after.maxHit}, once every ${g.after.speed.toFixed(1)} s`;
}

/** Where to get it: "from Zeke in Al Kharid — 400 gp (+10 gp toll)", "in the bank", "on the exchange ~350 gp". */
export function sourceText(s: Source): string {
  if (s.kind === 'bag') return 'already in the bag';
  if (s.kind === 'bank') return 'in the bank';
  if (s.kind === 'ge') return s.price !== undefined ? `on the exchange ~${gp(s.price)} gp (${s.priceLabel ?? 'GE estimate'})` : 'on the exchange (Price unavailable)';
  return `${s.npc ? `from ${s.npc} at ` : 'at '}${s.shop} (${s.location}) — ${gp(s.price)} gp${s.toll ? ` + ${s.toll} gp toll into Al Kharid` : ''}`;
}

/** A short line for the HUD in the game: one main action. */
export function hudHint(a: GearAction): string {
  if (a.how === 'wear') return `⚡ Wear ${a.item.name} — ${a.source.kind === 'bank' ? 'it is in the bank' : 'it is in the bag'}`;
  const s = a.source;
  if (s.kind === 'shop') return `⚡ Stronger: ${a.item.name} from ${s.npc ?? s.shop} (${s.location}), ${gp(s.price)} gp`;
  return `⚡ Stronger: ${a.item.name} ${sourceText(s)}`;
}

/** Where to lead the arrow for a purchase: a shop (the seller is highlighted) or the exchange. For "wear" — nowhere. */
export function actionNav(a: GearAction, stepId?: string): NavTargetPayload | null {
  if (a.how !== 'buy') return null;
  const item = { itemName: a.item.name, itemId: a.item.id, ...(stepId ? { stepId } : {}) };
  const s = a.source;
  if (s.kind === 'shop' && s.coords) return { label: s.shop, ...s.coords, ...(s.npc ? { npcNames: [s.npc] } : {}), ...item };
  const ge = matchStrict('Grand Exchange');
  return ge ? { label: 'Grand Exchange', x: ge.x, y: ge.y, plane: ge.plane, npcNames: ['Grand Exchange Clerk'], ...item } : null;
}

/**
 * Which items to ask the plugin about (the bank count comes only by names): everything that can be worn
 * at the current levels and is better than the worn one — 3 per slot, to keep the list short.
 */
export function watchNames(input: AdvisorInput, limit = 3): string[] {
  const data = input.data ?? gearData;
  const lv = levelsOf(input.levels);
  const equipped = equippedBySlot(input.gear, data);
  const foes = input.foes?.length ? input.foes : [DEFAULT_FOE];
  const att = foeAttack(foes[0]);
  const style = att && att.style !== 'magic' && att.style !== 'ranged' ? att.style : null;
  const out: string[] = [];
  for (const slot of SLOTS) {
    const cur = equipped[slot]?.piece ?? null;
    const neck = equipped.neck?.piece ?? null;
    const weapon = equipped.weapon?.piece ?? null;
    const known = new Map<GearPiece | null, number>();
    const value = (p: GearPiece | null) => {
      if (!known.has(p)) {
        known.set(p, slot === 'weapon' ? meleeValue(lv, p, neck, foes) : slot === 'neck' ? meleeValue(lv, weapon, p, foes) * 1000 + relevantDefence(p, style) : relevantDefence(p, style));
      }
      return known.get(p)!;
    };
    const list = data.items
      .filter((p) => p.slot === slot && (slot !== 'weapon' || WEAPON_KINDS.has(p.kind)) && allowed(p, lv, input.mode, input.questsDone) && value(p) > value(cur))
      .sort((a, b) => value(b) - value(a))
      .slice(0, limit)
      .map((p) => p.name);
    out.push(...list);
  }
  return out;
}

/** The items the route still buys (shopping steps not yet done): nameKey → step code. */
export function routeNeeds(steps: { id: string; type: string; itemsRequired?: { nameEn: string }[] }[], closed: (id: string) => boolean): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of steps) {
    if (s.type !== 'gear' || closed(s.id)) continue;
    for (const it of s.itemsRequired ?? []) if (!out.has(nameKey(it.nameEn))) out.set(nameKey(it.nameEn), s.id);
  }
  return out;
}
