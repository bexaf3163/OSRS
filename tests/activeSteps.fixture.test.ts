// What the app sends the plugin on /active-step — for every step and every quick variant. The copy lies in
// runelite-bridge/src/test/resources/active-steps.json: the plugin tests check that it accepts all of it
// (prepare) and that the "What you need" list on the game screen is drawn without overflows — on the real data, not on
// a retelling of the route. This test makes sure the copy does not fall behind the app. To update: npm run fixtures.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allSteps } from '../src/data';
import { estimateStepFights } from '../src/domain/combat/fightEstimate';
import { GAME_SLOT, gearPieceByName } from '../src/domain/combat/gearAdvisor';
import { SPARE_ROWS } from '../src/domain/combat/spares';
import { toInGameTarget } from '../src/domain/guide/inGameTarget';
import { emptyProgress } from '../src/domain/persistence/progress';
import { buildPlayerState } from '../src/domain/player/playerState';
import { trackedTraining } from '../src/domain/training/trackedTraining';
import { withFightNotes } from '../src/domain/quests/fightNotes';

const FILE = new URL('../runelite-bridge/src/test/resources/active-steps.json', import.meta.url);

function fresh(): string {
  const rows: string[] = [];
  for (const s of allSteps) {
    const t = toInGameTarget(s);
    if (t) rows.push(JSON.stringify({ step: s.id, branch: null, target: t }));
    for (const b of s.branches ?? []) {
      if (!b.replacementTarget) continue;
      const bt = toInGameTarget(s, b);
      if (bt) rows.push(JSON.stringify({ step: s.id, branch: b.id, target: bt }));
    }
  }
  // The boss lines with a kit's fights, as the decision sends them: F2P, a spell, and several bosses with prayers.
  const stats = Object.fromEntries(['attack', 'strength', 'defence', 'hitpoints', 'prayer', 'magic', 'ranged'].map((skill) => [skill, 85]));
  const equipment = ['Rune scimitar', 'Rune kiteshield', 'Rune full helm', 'Rune platebody', 'Rune platelegs', 'Amulet of power'].map((name) => {
    const piece = gearPieceByName(name)!;
    return { slot: Object.keys(GAME_SLOT).find((slot) => GAME_SLOT[slot] === piece.slot)!, name, id: piece.id!, count: 1 };
  });
  for (const s of allSteps.filter(({ title }) => ['Vampyre Slayer', 'Contact!', 'A Taste of Hope', 'A Night at the Theatre', 'Dragon Slayer II'].includes(title))) {
    const step = { ...s, itemsRequired: [...(s.itemsRequired ?? []), ...SPARE_ROWS, ...["Black d'hide body", "Black d'hide chaps"].map((nameEn) => ({ nameEn, amount: 1, howToGet: '' }))] };
    const fights = estimateStepFights(step, stats, { equipment, inventory: [], coins: 0, bankCoins: 0 });
    rows.push(JSON.stringify({ step: s.id, branch: 'fights', target: toInGameTarget({ ...withFightNotes(step, fights), itemsRequired: s.itemsRequired }) }));
  }
  // A followed skill: the chosen method's text and its pace in XP.
  const player = buildPlayerState({ mode: 'members', connected: true, stats: { thieving: 50, agility: 60, prayer: 30, hunter: 50, farming: 40 }, progress: emptyProgress(), questsDone: ['Eagles\' Peak', 'Children of the Sun'], gear: null, owned: null });
  for (const skill of ['thieving', 'agility', 'prayer', 'hunter', 'farming'] as const) {
    rows.push(JSON.stringify({ step: skill, branch: 'training', target: toInGameTarget(trackedTraining({ skill, mode: 'fast', target: 70 }, player, 'members')!.step) }));
  }
  // A row per target — so the history shows which step changed.
  return `[\n${rows.join(',\n')}\n]\n`;
}

describe('step targets for the plugin tests', () => {
  it('the copy in runelite-bridge matches what the app sends', () => {
    const now = fresh();
    if (process.env.UPDATE_FIXTURES === '1') writeFileSync(FILE, now);
    const saved = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';
    expect(saved === now, 'runelite-bridge/src/test/resources/active-steps.json is out of date — npm run fixtures').toBe(true);
  });
});
