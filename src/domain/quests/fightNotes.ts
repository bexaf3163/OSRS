// How the chosen kit fights each boss, on the quest's own line about it: "Kill the Giant Scarab. Cast Fire Blast."
import type { Step } from '../../types';
import { FIGHT_MECHANICS } from '../../data/fightMechanics';
import type { FightEstimate } from '../combat/fightEstimate';
import { SHORT_MAX, shortLine } from './shortText';

const KILL = /^(kill|defeat|fight|beat|slay)/i, FIGHT = /\b(kill|defeat|fight|beat|slay)/i;

/** What a plain melee fight does not need: the spell, the bow and the prayer, without those the line already names. */
function notesOf({ foe, spell, ammo }: FightEstimate, text: string): string[] {
  const mech = FIGHT_MECHANICS[foe.name], cast = mech?.turns?.label ?? spell, prayer = mech?.prayer?.name;
  return [
    ...(cast && !text.includes(cast) ? [`Cast ${cast}.`] : []),
    ...(ammo && !text.includes(ammo.bow) ? [`Shoot the ${ammo.bow}.`] : []),
    // "Protect from Magic, or Protect from Melee against the vyrewatch" is a sentence of its own on the fight card.
    ...(prayer && !prayer.includes(',') && !/\bpray|protect from/i.test(text) ? [`Use ${prayer}.`] : []),
  ];
}

export function withFightNotes(step: Step, fights: readonly FightEstimate[]): Step {
  const stages = step.questStages?.stages;
  if (!stages) return step;
  const foes = fights.map((fight) => ({ fight, name: fight.foe.name.replace(/ \(.*\)$/, '').toLowerCase() })).sort((a, b) => b.name.length - a.name.length);
  // "Get ready to fight X" gets the hint only when no line of its own says "Kill X".
  const kills = stages.flatMap((stage) => stage.do.map((line) => line.t.toLowerCase())).filter((t) => KILL.test(t));
  const killed = new Set(foes.map((f) => f.name).filter((name) => kills.some((t) => t.includes(name))));
  return { ...step, questStages: { ...step.questStages!, stages: stages.map((stage) => ({ ...stage, do: stage.do.map((line) => {
    const [text, ...dialogue] = line.t.split(' Dialogue:');
    if (!FIGHT.test(text)) return line;
    // The longest name first: "Dagannoth Mother" is not the "Dagannoth" before her.
    let rest = text.toLowerCase();
    const notes = new Set(foes.flatMap(({ fight, name }) => {
      if (!rest.includes(name) || (killed.has(name) && !KILL.test(text))) return [];
      rest = rest.replaceAll(name, '');
      return notesOf(fight, text);
    }));
    if (!notes.size) return line;
    const note = [...notes].join(' '), short = line.s ?? text;
    // When both do not fit the game's row, only the first clause goes before the hint.
    const row = short.length + note.length < SHORT_MAX ? short : `${shortLine(short.split(/[;:]/)[0], Math.max(24, SHORT_MAX - note.length - 2))}.`.replace('….', '…');
    return { ...line, t: [`${text} ${note}`, ...dialogue].join(' Dialogue:'), s: `${row} ${note}` };
  }) })) } };
}
