import { levelOf, type PlayerState } from '../player/playerState';
import { levelForXp, sideXp, xpForLevel } from '../player/xp';

// One copy per state, skill and level, so caches keyed on the state object (withPlannedKit, rateKeyOf) hit across methods and turns.
const levelCopies = new WeakMap<PlayerState, Map<string, PlayerState>>();

/** The same player at another level of one skill: what the path forecasts with. */
export function atLevel(state: PlayerState, skill: string, value: number): PlayerState {
  let kept = levelCopies.get(state);
  if (!kept) levelCopies.set(state, kept = new Map());
  const key = `${skill}|${value}`;
  let out = kept.get(key);
  if (!out) kept.set(key, out = { ...state, levels: { ...state.levels, [skill]: { ...(state.levels[skill] ?? { source: 'profile' }), known: true, value } } } as PlayerState);
  return out;
}

/** A leg's state with the levels the fights so far gave other skills (Slayer raises melee, so its melee cap rises along the way). */
export function withSideLevels(state: PlayerState, start: PlayerState, skill: string, gained: number, bowTask = false): PlayerState {
  let out = state;
  for (const [side, xp] of Object.entries(sideXp(skill, gained, bowTask))) {
    const now = levelOf(start, side);
    const reached = now === undefined ? undefined : levelForXp(xpForLevel(now) + xp);
    if (reached !== undefined && reached > (levelOf(out, side) ?? 0)) out = atLevel(out, side, reached);
  }
  return out;
}
