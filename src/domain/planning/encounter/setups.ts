import type { GearPiece, PlayerStats, Step, StepItemRequirement } from '../../../types';
import type { GearState } from '../../../services/runeliteBridge';
import { adviseGear, canWear, GAME_SLOT, levelsOf, openPrayer, type GearAction } from '../../combat/gearAdvisor';
import { PRAYER_POTION } from '../../combat/combatRates';
import { EARN_CAP, withinMeans } from '../../combat/kitPick';
import { gearMarketPrices } from '../../combat/gearAdvice';
import { BREW, RESTORE, boostPotions, brewDose, foodBags, prayerPotions, tripBrews, tripFood, tripRoom, estimateStepFights, stepFightCount, stepFightNames, stepFightFoes, withAmmunition, bowLevel, fightWork } from '../../combat/fightEstimate';
import { HIDE_LEVELS, hideFor, SPARE_ROWS, sparesFor, withSpares } from '../../combat/spares';
import type { FightEstimate, FightInput } from '../../combat/fightEstimate';
import { EAT_SECONDS } from '../../combat/combatEstimate';
import { ALL_SPELLS } from '../../combat/magicPlan';
import { gearById, gearByName, gearPieceByName, shootsOnly } from '../../items/gearRegistry';
import { nameKey } from '../../items/itemKey';
import { protectionChoice, safetyRulesOf } from '../../prep/safety';
import { arrowsFor, rangedNeeds } from '../../combat/rangedLoadout';
import { coinsOf, heldOf, levelOf } from '../../player/playerState';
import { xpForLevel } from '../../player/xp';
import { FIGHT_MECHANICS, POTIONS } from '../../../data/fightMechanics';
import { stepFood } from '../../player/foodStock';
import { inFightTrip } from '../../quests/loadoutPhase';
import { evenlyTrainedStats, safeTrainingLevel, trainedCombatStats } from '../../readiness/stepAssessment';
import type { PriceView } from '../../market/quotes';
import type { PlanningSnapshot, Minutes } from '../contracts';

export interface EncounterSetup {
  label: string;
  step: Step;
  gear: GearState;
  stats: PlayerStats;
  kit: readonly GearAction[];
  /** Skills to raise first, in training order; empty when the setup needs no training. */
  targets: readonly { skill: string; level: number }[];
  fight: Minutes;
  /** The observed kit and levels as they are. */
  current?: true;
  /** The last plan's way as it was, whatever is worn now. */
  again?: true;
}

/** The same fight/eating accounting for observed and hypothetical setups; no second DPS formula. */
export function encounterWork(fights: readonly FightEstimate[]): Minutes {
  return { fast: fights.reduce((n, f) => n + f.seconds.low + f.food.low * EAT_SECONDS, 0) / 60,
    typical: fights.reduce((n, f) => n + f.seconds.mid + f.food.mid * EAT_SECONDS, 0) / 60,
    slow: fights.reduce((n, f) => n + f.seconds.high + f.food.high * EAT_SECONDS, 0) / 60,
    source: 'Shared fightEstimate damage rolls and combatEstimate eating delay; estimated full-health encounter' };
}

/** Conditional equipment for the calculator only. Never grants actual ownership or wearing. */
function wearing(gear: GearState, pieces: readonly GearPiece[]): GearState {
  let equipment = [...gear.equipment!];
  for (const item of pieces) {
    const slot = Object.keys(GAME_SLOT).find(game => GAME_SLOT[game] === item.slot)!;
    equipment = equipment.filter(piece => piece.slot !== slot && !(item.twoHanded && piece.slot === 'shield'));
    equipment.push({ id: item.id, name: item.name, slot, count: 1 });
  }
  return { ...gear, equipment };
}

/** Assemble the shared model's exact combat-food need and selected kit; quest hand-ins remain untouched. */
function forecast(step: Step, stats: PlayerStats, gear: GearState, kit: readonly GearAction[], label: string,
  targets: EncounterSetup['targets'] = [], protection: readonly GearPiece[] = [], members = false, assessed?: FightEstimate[], quests?: ReadonlySet<string>): EncounterSetup | null {
  if (gear.equipment?.some(p => p.slot === 'shield') && gear.equipment.some(p => p.slot === 'weapon' && gearById.get(p.id)?.twoHanded)) return null;
  if (safetyRulesOf(step).some(rule => rule.worn && !gear.equipment?.some(p => rule.names.includes(p.name)))) return null;
  const fights = assessed ?? estimateStepFights(step, stats, gear, undefined, quests);
  if (!fights.length || fights.length !== stepFightCount(step) || fights.some(f => f.unmodelled.length || f.cannot || f.worstHit >= stats.hitpoints)) return null;
  const food = Math.ceil(fights.reduce((sum, f) => sum + f.food.high, 0));
  const authoredFood = stepFood(step) ?? { nameEn: 'Trout', heals: 7, amount: 0, howToGet: '' };
  // A stand-in that the kit replaces is not asked for: a two-handed one and the kit's shield took each other off.
  const worn = [...protection.filter(p => gear.equipment!.some(w => w.name === p.name)), ...kit.map(a => a.item)];
  // A bow fight shoots an arrow each attack: the quiver holds them all, like the food the fight eats.
  const ammo = gear.equipment?.find(p => p.slot === 'ammo')?.name, shots = Math.ceil(fights.reduce((sum, f) => sum + (f.shots?.high ?? 0), 0));
  const listed = Number((step.itemsRequired ?? []).find(item => item.nameEn === ammo)?.amount) || 0;
  const quiver = ammo && shots ? [{ nameEn: ammo, amount: Math.max(shots, listed), equip: true, howToGet: '' }] : [];
  // The potion in the bag is drunk in this fight, so it is part of the kit and the next fight needs another one.
  const drunk = boostPotions(step, members).filter(p => gear.inventory?.some(i => i.name === p.nameEn) && !step.itemsRequired?.some(i => i.nameEn === p.nameEn));
  const items = withSpares([...(step.itemsRequired ?? []), ...drunk], fights).filter(item => !item.heals && !worn.some(piece => piece.name === item.nameEn) && !(quiver.length && item.nameEn === ammo));
  const inTrip = inFightTrip(step, authoredFood.nameEn);
  // What is worn takes no slot: with a pickaxe or a staff in hand the other one always won by that slot (Below Ice Mountain).
  const others = items.filter(item => !item.equip && inTrip(item.nameEn) && !gear.equipment?.some((piece) => piece.name === item.nameEn)).length;
  const prayers = prayerPotions(step, fights, stats.prayer);
  const carried = tripFood(fights), tight = [...foodBags(fights)].some(([key, n]) => n + prayers(key) > tripRoom(key));
  // A fight on a trip of its own starts from the bank, so only the shared bag holds the step's other items.
  const shared = Math.ceil(fights.filter((f) => !FIGHT_MECHANICS[f.foe.name]?.trip).reduce((sum, f) => sum + Math.max(0, f.food.high), 0));
  // A members fight whose food cannot fit one trip heals with Saradomin brews and super restores instead, killing slower on one dose's drain.
  const brewing = members && !!authoredFood.heals && (tight || shared + prayers('') > 28 - others);
  const used = brewing ? estimateStepFights(step, stats, gear, undefined, quests, true) : fights;
  if (brewing && (used.length !== fights.length || used.some(f => f.unmodelled.length || f.cannot || f.worstHit >= stats.hitpoints))) return null;
  const bags = brewing ? [...tripBrews(used, authoredFood.heals!, stats, prayerPotions(step, used, stats.prayer))] : [];
  const bag = bags.reduce<[string, [number, number]] | undefined>((m, b) => !m || b[1][0] + b[1][1] > m[1][0] + m[1][1] ? b : m, undefined);
  const sharedBag = bags.find(([key]) => key === '')?.[1] ?? [0, 0];
  if (bag ? bags.some(([key, [b, r]]) => b + r > tripRoom(key)) || sharedBag[0] + sharedBag[1] > 28 - others : tight || shared + prayers('') > 28 - others) return null;
  const total = (i: 0 | 1) => bags.reduce((n, [, b]) => n + b[i], 0);
  const supply = bag ? [
    { nameEn: BREW, amount: bag[1][0], totalAmount: total(0), heals: 4 * brewDose(stats.hitpoints), howToGet: '', inStep: false },
    { nameEn: RESTORE, amount: bag[1][1], totalAmount: total(1), howToGet: '', inStep: false },
  ] : food ? [{ ...authoredFood, amount: carried, totalAmount: food, inStep: false }] : [];
  const potions = bag ? [] : [...foodBags(fights).keys()].map(prayers);
  if (potions.some(Boolean)) supply.push({ nameEn: PRAYER_POTION, amount: Math.max(...potions), totalAmount: potions.reduce((n, p) => n + p, 0), howToGet: '', inStep: false });
  const authored = (piece: GearPiece) => (step.itemsRequired ?? []).find(item => item.nameEn === piece.name)?.howToGet ?? '';
  const requirements = [ ...worn.map(piece => ({ nameEn: piece.name, wikiItemId: piece.id, amount: 1, equip: true, howToGet: authored(piece) })),
    ...quiver, ...items, ...supply ];
  // Eating delay is the existing combatEstimate model's 3 ticks per piece. Do not count food as free fight time.
  return { label, stats, gear, kit, targets, fight: encounterWork(used),
    step: { ...step, itemsRequired: requirements, itemsRecommended: (step.itemsRecommended ?? []).filter(item => !item.heals && !requirements.some(r => r.nameEn === item.nameEn)) } };
}

const COMBAT_XP = ['attack', 'strength', 'defence', 'hitpoints', 'ranged', 'magic', 'prayer'];
/** A later quest's fight is only timed, never acted on, so its training to win can be reused while the fight-relevant state
 *  stays (levels, worn and owned gear, finished quests, combat XP); coins and other bag items only move gear affordability. */
export function laterFightKey(step: Step, snapshot: PlanningSnapshot, ironman: boolean | null): string {
  const owned = snapshot.player.owned, gear = snapshot.combat?.gear;
  return JSON.stringify([step.id, (step.itemsRequired ?? []).map((i) => [i.nameEn, i.amount]), Object.keys(POTIONS).map((p) => gear?.inventory?.some((i) => i.name === p)), ironman, snapshot.scope.mode, snapshot.combat?.stats,
    gear?.equipment, (gear?.inventory ?? []).filter((i) => gearByName.has(nameKey(i.name))), owned && [...owned.items].filter(([key]) => gearByName.has(key)),
    Object.entries(snapshot.quests).filter(([, q]) => q.state === 'COMPLETED').map(([id]) => id),
    COMBAT_XP.map((s) => (snapshot.xp[s]?.known ? snapshot.xp[s].value : null))]);
}

export const completedQuests = (snapshot: PlanningSnapshot): ReadonlySet<string> => new Set(Object.entries(snapshot.quests).filter(([, q]) => q.state === 'COMPLETED').map(([id]) => id));

/**
 * Evaluates the setups from the least training up and skips one that loses to a timed row even at 4 times the best XP rate timed so far:
 * Strength alone to 76 was half of an F2P decision and never the answer. The same skills train at
 * about the same pace, so against a row of the same skills 1.5 times is enough. `cost` is null for a row without a full time.
 */
export function evaluateSetups<T>(setups: readonly EncounterSetup[], snapshot: PlanningSnapshot, evaluate: (setup: EncounterSetup) => T | null, cost: (row: T) => { train: number; total: number } | null): T[] {
  const have = (skill: string) => (snapshot.xp[skill]?.known ? snapshot.xp[skill].value : xpForLevel(levelOf(snapshot.player, skill) ?? 1));
  const work = setups.map((setup) => ({ setup, xp: setup.targets.reduce((n, t) => n + Math.max(0, xpForLevel(t.level) - have(t.skill)), 0) }));
  let pace = 0, best = Infinity;
  const paces = new Map<string, number>();
  return work.sort((a, b) => a.xp - b.xp).flatMap(({ setup, xp }) => {
    const skills = setup.targets.map(t => t.skill).sort().join(), same = paces.get(skills);
    if (xp * (same ? same / 1.5 : pace / 4) > best) return [];
    const row = evaluate(setup), timed = row && cost(row);
    if (timed) best = Math.min(best, timed.total);
    if (timed && xp) {
      pace = Math.min(pace || Infinity, timed.train / xp);
      paces.set(skills, Math.min(same ?? Infinity, timed.train / xp));
    }
    return row ? [row] : [];
  });
}

/** Bounded alternatives INSIDE tactical preparation, not another objective planner. A potion the step recommends is one more of them. */
const UNEVEN = [['defence'], ['strength', 'defence']];

export function encounterSetups(step: Step, snapshot: PlanningSnapshot, prices: PriceView, ironman: boolean | null, options: SetupOptions = {}): EncounterSetup[] {
  const potions = options.currentOnly ? [] : boostPotions(step, snapshot.scope.mode === 'members' && ironman === false), own = withOrWithoutBow(step, snapshot, prices, ironman, options);
  // A way without training must not go with a few seconds: the staff left with an Amulet of power on, and two amulets took turns (Below Ice Mountain).
  const spare = options.currentOnly ? [] : spareRows(step, snapshot, own.some((setup) => !setup.targets.length) ? 60 : 1);
  const search = (extra: readonly StepItemRequirement[], used: readonly StepItemRequirement[], ranged?: number) =>
    withOrWithoutBow({ ...step, itemsRequired: [...(step.itemsRequired ?? []), ...extra] }, snapshot, prices, ironman, { ...options, ranged })
      .filter((setup) => !used.length || used.some((row) => setup.step.itemsRequired!.some((i) => i.nameEn === row.nameEn)))
      .map(({ current: _, ...setup }) => ({ ...setup, label: `${setup.label} + ${extra.map((p) => p.nameEn).filter((name) => setup.step.itemsRequired!.some((i) => i.nameEn === name)).join(' + ')}` }));
  const found = [...own, ...(potions.length ? search(potions, []) : []), ...(spare.length ? search(spare, spare) : []), ...(potions.length && spare.length ? search([...potions, ...spare], spare) : [])];
  // Ranged for better dragonhide can be the shortest training: A Taste of Hope trained melee for 5 h at Ranged 34, and the Blue one takes 50.
  const hides = !options.hides || found.some((setup) => !setup.targets.length) ? [] : hideTiers(step, snapshot);
  return [...found, ...hides.flatMap(({ level, rows }) => search([...potions, ...spare, ...rows], rows, level))];
}

/** The worn kit, and the same with the two best owned weapons of each hit type: a late bank holds 30 weapons, and comparing them all took a third of a decision. */
function armedKits(snapshot: PlanningSnapshot, stats: PlayerStats, gear: GearState): GearState[] {
  const done = completedQuests(snapshot), owned = [...snapshot.player.owned?.items.values() ?? []].flatMap((i) => ((i.carried ?? 0) + (i.bank ?? 0) > 0 && gearPieceByName(i.name)) || [])
    .filter((p) => p.slot === 'weapon' && !shootsOnly(p) && canWear(p, levelsOf(stats), done));
  const best = new Set((['stab', 'slash', 'crush'] as const).flatMap((type) => [...owned].sort((a, b) => b.attack[type] + b.strength - a.attack[type] - a.strength).slice(0, 2)));
  return [gear, ...[...best].map((p) => wearing(gear, [p]))];
}
const listed = (step: Step, more: readonly StepItemRequirement[]): Step => ({ ...step, itemsRequired: [...(step.itemsRequired ?? []), ...more] });

const PLATE = ['Rune platebody', 'Rune platelegs'].map((name) => gearPieceByName(name)!);
/**
 * The dragonhide of these levels as spare rows, when a fight of the step is better in it than in plate, which the melee kits bring:
 * in the green hide of its Ranged training an account lost this way and planned Attack and Strength to 91, not 84 (Sins of the Father).
 */
function hideRows(step: Step, snapshot: PlanningSnapshot, stats: PlayerStats, kits: readonly GearState[]): StepItemRequirement[] {
  const done = completedQuests(snapshot), members = snapshot.scope.mode === 'members';
  const rows = (hideFor(levelsOf(stats), done, (name) => members || !gearPieceByName(name)!.members) ?? []).map((nameEn) => ({ nameEn, amount: 0, howToGet: '' }));
  // Every way trains the fight's prayer first; without it the boss cannot be fought, in hide or in plate.
  return rows.length && kits.some((kit) => estimateStepFights(listed(step, rows), { ...stats, prayer: 99 }, wearing(kit, PLATE), undefined, done).some((fight) => fight.spare?.armour)) ? rows : [];
}

/** The next two Ranged levels with a better dragonhide for a fight of the step. */
function hideTiers(step: Step, snapshot: PlanningSnapshot): { level: number; rows: readonly StepItemRequirement[] }[] {
  const { stats, gear } = snapshot.combat ?? {};
  if (!stats || !gear) return [];
  const kits = armedKits(snapshot, stats, gear);
  return HIDE_LEVELS.filter((level) => level > (stats.ranged ?? 1)).slice(0, 2)
    .map((level) => ({ level, rows: hideRows(step, snapshot, { ...stats, ranged: level }, kits) })).filter(({ rows }) => rows.length);
}

/** The spare weapons, when they shorten the step's fights by these seconds or more against the best owned weapon, whichever is in the hand; dragonhide, when a fight is better in it. */
function spareRows(step: Step, snapshot: PlanningSnapshot, seconds: number): readonly StepItemRequirement[] {
  const { stats, gear } = snapshot.combat ?? {};
  if (!stats || !gear) return [];
  const rows = SPARE_ROWS.filter((row) => row.nameEn === 'Staff of air' || snapshot.scope.mode === 'members'), kits = armedKits(snapshot, stats, gear);
  const work = (s: Step) => Math.min(...kits.map((kit) => {
    const fights = estimateStepFights(s, stats, kit);
    return fights.length ? fights.reduce((sum, f) => sum + fightWork(f), 0) : Infinity;
  }));
  const some = stepFightFoes(step).some((foe) => sparesFor(foe, stats as FightInput['levels'], () => true).length);
  const weapons = some && work(step) - work(listed(step, rows)) >= seconds ? rows : [];
  return [...weapons, ...hideRows(listed(step, weapons), snapshot, stats, kits)];
}

const bowIn = (gear: GearState) => gear.equipment?.find((p) => p.slot === 'weapon' && shootsOnly(gearPieceByName(p.name)))?.name;
/** The strongest arrows a bow fires that the player owns. */
const ownArrows = (bow: string, player: PlanningSnapshot['player']) => arrowsFor(bow).find((a) => (heldOf(player, a).total ?? 0) > 0);
/**
 * A worn bow shoots the arrows owned when none of its own are worn. Before, an archer with 300 mithril arrows in the bag
 * was planned as a melee fighter with the first weapon a quest gave (a bronze pickaxe at Attack 1).
 */
function withOwnArrows(gear: GearState, player: PlanningSnapshot['player']): GearState {
  const bow = bowIn(gear);
  if (!bow || gear.equipment!.some((p) => p.slot === 'ammo' && arrowsFor(bow).includes(p.name))) return gear;
  const name = ownArrows(bow, player);
  return name ? { ...gear, equipment: [...gear.equipment!.filter((p) => p.slot !== 'ammo'), { id: 0, name, slot: 'ammo', count: heldOf(player, name).total ?? 0 }] } : gear;
}

/**
 * A bow cannot win some fights at any Ranged level (Knight Waves, Perilous Moons), then the search runs again as if no bow were owned.
 * It also does when every bow setup trains first: with a bow in hand Perilous Moons got 66 h (Defence and Ranged 71), melee took 23 h.
 */
function withOrWithoutBow(step: Step, snapshot: PlanningSnapshot, prices: PriceView, ironman: boolean | null, options: SetupOptions = {}): EncounterSetup[] {
  const found = setupsFor(step, snapshot, prices, ironman, options);
  const shoots = !!snapshot.combat?.gear && !!bowIn(snapshot.combat.gear);
  const owns = [...snapshot.player.owned?.items.values() ?? []].some((i) => (i.carried ?? 0) + (i.bank ?? 0) > 0 && shootsOnly(gearPieceByName(i.name)));
  // An owned bow counts like a worn one: with only the worn one compared, the leather and the steel kit replaced each other (Below Ice Mountain).
  // So does a kit trained for it that holds a sword: Sulphur blades and a Magic shortbow were equipped in turns (Secrets of the North).
  const again = !options.currentOnly && (found.length ? found.every((s) => s.targets.length) && (shoots || found.some((s) => bowIn(s.gear) || (owns && s.targets.some((t) => t.skill === 'ranged')))) : shoots || owns);
  return again ? [...found, ...setupsFor(step, snapshot, prices, ironman, { noBow: true, keep: options.keep, trains: options.trains })] : found;
}

/** `keep` names everything worn in the last plan's way to win, `trains` the levels it raises first. */
interface SetupOptions { currentOnly?: boolean; uneven?: boolean; keep?: readonly string[]; trains?: EncounterSetup['targets']; /** Ranged is trained to this first. */ ranged?: number;
  /** Also compare Ranged training for better dragonhide: for the step being planned, as every later fight would double the search. */ hides?: boolean }

/** No fabricated kit, prices or monster stats. */
function setupsFor(step: Step, snapshot: PlanningSnapshot, prices: PriceView, ironman: boolean | null,
  options: SetupOptions & { noBow?: boolean; ownSpares?: boolean; weapon?: string } = {}): EncounterSetup[] {
  const members = snapshot.scope.mode === 'members';
  const { stats: observedStats } = snapshot.combat ?? {};
  const kit = snapshot.combat?.gear, emptied = !!options.noBow && !!kit && !!bowIn(kit);
  let gear = kit && withOwnArrows(emptied ? { ...kit, equipment: kit.equipment!.filter((p) => p.slot !== 'weapon' && p.slot !== 'ammo') } : kit, snapshot.player);
  // A worn weapon or shield that a stand-in takes off is still at hand: with a bow as stand-in the adviser offered only the shield not worn,
  // so a Rune kiteshield and a Dragon sq shield were equipped in turns for good.
  if (gear?.equipment) gear = { ...gear, inventory: [...gear.inventory ?? [], ...kit!.equipment!.filter(p => p.slot === 'weapon' || p.slot === 'shield')] };
  if (!snapshot.player.connected || !observedStats || !gear?.equipment || !stepFightNames(step).length) return [];
  let ownBow = bowIn(gear);
  // A foe that needs a protection prayer (fightMechanics.json) is lost below its Prayer level with any kit, so every setup
  // trains Prayer to it first (The Heart of Darkness: Protect from Melee at 43).
  const questsDone = completedQuests(snapshot);
  // A fight planned with Piety trains Prayer to it once Knight Waves has opened it.
  const planned = (['attack', 'ranged'] as const).map((kind) => openPrayer(kind, { prayer: 99, defence: 99 }, questsDone)!);
  const prayerLevel = Math.max(0, ...stepFightFoes(step).map((foe) => Math.max(FIGHT_MECHANICS[foe.name]?.prayer?.level ?? 0, planned.find((p) => p.name === FIGHT_MECHANICS[foe.name]?.boost?.prayers)?.level ?? 0)));
  // The spell of a fight needs its Magic level the same way: Barbarian Training bought its whole kit at Magic 47 for Earth Wave (70).
  const magicLevel = Math.max(0, ...stepFightFoes(step).map((foe) => ALL_SPELLS.find((s) => s.name === (FIGHT_MECHANICS[foe.name]?.spell ?? FIGHT_MECHANICS[foe.name]?.safespot?.spell))?.level ?? 0));
  const first = [{ skill: 'prayer', level: prayerLevel }, { skill: 'magic', level: magicLevel }, { skill: 'ranged', level: Math.max(options.ranged ?? 0, ...stepFightFoes(step).map((foe) => bowLevel(foe.name))) }].filter((t) => t.level > (observedStats[t.skill as 'prayer' | 'magic' | 'ranged'] ?? 1));
  const stats = { ...observedStats, ...Object.fromEntries(first.map((t) => [t.skill, t.level])) };
  step = withAmmunition(step, stats);
  // Before proposing any spend/training, require a supported observed baseline model (unsafe food quantity is allowed here).
  const count = stepFightCount(step);
  let estimates = estimateStepFights(step, stats, gear, undefined, questsDone);
  let modelled = estimates;
  let rivals: string[] = [];
  let standIn: GearPiece[] = [];
  // A shield the fight must wear (safety rules: V's shield against a gaze) cannot go on beside a worn two-handed weapon, so that weapon
  // gives way to a one-handed stand-in like one that cannot attack (The Fremennik Exiles after Sulphur Nagua training).
  const shieldWorn = safetyRulesOf(step).some((rule) => rule.worn && gearPieceByName(rule.names[0])?.slot === 'shield');
  // So does one beside a fight's own one-handed weapon (Sins of the Father's flails after the same training), or no kit could hold a shield.
  const ownWeapon = stepFightFoes(step).some((foe) => { const own = gearPieceByName(FIGHT_MECHANICS[foe.name]?.weapon?.item ?? ''); return !!own && !own.twoHanded; })
    && [...snapshot.player.owned?.items.values() ?? []].some((i) => { const p = (i.carried ?? 0) + (i.bank ?? 0) > 0 ? gearPieceByName(i.name) : null; return p?.slot === 'weapon' && !p.twoHanded; });
  const twoHanded = (shieldWorn || ownWeapon) && gear.equipment.some((p) => p.slot === 'weapon' && gearById.get(p.id)?.twoHanded);
  // Training leaves its own weapon in the hand. A worn kit that cannot win starts from the best owned one too:
  // otherwise the plan changed with the weapon worn, and Staff of earth and Sulphur blades replaced each other.
  const shoots = gear.equipment.some((p) => p.slot === 'weapon' && shootsOnly(gearPieceByName(p.name)));
  const unready = estimates.length === count && !twoHanded && !shoots && !forecast(step, stats, gear, [], '', [], [], members, estimates, questsDone);
  if (estimates.length !== count || twoHanded || unready) {
    // A worn weapon that cannot attack here (a bow with no arrows worn) gives way to the owned weapon that fights fastest, with the
    // owned shield a one-handed one frees the slot for, as the player would swap; with none, the fights are modelled bare-handed
    // and the setups below bring a weapon or the bow's arrows.
    const bare = { ...gear, equipment: gear.equipment.filter(p => p.slot !== 'weapon' && p.slot !== 'ammo') };
    // The worn weapon comes first, so it stays in the hand when another one is only as fast.
    const owned = [...gear.equipment, ...[...snapshot.player.owned?.items.values() ?? []].filter(i => (i.carried ?? 0) + (i.bank ?? 0) > 0)].flatMap(i => gearPieceByName(i.name) ?? [])
      // Owned is not wearable: at Attack 20 the plan said to equip a Rune scimitar (40) from the bag.
      .filter(p => (!p.reqUnverified || gear!.equipment!.some(w => w.name === p.name)) && canWear(p, levelsOf(stats), questsDone) && !(options.noBow && shootsOnly(p)));
    ownBow ??= owned.find(p => shootsOnly(p))?.name;
    // The step's own weapon goes first among equals, as it takes a bag slot otherwise: with a scimitar in hand beside the pickaxe the food did not fit (Below Ice Mountain).
    const brought = (kit: GearState) => kit.equipment!.some(p => p.slot === 'weapon' && step.itemsRequired?.some(i => i.nameEn === p.name));
    const ranked = (kits: GearState[]) => kits.map(kit => ({ kit, fights: estimateStepFights(step, stats, kit, undefined, questsDone) }))
      .filter(s => s.fights.length === count).sort((a, b) => encounterWork(a.fights).typical - encounterWork(b.fights).typical || Number(brought(b.kit)) - Number(brought(a.kit)));
    // An owned bow counts with the arrows owned.
    const [armed, ...others] = ranked(owned.filter(p => p.slot === 'weapon' && (!options.weapon || p.name === options.weapon) && !((shieldWorn || ownWeapon) && p.twoHanded)).map(p => withOwnArrows(wearing(bare, [p]), snapshot.player)));
    // A worn shield stays, and the kits below bring a better one: by fight time a Steel kiteshield beat the worn Black one that
    // the kit asks for, and the two were equipped in turns for good.
    const shielded = !shieldWorn && !gear.equipment.some(p => p.slot === 'shield') && armed?.kit.equipment?.some(p => p.slot === 'weapon' && !gearById.get(p.id)?.twoHanded)
      ? ranked(owned.filter(p => p.slot === 'shield').map(p => wearing(armed.kit, [p])))[0] : undefined;
    const weaponOf = (kit: GearState) => kit.equipment!.find((p) => p.slot === 'weapon')!.name;
    if (!options.weapon) rivals = [...new Set(others.filter((o) => encounterWork(o.fights).typical <= encounterWork(armed.fights).typical * 1.1).map((o) => weaponOf(o.kit)))]
      .filter((name) => name !== weaponOf(armed.kit) && !shootsOnly(gearPieceByName(name))).slice(0, 2);
    const swap = shielded ?? armed;
    const worn = new Set(gear.equipment.map(p => p.name));
    if (swap) ({ kit: gear, fights: estimates } = swap);
    // The stand-in is put on like protection: every setup starts from it, and a kit may swap in a stronger one-handed
    // weapon (Barbarian Training: an adamant shortsword stand-in cannot fight mithril dragons, so no setup was left).
    standIn = swap ? swap.kit.equipment!.filter(p => (p.slot === 'weapon' || p.slot === 'shield') && !worn.has(p.name)).flatMap(p => gearPieceByName(p.name) ?? []) : [];
    modelled = swap || unready ? estimates : estimateStepFights(step, stats, bare, undefined, questsDone);
  }
  if (modelled.length !== count || modelled.some(f => f.unmodelled.length)) return [];
  // Protection the fight must be worn with (safety rules) is part of every setup: its slot is taken before any kit is compared.
  const held = new Set([...snapshot.player.owned?.items.values() ?? []].filter(i => (i.carried ?? 0) + (i.bank ?? 0) > 0).map(i => nameKey(i.name)));
  const guards = safetyRulesOf(step).filter(rule => rule.worn)
    .flatMap(rule => gearPieceByName(protectionChoice(rule.names, n => held.has(nameKey(n)), n => prices.buy(n) !== null)) ?? []);
  const protection = [...guards.filter(piece => !gear.equipment!.some(p => p.slot === piece.slot && safetyRulesOf(step).some(rule => rule.names.includes(p.name)))), ...standIn];
  const base = wearing(gear, protection);
  // Fights all done with their own weapon (fightMechanics.json) gain nothing from another one.
  const taken = new Set([...guards.map(piece => piece.slot), ...(stepFightFoes(step).every(foe => FIGHT_MECHANICS[foe.name]?.weapon || FIGHT_MECHANICS[foe.name]?.bows) ? ['weapon'] : [])]);
  // A bare-handed fight (fightMechanics.json) gains nothing from any piece.
  const bare = stepFightFoes(step).some((foe) => FIGHT_MECHANICS[foe.name]?.bare);
  const free = (kit: GearAction[]) => bare ? [] : kit.filter(a => !taken.has(a.item.slot) && !(a.item.twoHanded && (ownWeapon || taken.has('shield'))));
  const observed = forecast(step, stats, base, [], protection.length ? protection.map(piece => piece.name).join(' + ') : 'Current equipment', [], protection,
    members, protection.length ? undefined : estimates, questsDone);
  // Another weapon's setup is not the worn kit: taken for it, the plan put the worn weapon back on.
  const current = observed && !emptied && (options.weapon ? observed : { ...observed, current: true as const });
  if (options.currentOnly) return current && !first.length ? [current] : [];
  // The skills that change the fight: melee ones, or Ranged and Defence for a bow user (a bow has no melee hit).
  const bow = shootsOnly(gearPieceByName(base.equipment?.find(p => p.slot === 'weapon')?.name ?? ''));
  // A fight cast from a safespot (fightMechanics.json) changes with Magic alone: nothing reaches the player there. A step with both kinds
  // (Scrambled!, Dream Mentor, Song of the Elves) trains one skill of either kind, or its melee skills together.
  const safespots = stepFightFoes(step).map(foe => !!FIGHT_MECHANICS[foe.name]?.safespot);
  const spell = safespots.every(Boolean);
  // A fight cast in the foe's reach (fightMechanics.json spell) changes with Magic, and with Defence against its hits.
  const reach = stepFightFoes(step).every((foe) => FIGHT_MECHANICS[foe.name]?.spell || FIGHT_MECHANICS[foe.name]?.safespot);
  const melee = (stepFightFoes(step).every((foe) => FIGHT_MECHANICS[foe.name]?.bows) ? ['ranged'] : spell ? ['magic'] : reach ? ['magic', 'defence'] : bow ? ['ranged', 'defence'] : ['attack', 'strength', 'defence']);
  const some = (way: 'safespot' | 'spell' | 'ammo') => stepFightFoes(step).some((foe) => FIGHT_MECHANICS[foe.name]?.[way]);
  // Without Ranged, Dragon Slayer II trained Strength to 95 (23 h) for its Hitpoints alone: Galvek is shot with a crossbow.
  const single = [...melee, ...(!spell && !reach && (some('safespot') || some('spell')) ? ['magic'] : []),
    ...(!melee.includes('ranged') && some('ammo') ? ['ranged'] : [])];
  // One quote table and one advice per level set for the whole search: the even-training search asks again at each searched level.
  const geQuotes = gearMarketPrices(prices), foes = stepFightFoes(step), advised = new Map<string, ReturnType<typeof adviseGear>>();
  const advice = (levels: PlayerStats, reserve = 0) => {
    const key = JSON.stringify([levels, reserve]);
    if (!advised.has(key)) advised.set(key, adviseGear({ allCoins: true, reserve, levels, gear, owned: snapshot.player.owned, mode: snapshot.scope.mode, geQuotes, foes, questsDone, keep: options.keep }));
    return advised.get(key)!;
  };
  const picked = advice(stats);
  const eligible = (a: GearAction): GearAction | null => {
    if (a.source.kind !== 'ge' || ironman === false) return a;
    const source = a.alternatives.find(s => s.kind === 'shop');
    return source?.kind === 'shop' ? { ...a, source, cost: source.price + (source.toll ?? 0) } : null;
  };
  const choices = free(picked.choices).flatMap(a => { const c = eligible(a); return c && (c.how === 'wear' || c.cost !== null) ? [c] : []; });
  const gain = (a: GearAction) => a.gain.kind === 'dps' ? a.gain.after.dps : a.gain.after;
  // Foes with melee weaknesses of different hit types (a type defended 50+ below another: the Moons' 0 against 100), none with a weapon of
  // its own fight, each get their own best weapon as a spare, swapped in for that fight.
  const spread = (f: (typeof foes)[number]) => Math.max(f.defence.stab, f.defence.slash, f.defence.crush) - Math.min(f.defence.stab, f.defence.slash, f.defence.crush);
  const weakest = (f: (typeof foes)[number]) => (['stab', 'slash', 'crush'] as const).reduce((a, k) => (f.defence[k] < f.defence[a] ? k : a));
  const weak = foes.filter((f) => spread(f) >= 50 && !FIGHT_MECHANICS[f.name]?.weapon);
  // Asked again at each trained level: Perilous Moons was timed for 61 in all three, as the mace of Attack 60 was left out.
  const spareSets = new Map<string, GearAction[]>();
  const sparesAt = (levels: PlayerStats): GearAction[] => {
    const key = JSON.stringify(levels);
    if (!spareSets.has(key)) spareSets.set(key, new Set(weak.map(weakest)).size < 2 ? [] : weak.flatMap((foe) => adviseGear({ levels, gear, owned: snapshot.player.owned, mode: snapshot.scope.mode, geQuotes, foes: [foe], questsDone })
    .choices.filter((a) => a.slot === 'weapon').flatMap((a) => { const c = eligible(a); return c && (c.how === 'wear' || c.cost !== null) ? [c] : []; })
    // A bought spare can cost millions (a Dragon warhammer for Dragon Slayer II), so its setups compete with the ones without it (below).
    .filter((a) => a.how === 'wear' || !options.ownSpares)
    .sort((a, b) => Number(b.how === 'wear') - Number(a.how === 'wear') || (a.cost ?? 0) - (b.cost ?? 0) || gain(b) - gain(a)).slice(0, 1)));
    return spareSets.get(key)!;
  };
  const armedAt = (levels: PlayerStats): Step => {
    const spares = sparesAt(levels);
    return spares.length ? { ...step, itemsRequired: [...(step.itemsRequired ?? []), ...[...new Map(spares.map((a) => [a.item.id, a.item])).values()].map((p) => ({ nameEn: p.name, wikiItemId: p.id, amount: 1, howToGet: '' }))] } : step;
  };
  const armed = armedAt(stats), spares = sparesAt(stats);
  // At most cheap/best/owned per slot, plus combined affordable and full kits. Preserve different safety/cost tradeoffs.
  const kits: GearAction[][] = [[]];
  for (const slot of ['weapon', 'neck', 'hands', 'feet', 'body', 'legs', 'head', 'shield']) {
    const rows = choices.filter(a => a.slot === slot);
    if (!rows.length) continue;
    const best = [...rows].sort((a, b) => gain(b) - gain(a) || (a.cost ?? Infinity) - (b.cost ?? Infinity))[0];
    const cheap = [...rows].sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity) || gain(b) - gain(a))[0];
    const owned = rows.filter(a => a.how === 'wear').sort((a, b) => gain(b) - gain(a))[0];
    for (const a of new Set([cheap, best, ...(owned ? [owned] : [])])) kits.push([a]);
  }
  const allowed = (rows: GearAction[]) => free(rows).flatMap(a => { const c = eligible(a); return c ? [c] : []; });
  // One piece per slot, the later list first: a kit with an Iron and a Steel kiteshield had them equipped in turns for good.
  // Beside a two-handed weapon in hand a kit has no shield: with Sulphur blades worn every kit held a Rune kiteshield, so
  // Secrets of the North had no plan at any level.
  const bothHands = base.equipment!.some(p => p.slot === 'weapon' && gearById.get(p.id)?.twoHanded);
  const fit = (kit: GearAction[]) => bothHands && !kit.some(a => a.slot === 'weapon') ? kit.filter(a => a.slot !== 'shield') : kit;
  const kitOf = (...lists: (readonly GearAction[])[]) => fit(allowed(lists.flat().filter((row, i, all) => !all.slice(i + 1).some(b => b.slot === row.slot))));
  const fullKit = (a: typeof picked) => kitOf(a.actions, a.armour, a.goals);
  const bundles = [kitOf(picked.actions, picked.armour), fullKit(picked)];
  // The kit of the last plan stays on offer: with its amulet on, its boots added too little to be advised, and the plan turned back for good.
  const kept = kitOf(picked.planned);
  if (kept.length) kits.push(kept);
  // The adviser ranks an amulet by damage alone, so the best all-round one is a kit of its own: with a Dragon mace in hand
  // the Amulet of power left the kit that needed its defence, and the plan trained for 5 hours instead.
  const allRound = ({ attack, defence, strength }: GearPiece) => strength + Math.max(attack.stab, attack.slash, attack.crush) + Math.min(defence.stab, defence.slash, defence.crush);
  const neck = current || options.uneven ? undefined : allowed(adviseGear({ allCoins: true, levels: stats, gear: { ...gear, equipment: gear.equipment!.filter((p) => p.slot !== 'amulet' && p.slot !== 'neck') },
    owned: snapshot.player.owned, mode: snapshot.scope.mode, geQuotes, foes, questsDone }).choices.filter((a) => a.slot === 'neck'))
    .filter((a) => a.how === 'wear' || (a.cost !== null && withinMeans(a.cost, coinsOf(snapshot.player).total ?? 0, EARN_CAP[snapshot.scope.mode])))
    .sort((a, b) => allRound(b.item) - allRound(a.item) || (a.cost ?? 0) - (b.cost ?? 0))[0];
  const keyOf = (kit: readonly GearAction[]) => kit.map(a => a.item.id).sort().join(',');
  // A copy of a bundle is left out: the bundles are trained for anyway.
  const necks = neck && !gear.equipment!.some((p) => p.name === neck.item.name)
    ? [[], ...bundles].map((kit) => [...kit.filter((a) => a.slot !== 'neck'), neck]).filter((kit) => !bundles.some((b) => keyOf(b) === keyOf(kit))) : [];
  const allRoundKit = necks.length > 1 ? keyOf(necks.at(-1)!) : null;
  kits.push(...necks);
  // The coins also pay for the food and potions of the fight: the kit they buy beside those is offered too. Without it every
  // earning trip opened dearer gear and another trip (The Fremennik Isles: 161,000, then 308,000, then 576,000 gp).
  const supplied = current || options.uneven ? null : forecast(armed, stats, wearing(base, bundles[0].map(a => a.item)), bundles[0], '', [], protection, members, undefined, questsDone);
  const reserve = (supplied?.step.itemsRequired ?? []).filter(i => !i.equip)
    .reduce((n, i) => n + Math.max(0, Number(i.amount) - (heldOf(snapshot.player, i.nameEn).total ?? 0)) * (prices.buy(i.nameEn)?.price ?? 0), 0);
  const coins = coinsOf(snapshot.player).total ?? 0, spent = bundles[0].reduce((n, a) => n + (a.how === 'buy' ? a.cost ?? 0 : 0), 0);
  if (reserve < coins && reserve + spent > coins) { const rest = advice(stats, reserve); kits.push(kitOf(rest.actions, rest.armour)); }
  const oneHanded = fit(bundles[1].filter(a => !a.item.twoHanded));
  if (!bundles.some((b) => keyOf(b) === keyOf(oneHanded))) kits.push(oneHanded);
  kits.push(...bundles);
  const xp = Object.fromEntries(Object.entries(snapshot.xp).flatMap(([id, x]) => x.known ? [[id, x.value]] : []));
  const names = (kit: readonly GearAction[]) => kit.map(a => a.item.name).join(' + ');
  const seen = new Set<string>(), result: EncounterSetup[] = current ? [current] : [];
  for (const kit of options.uneven ? [] : kits) {
    if (kit.some(a => a.source.kind === 'ge' && ironman !== false)) continue;
    const key = keyOf(kit);
    if (seen.has(key)) continue;
    seen.add(key);
    const worn = wearing(base, kit.map(a => a.item)), label = kit.length ? names(kit) : 'Current equipment';
    // The worn kit with the spare weapon counts too: without it two amulets took turns for Perilous Moons.
    // The worn kit with the bow put away is a kit as well: left out, the amulet that won left the plan once it was on (Fairytale I).
    if (kit.length || spares.length || emptied) { const ready = forecast(armed, stats, worn, kit, label, [], protection, members, undefined, questsDone); if (ready) result.push(ready); }
    // Training on every individual armour permutation is redundant. Compare current kit, both advisor bundles and the full one
    // with the all-round amulet: once the training put on an Amulet of strength, A Kingdom Divided took 178 min instead of 87.
    if (kit.length && !kits.slice(-2).includes(kit) && kit !== kept && key !== allRoundKit) continue;
    // Attack and Strength together: from 69 and 69 Sins of the Father needs both at 84 (4.6M XP) or Attack alone at 97 (10M XP).
    const alone = [...single.map((skill) => [skill]), ...(melee.length > 2 ? [['attack', 'strength']] : [])];
    // At 40 in all, the Gelatinnoth Mother (hits of 40, hurt by spells) needs Hitpoints and Magic: when no way wins, all are trained together.
    for (const skills of options.weapon ? [] : [...alone, ...(single.length > melee.length ? [single] : [])]) {
      if (skills === single && result.some((setup) => setup.targets.length)) continue;
      const level = safeTrainingLevel(step, stats, worn, skills, xp, members, questsDone);
      if (level === null) continue;
      const trained = evenlyTrainedStats(stats, skills, level, xp), targets = skills.filter((skill) => stats[skill] < level).map((skill) => ({ skill, level })).sort((a, b) => stats[a.skill] - stats[b.skill]);
      const ready = forecast(armedAt(trained), trained, worn, kit, `Train ${targets.map((t) => t.skill).join(', ')} to ${level}${kit.length ? `, then ${label}` : ''}`, targets, protection, members, undefined, questsDone);
      if (ready) result.push(ready);
    }
  }
  // A bow user's own upgrade, compared like a kit: the bow the Ranged level unlocks (rangedLoadout) and the strongest arrows each bow
  // fires. Bounded: the current bow or that one, with the current arrows, the strongest or the
  // strongest owned; training is compared above. A bow without arrows is compared too, beside the melee stand-in.
  if ((bow || ownBow) && !taken.has('weapon') && !options.uneven) {
    const held = base.equipment!.find(p => p.slot === 'weapon')?.name, quiver = base.equipment!.find(p => p.slot === 'ammo')?.name;
    const unlocked = rangedNeeds(snapshot.player, prices).flatMap(n => n.type === 'item' && shootsOnly(gearPieceByName(n.name)) ? [n.name] : [])[0] ?? held ?? ownBow!;
    for (const name of new Set([(bow ? held : ownBow)!, unlocked])) for (const arrow of new Set([quiver, arrowsFor(name)[0], ownArrows(name, snapshot.player)])) {
      const piece = gearPieceByName(name);
      if (!piece || !arrow || (name === held && arrow === quiver) || !arrowsFor(name).includes(arrow)) continue;
      const worn = wearing(base, [piece]);
      const shooting = { ...worn, equipment: [...worn.equipment!.filter(p => p.slot !== 'ammo'), { id: 0, name: arrow, slot: 'ammo', count: 0 }] };
      const ready = forecast(armed, stats, shooting, [], `${name} + ${arrow}`, [], name === held ? protection : [...protection.filter(p => p.slot !== 'weapon'), piece], members, undefined, questsDone);
      if (ready) result.push(ready);
    }
  }
  // One skill alone can need an absurd level. The ordinary alternative raises the melee skills together, lowest first, in the
  // worn kit and in the kit those levels unlock (the advisor asked again at each searched level).
  if (!current && !options.weapon && melee.length > 1) {
    type Less = { skills: readonly string[]; level: number };
    const goalOf = (skill: string, level: number, less?: Less) => (less?.skills.includes(skill) ? less.level : level);
    const raised = (level: number, less?: Less) => melee.reduce((to, skill) => evenlyTrainedStats(to, [skill], goalOf(skill, level, less), xp), stats);
    const even = (level: number, worn: GearState, kit: readonly GearAction[], less?: Less) => {
      const targets = melee.map(skill => ({ skill, level: goalOf(skill, level, less) })).filter(t => stats[t.skill] < t.level).sort((a, b) => stats[a.skill] - stats[b.skill]);
      return targets.length > (kit.length ? 0 : 1) ? forecast(armedAt(raised(level, less)), raised(level, less), worn, kit,
        `Train ${targets.map(t => t.skill).join(', ')} to ${level}${kit.length ? `, then ${names(kit)}` : ''}`, targets, protection, members, undefined, questsDone) : null;
    };
    const plain = safeTrainingLevel(step, stats, base, melee, xp, members, questsDone);
    // A safe level can still overflow the bag with food (quest items, a spare weapon): then the worn kit's level bounds nothing,
    // and a higher level wins in a stronger kit or the worn one (Perilous Moons in rune and dragon: safe at 85, food fits at 86).
    const plainRow = plain ? even(plain, base, []) : null;
    const unlocked = (level: number, less?: Less, weaponOnly = false) => {
      const kit = fullKit(advice(raised(level, less))).filter(a => !weaponOnly || a.slot === 'weapon');
      if (kit.some(a => a.source.kind === 'ge' && ironman !== false)) return null;
      // Its two-handed weapon can lose where the worn weapon and a shield win: Perilous Moons was planned at 66 (35 h) and won at 61.
      const shielded = fit(kit.filter(a => !a.item.twoHanded));
      return kit.length ? even(level, wearing(base, kit.map(a => a.item)), kit, less) ?? (shielded.length < kit.length ? even(level, wearing(base, shielded.map(a => a.item)), shielded, less) : null)
        : plainRow || weaponOnly ? null : even(level, base, [], less);
    };
    /** The lowest level from `from` below `to` that wins, or null. */
    const lowest = (from: number, to: number, at: (level: number) => EncounterSetup | null) => {
      let best: { level: number; row: EncounterSetup } | null = null;
      while (from < to) {
        const level = Math.floor((from + to) / 2), row = at(level);
        if (row) { to = level; best = { level, row }; } else from = level + 1;
      }
      return best;
    };
    const start = Math.min(...melee.map(skill => stats[skill])) + 1, high = plainRow ? plain! : 99;
    const search = (weaponOnly = false) => {
      const row = unlocked(high, undefined, weaponOnly);
      return row && (lowest(start, high, level => unlocked(level, undefined, weaponOnly)) ?? { level: high, row });
    };
    const found = search();
    if (!options.uneven) for (const row of [plainRow, found?.row]) if (row) result.push(row);
    // The real plan stops a skill earlier and buys less: Perilous Moons was timed for 61 in all three with 628,000 gp of dragon
    // armour, and won at 60/57/57 in the worn rune armour with a new weapon.
    // With `uneven` only these ways are returned, for the shown time: as real plans they made F2P accounts slower.
    if (options.uneven) for (const weaponOnly of [false, true]) {
      const top = weaponOnly ? search(true) : found;
      if (top && weaponOnly) result.push(top.row);
      if (top) for (const skills of UNEVEN.filter(set => set.every(skill => melee.includes(skill)))) {
        const less = lowest(Math.min(...skills.map(skill => stats[skill]!)), top.level, level => unlocked(top.level, { skills, level }, weaponOnly));
        if (less) result.push(less.row);
      }
    }
  }
  // Relevant wearable unlocks: train only the skill the existing advisor says is missing, then re-evaluate that kit.
  for (const lock of options.weapon || options.uneven ? [] : picked.locked) {
    if (lock.missing.length !== 1 || lock.missing[0].kind !== 'skill') continue;
    const missing = lock.missing[0];
    if (!melee.includes(missing.skill)) continue;
    const target = { skill: missing.skill, level: missing.need };
    const raised = trainedCombatStats(stats, target.skill, target.level);
    const found = advice(raised).choices.find(a => a.item.id === lock.item.id);
    const upgraded = found && eligible(found);
    if (!upgraded || (ironman !== false && upgraded.source.kind === 'ge')) continue;
    if (!free([upgraded]).length) continue;
    const ready = forecast(armedAt(raised), raised, wearing(base, [upgraded.item]), [upgraded], `Train ${target.skill} to ${target.level}, then ${lock.item.name}`, [target], protection, members, undefined, questsDone);
    if (ready) result.push(ready);
  }
  // The last plan's way as it was: what its training puts on hides a better piece from the advice, and the plan turned back for good (Below Ice Mountain).
  const now = (t: { skill: string }) => stats[t.skill as keyof PlayerStats] ?? 1;
  const again = options.weapon || options.uneven ? [] : (options.trains ?? []).filter(t => now(t) < t.level).sort((a, b) => now(a) - now(b));
  if (again.length) {
    const raised = again.reduce((to, t) => evenlyTrainedStats(to, [t.skill], t.level, xp), stats), kit = kitOf(advice(raised).planned);
    const ready = forecast(armedAt(raised), raised, wearing(base, kit.map(a => a.item)), kit, `Train ${again.map(t => `${t.skill} to ${t.level}`).join(', ')}${kit.length ? `, then ${names(kit)}` : ''}`, again, protection, members, undefined, questsDone);
    if (ready) result.push({ ...ready, again: true });
  }
  if ([...spareSets.values()].flat().some((a) => a.how !== 'wear')) result.push(...setupsFor(step, snapshot, prices, ironman, { ...options, ownSpares: true }).filter((s) => !s.current));
  const setups = !first.length ? result : result.map(({ current: _current, ...setup }) => {
    const before = first.filter((t) => !setup.targets.some((x) => x.skill === t.skill));
    return { ...setup, label: `${before.map((t) => `Train ${t.skill[0].toUpperCase() + t.skill.slice(1)} to ${t.level}, then `).join('')}${setup.label}`, targets: [...before, ...setup.targets] };
  });
  // Unless owned gear already wins, the other owned weapons are tried as they are: Monkey Madness II trained 14 h for Sulphur blades, and an Arkan blade won at once.
  return !options.uneven && setups.every((s) => s.targets.length || s.kit.some((a) => a.how !== 'wear')) ? [...setups, ...rivals.flatMap((weapon) => setupsFor(step, snapshot, prices, ironman, { ...options, weapon }))] : setups;
}
