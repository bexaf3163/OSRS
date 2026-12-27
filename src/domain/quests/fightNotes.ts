// How the chosen kit fights each boss, on the quest's own line about it: "Kill the Giant Scarab. Cast Fire Blast."
import type { Step } from '../../types';
import { FIGHT_MECHANICS } from '../../data/fightMechanics';
import type { FightEstimate } from '../combat/fightEstimate';
import { SHORT_MAX, shortLine } from './shortText';

const KILL = /^(kill|defeat|fight|beat|slay)/i, FIGHT = /\b(kill|defeat|fight|beat|slay)/i;

/** What a plain melee fight does not need: the spell, the bow and the prayer, without those the line already names. */
function notesOf({ foe, spell, ammo, protect: prayer, boosts = [], spare }: FightEstimate, text: string): string[] {
  const cast = FIGHT_MECHANICS[foe.name]?.turns?.label ?? spell;
  // "Protect from Magic, or Protect from Melee against the vyrewatch" is a sentence of its own on the fight card.
  const prayers = [...(prayer && !prayer.includes(',') && !/\bpray|protect from/i.test(text) ? [prayer] : []), ...boosts.filter((name) => !text.includes(name))];
  return [
    ...(cast && !text.includes(cast) ? [`Cast ${cast}.`] : []),
    ...(ammo && !text.includes(ammo.bow) ? [`Shoot the ${ammo.bow}.`] : []),
    ...(spare?.armour ? [`Wear ${spare.armour[0]!.replace(' body', '')}.`] : []),
    ...(prayers.length ? [`Use ${prayers.join(' + ')}.`] : []),
  ];
}

/** Which of these foes a quest line is about: the line that kills one, or the line that prepares for it when no line does. */
export function foesByLine(step: Step, names: readonly string[]): (line: string) => string[] {
  const foes = names.map((name) => ({ name, short: name.replace(/ \(.*\)$/, '').toLowerCase() })).sort((a, b) => b.short.length - a.short.length);
  const kills = (step.questStages?.stages ?? []).flatMap((stage) => stage.do.map((line) => line.t.toLowerCase())).filter((t) => KILL.test(t));
  const killed = new Set(foes.map((f) => f.short).filter((short) => kills.some((t) => t.includes(short))));
  return (line) => {
    const text = line.split(' Dialogue:')[0]!.toLowerCase(), kill = KILL.test(text);
    if (!FIGHT.test(text)) return [];
    // The longest name first: "Dagannoth Mother" is not the "Dagannoth" before her.
    const named = (rest: string) => foes.flatMap(({ name, short }) => {
      if (!rest.includes(short) || (killed.has(short) && !kill)) return [];
      rest = rest.replaceAll(short, '');
      return [name];
    });
    // "Kill the 3 dragons. Galvek will shoot a fireball" is about the dragons.
    const fought = named(text.split(/(?<=[.;]) /).filter((sentence) => FIGHT.test(sentence)).join(' '));
    return fought.length ? fought : named(text);
  };
}

export function withFightNotes(step: Step, fights: readonly FightEstimate[]): Step {
  const stages = step.questStages?.stages;
  if (!stages) return step;
  const about = foesByLine(step, fights.map((fight) => fight.foe.name));
  return { ...step, questStages: { ...step.questStages!, stages: stages.map((stage) => ({ ...stage, do: stage.do.map((line) => {
    const [text, ...dialogue] = line.t.split(' Dialogue:'), foes = about(line.t);
    const own = fights.filter((fight) => foes.includes(fight.foe.name)).map((fight) => ({ name: fight.foe.name.replace(/ \(.*\)$/, ''), notes: notesOf(fight, text) }));
    const shared = [...new Set(own.flatMap(({ notes }) => notes))].filter((note) => own.every(({ notes }) => notes.includes(note)));
    const each = new Set(own.flatMap(({ name, notes }) => {
      const rest = notes.filter((note) => !shared.includes(note)).join(' ');
      return rest ? [`${name}: ${rest[0]!.toLowerCase()}${rest.slice(1)}`] : [];
    }));
    if (!shared.length && !each.size) return line;
    const note = shared.join(' '), short = line.s ?? text, stop = (sentence: string) => sentence.replace(/[^.!?]$/, '$&.');
    // When both do not fit the game's row, only the first clause goes before the hint.
    const row = !note ? short : `${short.length + note.length < SHORT_MAX ? stop(short) : `${shortLine(short.split(/[;:]/)[0]!, Math.max(24, SHORT_MAX - note.length - 2))}.`.replace('….', '…')} ${note}`;
    return { ...line, t: [`${stop(text)} ${[...shared, ...each].join(' ')}`, ...dialogue].join(' Dialogue:'), s: row };
  }) })) } };
}
