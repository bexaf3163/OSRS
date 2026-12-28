import { expect, it } from 'vitest';
import type { Step } from '../../types';
import { stepById } from '../../data';
import type { FightEstimate } from '../combat/fightEstimate';
import { toInGameTarget } from '../guide/inGameTarget';
import { stepNotes, withFightNotes } from './fightNotes';

const fight = (name: string, how: Partial<FightEstimate>) => ({ foe: { name }, seconds: { mid: 240 }, food: { high: 8 }, foodName: 'Shark', worstHit: 20, unmodelled: [], ...how }) as FightEstimate;
const lines = (step: Step) => step.questStages!.stages.flatMap((s) => s.do.map((l) => l.t));

it('the line about a boss names the spell, the bow and the prayer of the chosen kit', () => {
  const contact = withFightNotes(stepById.get('S9-77')!, [fight('Giant Scarab', { spell: 'Fire Blast' })]);
  expect(lines(contact).filter((t) => t.startsWith('Get ready') && t.includes('Fire Blast'))).toEqual([]);
  const kill = contact.questStages!.stages.flatMap((s) => s.do).find((l) => l.t.startsWith('Kill the Giant Scarab'))!;
  expect([kill.t.endsWith("from range. Cast Fire Blast. Safespot: beside Kaleef's body."), kill.s]).toEqual([true, 'Kill the Giant Scarab; relight your lantern if it goes out.']);
  // "Defeat the dagannoth" is the first one; the Mother's line names her own way.
  const horror = lines(withFightNotes(stepById.get('S9-107')!, [fight('Dagannoth (Horror from the Deep)', { spell: 'Earth Bolt' }), fight('Dagannoth Mother', { spell: 'Fire Bolt' })]));
  expect(horror.filter((t) => t.includes('Earth Bolt') && t.includes('Mother'))).toEqual([]);
  expect(horror.some((t) => t.includes('Mother') && t.includes('Cast the bolt spell of her colour.'))).toBe(true);
  // Her line names the protection prayers already.
  const prayed = lines(withFightNotes(stepById.get('S9-77')!, [fight('Giant Scarab', { protect: 'Protect from Missiles', boosts: ['Eagle Eye'] })]));
  expect(prayed.some((t) => t.endsWith('from range. Use Eagle Eye.'))).toBe(true);
  // Galvek only throws a fireball on the dragons' line, and two bosses with different prayers are named.
  const dragons = lines(withFightNotes(stepById.get('S9-160')!, [fight('Brutal red dragon (Dragon Slayer II)', { protect: 'Protect from Magic' }), fight('Galvek', { protect: 'Protect from Missiles' })]));
  expect(dragons.filter((t) => t.includes('Occasionally Galvek') && t.endsWith('Use Protect from Magic.'))).toHaveLength(1);
  const two = lines(withFightNotes(stepById.get('S9-165')!, [fight('The Maiden of Sugadinti', { boosts: ['Piety'], protect: 'Protect from Magic' }), fight('Nylocas Vasilias', { protect: 'Protect from Melee' })]));
  expect(two.find((t) => t.includes('Vasilias'))).toMatch(/The Maiden of Sugadinti: use Protect from Magic \+ Piety\. Nylocas Vasilias: use Protect from Melee\. The Maiden of Sugadinti: Move 3 tiles .* Nylocas Vasilias: Its colour/);
  // A plain melee fight changes nothing.
  const step = stepById.get('S9-77')!;
  expect(lines(withFightNotes(step, [fight('Giant Scarab', {})]))).toEqual(lines(step));
});

it('the game gets the kit of the fight as rows, and the bag marks what it takes', () => {
  const target = toInGameTarget(withFightNotes(stepById.get('S9-77')!, [fight('Giant Scarab', { ammo: { bow: 'Rune crossbow', item: 'Broad bolts' }, protect: 'Protect from Missiles', boosts: ['Eagle Eye'] })]))!;
  const line = target.guide!.stage!.stages.flatMap((s) => s.steps).find((l) => l.f)!;
  expect(line.f).toEqual([{ foe: 'Giant Scarab', wear: ['Rune crossbow', 'Broad bolts'], pray: ['Protect from Missiles', 'Eagle Eye'], about: 'about 4 min, 8 Shark, hits up to 20', tip: "Safespot: beside Kaleef's body." }]);
  expect(line.hl!.item).toEqual(expect.arrayContaining(['Rune crossbow', 'Broad bolts']));
  expect(line.t!.endsWith(line.fn!)).toBe(true);
});

it('a safespot is told first to a bow, last to a sword, and a boss keeps its own note', () => {
  const tip = (how: Partial<FightEstimate>) => withFightNotes(stepById.get('S2-08')!, [fight('Count Draynor', how)]).questStages!.stages.flatMap((s) => s.do).find((l) => l.f)!.f![0]!.tip!;
  expect(tip({ ammo: { bow: 'Rune crossbow', item: 'Broad bolts' } })).toMatch(/^Garlic .*safespot.*Count Draynor, level 34/i);
  expect(tip({})).toMatch(/^Count Draynor, level 34.*safespot/i);
  const maze = withFightNotes(stepById.get('S5-03')!, [fight('Melzar the Mad', {}), fight('Lesser demon', { spell: 'Water Strike' })]).questStages!.stages.flatMap((s) => s.do).flatMap((l) => l.f ?? []);
  expect(maze.map(({ foe, tip: t }) => [foe, t!.slice(0, 20)])).toEqual([['Melzar the Mad', 'Level 43, hits up to'], ['Lesser demon', 'This is a magic figh']]);
  expect(stepNotes(stepById.get('S3-02')!)).toEqual([expect.stringMatching(/^Disguise: Wear the iron chainbody/)]);
    // Jungle Potion's tribesmen poison: the cure is a note in the game and a recommended item in the app.
    const jungle = stepById.get('S7-14')!;
    expect(stepNotes(jungle)[0]).toMatch(/^Take Antipoison\(4\)\. Jungle tribesmen/);
    expect(jungle.itemsRecommended?.at(-1)).toMatchObject({ nameEn: 'Antipoison(4)', wikiItemId: 2446 });
});

it('the game warns to eat on the line of the boss, not through the whole quest', () => {
  const target = toInGameTarget(stepById.get('S9-77')!)!;
  const hits = target.guide!.stage!.stages.flatMap((s) => s.steps).filter((l) => l.mh);
  expect(new Set(hits.map((l) => l.mh))).toEqual(new Set([20]));
  expect(hits.every((l) => l.t!.startsWith('Kill the Giant Scarab'))).toBe(true);
  expect(target.maxHit).toBeUndefined();
});
