// The planned path told as stages: where each one trains and what changes when it starts (a better tool, a new spot, new supplies).
import type { GameMode } from '../../types';
import { nameKey } from '../items/itemKey';
import { AXES, PICKAXES, toolUse } from '../items/toolTiers';
import type { PlayerState } from '../player/playerState';
import { SPELLS, isCombatSpell } from '../combat/magicPlan';
import { toolProgressionJson } from '../../data';

// Free tiers the gathering model cannot rate are not planned: a black pickaxe (no shop, no model) gave its leg the wiki guess instead.
const MODELLED = new Set(Object.values(toolProgressionJson as unknown as Record<string, unknown>).filter(Array.isArray).flat().map((t) => nameKey((t as { tier: string }).tier)));
import type { PathLeg } from './trainingRouter';

export interface Stage {
  leg: PathLeg;
  fromLevel: number;
  toLevel: number;
  /** What is new when this stage starts: the tool tier the level opens, supplies the previous stage did not use. */
  changes: string[];
}

/** Special and cosmetic tiers that are not the next upgrade: a gilded pickaxe works as a rune one, and a crystal one
 * cannot be bought (Song of the Elves and a Gauntlet seed). */
const SIDE_TIER = /^(gilded|3rd age|infernal|crystal) /i;

/** The best axe or pickaxe the level allows (members tiers only on a members account); null for other skills. */
export function toolTierAt(skill: string, level: number, mode: GameMode): string | null {
  const family = skill === 'mining' ? PICKAXES : skill === 'woodcutting' ? AXES : null;
  if (!family) return null;
  let best: string | null = null;
  for (const name of family) {
    const use = toolUse(name);
    if (use && use.level <= level && (mode === 'members' || !use.members) && !SIDE_TIER.test(name) && (use.members || MODELLED.has(nameKey(name)))) best = name;
  }
  return best;
}

const replacedAt = new Map<string, number | null>();
/** The level at which the path plans a better tier than this axe or pickaxe (toolTierAt); null for the last tier of the mode or not a tool. */
export function toolReplacedAt(tool: string, mode: GameMode): number | null {
  const key = `${mode}|${nameKey(tool)}`;
  if (replacedAt.has(key)) return replacedAt.get(key)!;
  const use = toolUse(tool);
  let found: number | null = null;
  for (let level = (use?.level ?? 99) + 1; use && level <= 99 && found === null; level++) {
    if (toolUse(toolTierAt(use.skill, level, mode) ?? '')!.level > use.level) found = level;
  }
  replacedAt.set(key, found); // A fixed table: tiers and their levels never change while the app runs.
  return found;
}

/** The runes of the best combat spell of this level, by name: the spell a later Magic stage plans to buy for. */
function strikeRunesAt(level: number): string[] {
  const spell = SPELLS.filter((sp) => isCombatSpell(sp) && sp.level <= level).sort((x, y) => y.level - x.level)[0];
  return spell ? Object.keys(spell.runes).map((e) => `${e[0].toUpperCase()}${e.slice(1)} rune`) : [];
}

/**
 * A later leg as the plan sees it: the player carries what that stage recommends buying (the tool tier the level opens, the
 * runes of the best combat spell) once it differs from the kit of the current level, unless they already carry it, so the
 * rate matches the advice. Until then the player's own kit stands.
 */
// One item list per bank and kit, so rate caches keyed on it (rateKeyOf) are not rebuilt for every level copy of the state.
const plannedItems = new WeakMap<object, Map<string, NonNullable<PlayerState['owned']>['items']>>();
export function withPlannedKit(state: PlayerState, skill: string, level: number): PlayerState {
  const kitAt = (lv: number): [string, number][] => {
    const tier = toolTierAt(skill, lv, state.mode);
    return tier ? [[tier, 1]] : skill === 'magic' ? strikeRunesAt(lv).map((r) => [r, 1000]) : [];
  };
  const kit = kitAt(level);
  const owned = state.owned ?? { bankSeen: false, items: new Map() };
  const missing = kit.filter(([name]) => (owned.items.get(nameKey(name))?.carried ?? 0) <= 0);
  if (!missing.length) return state;
  let kept = plannedItems.get(owned.items);
  if (!kept) plannedItems.set(owned.items, kept = new Map());
  const key = JSON.stringify(missing);
  let items = kept.get(key);
  if (!items) {
    items = new Map(owned.items);
    for (const [name, count] of missing) items.set(nameKey(name), { name, carried: count, noted: 0 });
    kept.set(key, items);
  }
  return { ...state, owned: { ...owned, items } };
}

const itemNames = (leg: PathLeg): string[] =>
  (leg.needs ?? []).flatMap((n) => (n.type === 'item' && !toolUse(n.name) ? [n.name] : []));

/** Legs that change nothing are joined; a new method, tool tier or supply starts a stage. */
export function stagesOf(path: readonly PathLeg[], skill: string, mode: GameMode): Stage[] {
  const out: Stage[] = [];
  for (const leg of path) {
    const prev = out[out.length - 1];
    const tool = toolTierAt(skill, leg.fromLevel, mode);
    const items = itemNames(leg);
    if (prev) {
      const prevItems = itemNames(prev.leg);
      const changes = [
        ...(tool && tool !== toolTierAt(skill, prev.fromLevel, mode) ? [tool] : []),
        ...items.filter((i) => !prevItems.includes(i)),
      ];
      if (prev.leg.method.id === leg.method.id && !changes.length) {
        prev.toLevel = leg.toLevel;
        continue;
      }
      out.push({ leg, fromLevel: leg.fromLevel, toLevel: leg.toLevel, changes });
    } else {
      out.push({ leg, fromLevel: leg.fromLevel, toLevel: leg.toLevel, changes: [...(tool ? [tool] : []), ...items] });
    }
  }
  return out;
}
