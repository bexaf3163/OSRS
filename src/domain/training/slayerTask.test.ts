import { describe, expect, it } from 'vitest';
import { questCatalogue } from '../planning/catalogue';
import { slayerJson } from '../../data';
import { buildPlayerState } from '../player/playerState';
import { ALL_SKILLS } from '../market/tradeRestriction';
import { trackedTraining } from './trackedTraining';

const levels = Object.fromEntries(ALL_SKILLS.map(skill => [skill, 65]));
const step = (task: string | null, quests: string[] = [], area?: string) => trackedTraining({ skill: 'slayer', target: 75, mode: 'fast' } as never, buildPlayerState({
  mode: 'members', connected: true, stats: levels, progress: { levels: {} }, questsDone: ['Priest in Peril', ...quests], position: { x: 3222, y: 3218, plane: 0 },
  owned: { bankSeen: true, complete: true, items: new Map() },
  gear: { equipment: [], inventory: [], coins: 0, bankCoins: 0, ...(task ? { slayer: { task, left: 40, ...(area ? { area } : {}) } } : {}) },
}), 'members')!;

describe('the Slayer task of the game', () => {
  it('leads to the first open place of the task instead of its master', () => {
    expect(step(null).step.inGame?.npcNames).not.toContain('Bloodveld');
    const { step: s, task } = step('Bloodveld');
    expect([task, s.mapLocation?.label, s.inGame?.npcNames]).toEqual(['Slayer task, Bloodveld', 'Stronghold Slayer Cave', ['Bloodveld']]);
    // Konar's tasks count only in her area.
    expect(step('Bloodveld', [], 'Catacombs of Kourend').step.mapLocation?.label).toBe('Catacombs of Kourend');
  });

  it('asks for what the monster cannot be fought without', () => {
    const items = (task: string) => step(task).step.itemsRequired?.map(i => [i.nameEn, i.amount, !!i.equip]);
    expect(items('Aberrant spectres')).toContainEqual(['Nose peg', 1, true]);
    // One bag of salt per rockslug.
    expect(items('Rockslugs')).toContainEqual(['Bag of salt', 40, false]);
  });

  it('opens a place with its quest, and names Turael when none is open', () => {
    expect(step('Fever spiders').step.mapLocation?.label).toBe('Turael, Burthorpe');
    expect(step('Fever spiders', ['Rum Deal']).step.mapLocation?.label).toBe('Braindeath Island');
  });

  it('names quests of the catalogue only', () => {
    const quests = new Set(questCatalogue.map(q => q.id)), tasks = Object.values(slayerJson.tasks) as { places: { quests?: string[] }[] }[];
    expect([...new Set(tasks.flatMap(t => t.places.flatMap(p => p.quests ?? [])))].filter(q => !quests.has(q))).toEqual([]);
  });
});
