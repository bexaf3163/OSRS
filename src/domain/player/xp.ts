// The standard OSRS XP formula. check-data compares it with the "How much XP is needed per level" table in src/data/xp.json.

/** Levels by skill name; undefined means unknown. */
export type Levels = Readonly<Record<string, number | undefined>>;

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 99;

const table: number[] = [0, 0];
for (let level = 2, points = 0; level <= MAX_LEVEL; level++) {
  points += Math.floor(level - 1 + 300 * 2 ** ((level - 1) / 7));
  table[level] = Math.floor(points / 4);
}

export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return MIN_LEVEL;
  return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.floor(level)));
}

/** The XP at which a level begins. */
export function xpForLevel(level: number): number {
  return table[clampLevel(level)];
}

/** A live exact XP value must also fit its independently reported real level. */
export function coherentSkillXp(xp: unknown, level?: number): xp is number {
  return typeof xp === 'number' && Number.isSafeInteger(xp) && xp >= 0 && xp <= 200_000_000
    && (level === undefined || (Number.isInteger(level) && level >= MIN_LEVEL && level <= MAX_LEVEL
      && xp >= xpForLevel(level) && (level === MAX_LEVEL || xp < xpForLevel(level + 1))));
}

/** The game's exact XP per skill where it fits the reported level: plans count from it, not from the level's first XP. */
export function exactXpOf(xp: Readonly<Record<string, number>> | null | undefined, levelOf: (skill: string) => number | undefined): Record<string, number> {
  return Object.fromEntries(Object.entries(xp ?? {}).filter(([skill, value]) => levelOf(skill) !== undefined && coherentSkillXp(value, levelOf(skill))));
}

/** How much XP from the start of level `from` to the start of level `to`. */
export function xpBetween(from: number, to: number): number {
  return Math.max(0, xpForLevel(to) - xpForLevel(from));
}

/** The level by the amount of XP. */
export function levelForXp(xp: number): number {
  let level = MIN_LEVEL;
  while (level < MAX_LEVEL && table[level + 1] <= xp) level++;
  return level;
}

/** The combat level by the game's formula; null means Attack, Strength or Defence is unknown. */
export function combatLevel(l: Levels): number | null {
  const { attack, strength, defence } = l;
  if (attack === undefined || strength === undefined || defence === undefined) return null;
  const hp = l.hitpoints ?? 10;
  const base = 0.25 * (defence + hp + Math.floor((l.prayer ?? 1) / 2));
  const melee = 0.325 * (attack + strength);
  const ranged = 0.325 * Math.floor(1.5 * (l.ranged ?? 1));
  const magic = 0.325 * Math.floor(1.5 * (l.magic ?? 1));
  return Math.floor(base + Math.max(melee, ranged, magic));
}

const MELEE_WEIGHT: Readonly<Record<string, number>> = { attack: 0.325, strength: 0.325, defence: 0.25 };

/** Attack, Strength and Defence levels that bring the combat level to `target`, each step buying the level with the least XP per combat point;
 * Hitpoints grows passively by 1.33 XP per 4 melee XP (OSRS Wiki /Hitpoints, as the gate counts it). Null when a level is unknown or 99s are not enough.
 * A Hitpoints level a quest asks for is reached the same way: nothing trains Hitpoints alone. */
export function meleeTargets(l: Levels, target: number, hitpoints = 0): Record<string, number> | null {
  const raised: Record<string, number> = {};
  for (const skill of Object.keys(MELEE_WEIGHT)) {
    const level = l[skill];
    if (level === undefined) return null;
    raised[skill] = level;
  }
  const hpXp = xpForLevel(l.hitpoints ?? 10);
  const cost = (s: string) => xpBetween(raised[s], raised[s] + 1) / MELEE_WEIGHT[s];
  let gained = 0;
  for (;;) {
    const hp = levelForXp(hpXp + Math.floor(gained * 1.33 / 4));
    const cb = combatLevel({ ...l, ...raised, hitpoints: hp });
    if (cb === null) return null;
    if (cb >= target && hp >= hitpoints) return raised;
    const open = Object.keys(raised).filter(s => raised[s] < MAX_LEVEL);
    if (!open.length) return null;
    const pick = open.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    gained += xpBetween(raised[pick], raised[pick] + 1);
    raised[pick]++;
  }
}

/** XP a fight gives besides the trained skill (OSRS Wiki /Combat): a melee or Ranged style gets 4 XP a damage and Hitpoints 1.33.
 * Slayer XP is the damage dealt on task, so it also brings 4 melee XP a point, split as the Controlled style splits it (1.33 each
 * to Attack, Strength and Defence), and 1.33 Hitpoints.
 * Tasks killed with a bow (TrainingMethod.task) give Ranged and Slayer XP together.
 */
export function sideXp(skill: string, gained: number, bowTask = false): Record<string, number> {
  if (!(gained > 0)) return {};
  if (bowTask) return skill === 'slayer' ? { ranged: gained * 4, hitpoints: gained * 1.33 } : { slayer: gained / 4, hitpoints: gained * 1.33 / 4 };
  if (skill === 'slayer') return { attack: gained * 4 / 3, strength: gained * 4 / 3, defence: gained * 4 / 3, hitpoints: gained * 1.33 };
  return ['attack', 'strength', 'defence', 'ranged'].includes(skill) ? { hitpoints: gained * 1.33 / 4 } : {};
}
