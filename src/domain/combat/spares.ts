// What the bag holds for a boss beside the worn kit: a crossbow, a staff with the runes of the best spell, or dragonhide against magic.
import type { StepItemRequirement } from '../../types';
import { FIGHT_MECHANICS, SPARE_BOW } from '../../data/fightMechanics';
import { canWear } from '../items/gearRequirements';
import type { CombatFoe } from './combatEstimate';
import type { FightEstimate, FightInput } from './fightEstimate';
import { gearPieceByName } from './gearAdvisor';
import { ALL_SPELLS, isCombatSpell, spellHit, STAFFS } from './magicPlan';

/** The Staff of air gives the runes every Strike, Bolt and Blast needs most. */
const STAFF = STAFFS.air.name;
const NAMES = [SPARE_BOW.bow, SPARE_BOW.item, STAFF];
const HIDES = ['Black', 'Red', 'Blue', 'Green'].map((colour) => [`${colour} d'hide body`, `${colour} d'hide chaps`]);
export const HIDE_LEVELS = HIDES.map(([body]) => gearPieceByName(body!)!.req!.ranged!).reverse();
/** Listed in a step to let its fights use them; `withSpares` sets the amounts. */
export const SPARE_ROWS: readonly StepItemRequirement[] = NAMES.map((nameEn) => ({ nameEn, amount: 0, howToGet: '' }));

/** The best dragonhide these levels wear: a Rune platebody has -6 against magic and the Black one 45 (the Wiki's kit for Vanstrom Klause). */
export const hideFor = (levels: Parameters<typeof canWear>[1], quests: ReadonlySet<string> | undefined, holds: (name: string) => boolean): readonly string[] | undefined =>
  HIDES.find((set) => set.every((name) => canWear(gearPieceByName(name)!, levels, quests) && holds(name)));

/** The bag's spares that may hurt this foe: none where the Wiki fixes the way it is fought. */
export function sparesFor(foe: CombatFoe, levels: FightInput['levels'], holds: (name: string) => boolean): Pick<FightInput, 'weapon' | 'spare'>[] {
  const own = FIGHT_MECHANICS[foe.name];
  if (own && (own.ammo || own.bows || own.weapon || own.spell || own.safespot || own.melee || own.bare || own.withstand || own.levelCap)) return [];
  const bow = holds(SPARE_BOW.bow) && holds(SPARE_BOW.item) && canWear(gearPieceByName(SPARE_BOW.bow)!, levels);
  const force = (spell: (typeof ALL_SPELLS)[number]) => { const hit = spellHit(spell, levels.magic ?? 1, 0, foe); return hit ? hit.chance * hit.maxHit : 0; };
  // Of equal spells the one of air, which needs no other element's runes.
  const spell = !holds(STAFF) || own?.immune === 'magic' ? undefined
    : ALL_SPELLS.filter((s) => s.element in STAFFS && isCombatSpell(s) && force(s) > 0).sort((a, b) => force(b) - force(a) || Number(b.element === 'air') - Number(a.element === 'air'))[0];
  return [...(bow ? [{ weapon: null, spare: { ammo: { bow: SPARE_BOW.bow, item: SPARE_BOW.item } } }] : []), ...(spell ? [{ weapon: gearPieceByName(STAFF) ?? null, spare: { spell: spell.name } }] : [])];
}

/** The items with the bolts and runes the fights take from the spares, and without the spares none of them uses. */
export function withSpares(items: readonly StepItemRequirement[], fights: readonly FightEstimate[]): StepItemRequirement[] {
  const once = new Set<string>(), need = new Map<string, number>();
  const add = (name: string, n: number) => need.set(name, (need.get(name) ?? 0) + Math.ceil(n));
  for (const { spare, shots, casts } of fights) {
    spare?.armour?.forEach((name) => once.add(name));
    if (spare?.ammo) { once.add(spare.ammo.bow); add(spare.ammo.item, shots?.high ?? 0); }
    if (spare?.spell) {
      once.add(STAFF);
      for (const [element, qty] of Object.entries(ALL_SPELLS.find((s) => s.name === spare.spell)!.runes)) {
        if (element !== 'air') add(`${element[0].toUpperCase()}${element.slice(1)} rune`, Math.ceil(casts?.high ?? 0) * qty);
      }
    }
  }
  const rows = items.map((item) => ({ ...item, amount: once.has(item.nameEn) ? Math.max(1, Number(item.amount)) : need.has(item.nameEn) ? Number(item.amount) + need.get(item.nameEn)! : item.amount }));
  const added = [...need].filter(([name]) => !items.some((item) => item.nameEn === name)).map(([nameEn, amount]) => ({ nameEn, amount, howToGet: '' }));
  return [...rows.filter((item) => item.amount !== 0 || ![...NAMES, ...HIDES.flat()].includes(item.nameEn)), ...added];
}
