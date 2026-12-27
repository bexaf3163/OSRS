import { describe, expect, it } from 'vitest';
import { xpData } from '../../data';
import { clampLevel, coherentSkillXp, levelForXp, meleeTargets, sideXp, xpBetween, xpForLevel } from './xp';

describe('experience', () => {
  it('validates exact XP against real level without clamping invalid facts into valid ones', () => {
    expect(coherentSkillXp(82, 1)).toBe(true);
    expect(coherentSkillXp(83, 1)).toBe(false);
    expect(coherentSkillXp(0, 10)).toBe(false);
    expect(coherentSkillXp(200_000_000, 99)).toBe(true);
    for (const value of [-1, 0.5, 200_000_001, NaN, Infinity, '83', null]) expect(coherentSkillXp(value)).toBe(false);
    expect(coherentSkillXp(200_000_000, 126)).toBe(false);
  });
  it('matches the guide table', () => {
    for (const { level, xp } of xpData.points) expect(xpForLevel(level)).toBe(xp);
  });

  it('known OSRS values', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(83);
    expect(xpForLevel(92)).toBe(6_517_253);
    expect(xpForLevel(99)).toBe(13_034_431);
  });

  it('guide example: from 30 to 40 — 23,861 xp', () => {
    expect(xpBetween(30, 40)).toBe(23_861);
  });

  it('reversed order and equal levels — zero', () => {
    expect(xpBetween(40, 30)).toBe(0);
    expect(xpBetween(15, 15)).toBe(0);
  });

  it('level from experience', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(82)).toBe(1);
    expect(levelForXp(83)).toBe(2);
    expect(levelForXp(37_224)).toBe(40);
    expect(levelForXp(37_223)).toBe(39);
    expect(levelForXp(200_000_000)).toBe(99);
  });

  it('levels outside 1–99 are clamped', () => {
    expect(clampLevel(0)).toBe(1);
    expect(clampLevel(150)).toBe(99);
    expect(clampLevel(12.7)).toBe(12);
    expect(clampLevel(Number.NaN)).toBe(1);
  });
});

describe('a combat level target', () => {
  const levels = { attack: 60, strength: 60, defence: 60, hitpoints: 60, prayer: 43, ranged: 1, magic: 1 };
  it('buys the melee levels with the least XP per combat point until the formula reaches it', () => {
    expect(meleeTargets(levels, 85)).toEqual({ attack: 70, strength: 70, defence: 68 });
    expect(meleeTargets(levels, 70)).toEqual({ attack: 60, strength: 60, defence: 60 });
    expect(meleeTargets({ attack: 1, strength: 1, defence: 1, prayer: 1 }, 85)).toEqual({ attack: 75, strength: 75, defence: 72 });
  });
  it('gives nothing when 99 melee levels are not enough', () => {
    expect(meleeTargets(levels, 126)).toBeNull();
    // A Hitpoints level comes from the same melee training: enough of it, and no more than its last level.
    const fresh = { attack: 1, strength: 1, defence: 1, hitpoints: 10, prayer: 1, ranged: 1, magic: 1 };
    const got = meleeTargets(fresh, 0, 50)!, xp = Object.values(got).reduce((n, lv) => n + xpForLevel(lv), 0);
    expect(levelForXp(xpForLevel(10) + Math.floor((xp * 1.33) / 4))).toBe(50);
  });
});

describe('XP a fight gives other skills', () => {
  it('credits Hitpoints for melee and Ranged, and melee plus Hitpoints for Slayer', () => {
    expect(sideXp('strength', 4000)).toEqual({ hitpoints: 1330 });
    expect(sideXp('ranged', 4000)).toEqual({ hitpoints: 1330 });
    expect(sideXp('slayer', 3000)).toEqual({ attack: 4000, strength: 4000, defence: 4000, hitpoints: 3990 });
    expect(sideXp('ranged', 4000, true)).toEqual({ slayer: 1000, hitpoints: 1330 });
    expect(sideXp('slayer', 1000, true)).toEqual({ ranged: 4000, hitpoints: 1330 });
    expect(sideXp('mining', 4000)).toEqual({});
    expect(sideXp('slayer', 0)).toEqual({});
  });
});
