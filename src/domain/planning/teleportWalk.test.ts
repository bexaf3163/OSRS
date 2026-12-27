import { describe, expect, it } from 'vitest';
import { walksAfter, withTeleports, type TeleportInput } from './teleportWalk';

const lumbridge = { x: 3222, y: 3218, plane: 0 };
const varrock = { x: 3212, y: 3424, plane: 0 };
const walk = (from: { x: number; y: number } | null, to: { x: number; y: number }) => {
  if (!from) return null;
  const tiles = Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y));
  return { fast: tiles / 150, typical: tiles / 100, slow: tiles / 50, source: 'test walk' };
};
const runes = [{ id: 563, name: 'Law rune', count: 5 }, { id: 556, name: 'Air rune', count: 20 }, { id: 554, name: 'Fire rune', count: 5 }];
const caster = (magic: number, carried = runes): TeleportInput => ({ levels: { magic }, carried, bankSeen: true, worn: [], standardSpellbook: true, members: false, homeCooldownSec: null });

describe('walking with the teleports the character can cast now', () => {
  it('teleports when the level and runes are there and the landing is closer', () => {
    const leg = withTeleports(walk, caster(25))(lumbridge, varrock)!;
    expect(leg.typical).toBeLessThan(walk(lumbridge, varrock)!.typical);
    expect(leg.source).toContain('Varrock Teleport');
  });

  it('walks when the level or the runes are missing, and with no start stays UNKNOWN', () => {
    expect(withTeleports(walk, caster(24))(lumbridge, varrock)).toEqual(walk(lumbridge, varrock));
    expect(withTeleports(walk, caster(25, []))(lumbridge, varrock)).toEqual(walk(lumbridge, varrock));
    expect(withTeleports(walk, caster(25))(null, varrock)).toBeNull();
  });

  it('counts the networks a quest opens for every later trip', () => {
    const exchange = { x: 3165, y: 3485, plane: 0 }, hunters = { x: 1555, y: 3033, plane: 0 };
    const after = walksAfter(walk, { ...caster(1, []), members: true, questsDone: [] });
    const minutes = (...quests: string[]) => after(new Set(quests))(exchange, hunters)!.typical;
    // By Veos' ship, by the quetzal at Varrock, then by the quetzals of Varlamore.
    expect(minutes()).toBeLessThan(walk(exchange, hunters)!.typical / 2);
    expect(minutes('Children of the Sun')).toBeLessThan(minutes() / 1.5);
    expect(minutes('Children of the Sun', "Twilight's Promise")).toBeLessThan(minutes('Children of the Sun'));
    const draynor = { x: 3093, y: 3245, plane: 0 }, zulAndra = { x: 2150, y: 3070, plane: 0 };
    expect(after(new Set(['Regicide', 'Fairytale II - Cure a Queen (the start only)']))(draynor, zulAndra)!.source).toContain('fairy ring BJS');
  });
});
