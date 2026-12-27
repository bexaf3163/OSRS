import { describe, expect, it } from 'vitest';
import { BANKS, bankTiles, banksFor, bankOnRoute, nearestBank } from './banks';

const at = (x: number, y: number, plane = 0) => ({ x, y, plane });
const civitas = at(1700, 3140), ardougne = at(2660, 3300), alKharid = at(3308, 3125);

describe('the banks an account can open', () => {
  it('sends a member to the bank of the town, and a free account to a free one', () => {
    expect(nearestBank(ardougne, { members: true })!.label).toBe('Ardougne south Bank');
    expect(nearestBank(alKharid, { members: true })!.label).toBe('Shantay Pass Bank');
    expect(nearestBank(alKharid, { members: false })!.label).toBe('Al Kharid Bank');
    expect(nearestBank(alKharid, {})!.label).toBe('Al Kharid Bank');
  });

  it('opens a bank behind a quest once the game reports the quest done, in both modes', () => {
    expect(nearestBank(civitas, { members: true, questsDone: ['Children of the Sun'] })!.label).toBe('Fortis west Bank');
    expect(nearestBank(civitas, { members: true, questsDone: null })!.quest).toBeUndefined();
    const corsair = (questsDone: string[]) => banksFor({ members: false, questsDone }).some((b) => b.label === 'Corsair Cove Bank');
    expect([corsair([]), corsair(['The Corsair Curse'])]).toEqual([false, true]);
  });

  it('leaves out banks with another condition: a level, a PvP world, a boat', () => {
    const labels = banksFor({ members: true, questsDone: [] }).map((b) => b.label);
    for (const label of ['Fishing Guild Bank', 'Camelot PvP chest', 'Motherlode Mine chest', 'Port Roberts Bank']) expect(labels).not.toContain(label);
    expect(labels).toEqual(expect.arrayContaining(BANKS.map((b) => b.label)));
    // A deposit box serves no withdrawal.
    expect(labels.filter((label) => /deposit/i.test(label))).toEqual([]);
  });

  it('measures from a cave over the ground above it, with the ladder', () => {
    // Varrock Sewers: the bank above, not the one furthest north.
    const sewers = at(3237, 9858), east = BANKS.find((b) => b.label === 'Varrock East Bank')!;
    expect(nearestBank(sewers, {})!.label).toBe('Varrock East Bank');
    expect(bankTiles(sewers, east)).toBe(bankTiles(at(3237, 3458), east) + 15);
  });

  it('never sends a player on the surface to a separate area such as Zanaris', () => {
    expect(nearestBank(at(2390, 4100), { members: true, questsDone: ['Lost City'] })!.label).not.toBe('Zanaris Bank');
    expect(nearestBank(at(2400, 4450), { members: true, questsDone: ['Lost City'] })!.label).toBe('Zanaris Bank');
  });

  it('takes the bank on the way of a member', () => {
    expect(bankOnRoute(at(2600, 3300), at(2720, 3300), { members: true })!.label).toBe('Ardougne south Bank');
  });
});
