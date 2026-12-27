// How the chosen kit fights each boss, on the quest's own line about it: "Kill the Giant Scarab. Cast Fire Blast."
import type { Step } from '../../types';
import { FIGHT_MECHANICS } from '../../data/fightMechanics';
import type { FightEstimate } from '../combat/fightEstimate';
import { SHORT_MAX, shortLine } from './shortText';

const KILL = /^(kill|defeat|fight|beat|slay)/i, FIGHT = /\b(kill|defeat|fight|beat|slay)/i;

/** What a plain melee fight does not need: the spell, the bow and the prayer, without those the line already names. */
function notesOf({ foe, spell, ammo, protect: prayer, boosts = [] }: FightEstimate, text: string): string[] {
  const cast = FIGHT_MECHANICS[foe.name]?.turns?.label ?? spell;
  // "Protect from Magic, or Protect from Melee against the vyrewatch" is a sentence of its own on the fight card.
  const prayers = [...(prayer && !prayer.includes(',') && !/\bpray|protect from/i.test(text) ? [prayer] : []), ...boosts.filter((name) => !text.includes(name))];
  return [
    ...(cast && !text.includes(cast) ? [`Cast ${cast}.`] : []),
    ...(ammo && !text.includes(ammo.bow) ? [`Shoot the ${ammo.bow}.`] : []),
    ...(prayers.length ? [`Use ${prayers.join(' + ')}.`] : []),
  ];
}

/** Which of these foes a quest line is about: the line that kills one, or the line that prepares for it when no line does. */
export function foesByLine(step: Step, names: readonly string[]): (line: string) => string[] {
  const foes = names.map((name) => ({ name, short: name.replace(/ \(.*\)$/, '').toLowerCase() })).sort((a, b) => b.short.length - a.short.length);
  const kills = (step.questStages?.stages ?? []).flatMap((stage) => stage.do.map((line) => line.t.toLowerCase())).filter((t) => KILL.test(t));
  const killed = new Set(foes.map((f) => f.short).filter((short) => kills.some((t) => t.includes(short))));
  return (line) => {
    let rest = line.split(' Dialogue:')[0].toLowerCase();
    if (!FIGHT.test(rest)) return [];
    const kill = KILL.test(rest);
    // The longest name first: "Dagannoth Mother" is not the "Dagannoth" before her.
    return foes.flatMap(({ name, short }) => {
      if (!rest.includes(short) || (killed.has(short) && !kill)) return [];
      rest = rest.replaceAll(short, '');
      return [name];
    });
  };
}

export function withFightNotes(step: Step, fights: readonly FightEstimate[]): Step {
  const stages = step.questStages?.stages;
  if (!stages) return step;
  const about = foesByLine(step, fights.map((fight) => fight.foe.name));
  return { ...step, questStages: { ...step.questStages!, stages: stages.map((stage) => ({ ...stage, do: stage.do.map((line) => {
    const [text, ...dialogue] = line.t.split(' Dialogue:'), foes = about(line.t);
    const notes = new Set(fights.filter((fight) => foes.includes(fight.foe.name)).flatMap((fight) => notesOf(fight, text)));
    if (!notes.size) return line;
    const note = [...notes].join(' '), short = line.s ?? text;
    // When both do not fit the game's row, only the first clause goes before the hint.
    const row = short.length + note.length < SHORT_MAX ? short : `${shortLine(short.split(/[;:]/)[0], Math.max(24, SHORT_MAX - note.length - 2))}.`.replace('….', '…');
    return { ...line, t: [`${text} ${note}`, ...dialogue].join(' Dialogue:'), s: `${row} ${note}` };
  }) })) } };
}
