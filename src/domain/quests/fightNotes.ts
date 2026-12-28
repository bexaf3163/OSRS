// How the chosen kit fights each boss, on the quest's own line about it: "Kill the Giant Scarab. Cast Fire Blast."
import type { QuestStageLine, StageFight, Step } from '../../types';
import { hazardsOf, PROTECTION } from '../../data';
import { FIGHT_MECHANICS } from '../../data/fightMechanics';
import type { FightEstimate } from '../combat/fightEstimate';
import { shortLine } from './shortText';
import { clipText, hoursText } from '../text/format';
import { stripMd } from '../text/md';

const KILL = /^(kill|defeat|fight|beat|slay|attack)\b/i, FIGHT = /\b(kill|defeat|fight|beat|slay)/i;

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

/** The step's notes about its fight; a label that is a boss's name belongs to that boss. */
const FIGHT_LABELS: ReadonlySet<string> = new Set(['Combat', 'Combat tactics', 'Magic from a safespot', 'Two ways', 'Fallback: safespot']);
/** Notes the game does not repeat: its card lists what is required and what to bring. */
const LISTED: ReadonlySet<string> = new Set(['Requirement', 'Requirements', 'Recommended', 'Rewards', 'Bring', 'Inventory', 'Equipment', 'Feature', 'Why pay', 'Bronze bar', 'Rope', 'Lesser demon', 'Melzar the Mad']);

/** The step's other notes for the Advice tab of the game's card: "Important: ...". */
export function stepNotes(step: Step): string[] {
  const fields = (step.fields ?? []).filter(({ label }) => !FIGHT_LABELS.has(label) && !LISTED.has(label));
  return [step.warning, ...hazardsOf(step).map(([kind, why]) => `Take ${PROTECTION[kind].nameEn}. ${why}`), ...fields.map(({ label, text }) => (label === 'Notes' ? text : `${label}: ${text}`)), step.proTip].flatMap((note) => (note ? [clipText(stripMd(note), 480)] : [])).slice(0, 8);
}

/** What each boss does, from the Wiki; the name leads where one text covers several. A safespot is no use to a sword. */
const tipsOf = (fights: readonly FightEstimate[]): string[] => [...new Set(fights.map((e) => e.foe.name))].flatMap((name, _i, names) => {
  const tip = FIGHT_MECHANICS[name]?.tip, far = fights.some((e) => e.foe.name === name && (e.ammo || e.spell));
  return tip && (far || !tip.startsWith('Safespot')) ? [names.length > 1 ? `${name.replace(/ \(.*\)$/, '')}: ${tip}` : tip] : [];
});

/** The same fights for the game's card, which marks what is worn and which prayer is on. Bosses fought with one kit share their rows. */
function stageFights(step: Step, fights: readonly FightEstimate[]): StageFight[] {
  const kits = new Map<string, { kit: Omit<StageFight, 'foe' | 'about'>; of: FightEstimate[] }>();
  for (const e of fights) {
    const cast = FIGHT_MECHANICS[e.foe.name]?.turns?.label ?? e.spell;
    const wear = [...(e.ammo ? [e.ammo.bow, e.ammo.item] : []), ...(e.spare?.spell ? ['Staff of air'] : []), ...(e.spare?.armour ?? [])];
    const pray = [...(e.protect ? [e.protect.replace(/,$/, '')] : []), ...(e.boosts ?? [])];
    const kit = { ...(wear.length ? { wear } : {}), ...(cast ? { cast } : {}), ...(pray.length ? { pray } : {}) }, key = JSON.stringify(kit);
    kits.set(key, { kit, of: [...(kits.get(key)?.of ?? []), e] });
  }
  const fields = step.fields ?? [], general = fields.filter(({ label }) => FIGHT_LABELS.has(label));
  return [...kits.values()].map(({ kit, of }) => {
    const names = [...new Set(of.map((e) => e.foe.name.replace(/ \(.*\)$/, '')))], sum = (n: (e: FightEstimate) => number) => of.reduce((total, e) => total + Math.max(0, n(e)), 0);
    const food = sum((e) => e.food.high), hit = Math.max(...of.map((e) => e.worstHit));
    const about = [`about ${hoursText(sum((e) => e.seconds.mid) / 3600)}`, ...(food ? [`${food} ${of[0]!.foodName}`] : []), ...(hit ? [`hits up to ${hit}`] : [])];
    const own = fields.filter(({ label }) => names.includes(label)), notes = own.length ? own : general, said = notes.map(({ text }) => text);
    // A bow or a spell uses the safespot, so it is told first.
    const spot = step.safespot && !own.length && !notes.some(({ label }) => label.includes('safespot')) ? [step.safespot] : [];
    const tip = stripMd([...(kit.wear || kit.cast ? [...spot, ...said] : [...said, ...spot]), ...tipsOf(of)].join(' '));
    return { foe: names.length > 2 ? `${names.length} fights` : names.join(' and '), ...kit, ...(tip ? { tip: clipText(tip, 480) } : {}), ...(of.some((e) => e.unmodelled.length || e.cannot) ? {} : { about: about.join(', ') }) };
  });
}

/** Which of these foes each quest line is about: the line that kills one, or the line that prepares for it when no line does. */
export function foesByLine(step: Step, names: readonly string[]): (line: QuestStageLine) => string[] {
  const foes = [...new Set(names)].map((name) => ({ name, short: name.replace(/ \(.*\)$/, '').toLowerCase() })).sort((a, b) => b.short.length - a.short.length);
  const lines = (step.questStages?.stages ?? []).flatMap((stage) => stage.do), told = new Map<QuestStageLine, string[]>();
  const textOf = (line: QuestStageLine) => line.t.split(' Dialogue:')[0]!.toLowerCase();
  const sentences = (text: string, what: RegExp) => text.split(/(?<=[.;]) /).filter((sentence) => what.test(sentence)).join(' ');
  const killed = new Set(foes.map((f) => f.short).filter((short) => lines.some((line) => KILL.test(textOf(line)) && textOf(line).includes(short))));
  for (const line of lines) {
    const text = textOf(line), kill = KILL.test(text);
    if (!FIGHT.test(text)) continue;
    // The longest name first: "Dagannoth Mother" is not the "Dagannoth" before her.
    const named = (rest: string) => foes.flatMap(({ name, short }) => {
      if (!rest.includes(short) || (killed.has(short) && !kill)) return [];
      rest = rest.replaceAll(short, '');
      return [name];
    });
    // "Kill the 3 dragons. Galvek will shoot a fireball" is about the dragons.
    const fought = named(sentences(text, FIGHT));
    told.set(line, fought.length ? fought : named(text));
  }
  // "Defeat Ranis", "Kill the blue and green dragons": the words only this foe has. A fight no line names has its line in the data.
  const words = (short: string) => short.split(/[^a-z']+/).filter((word) => word.length > 2 && word !== 'the');
  for (const { name, short } of foes.filter((foe) => ![...told.values()].flat().includes(foe.name))) {
    const own = words(short).filter((word) => !foes.some((other) => other.short !== short && words(other.short).includes(word)));
    const about = (what: RegExp) => lines.filter((line) => own.some((word) => new RegExp(`\\b${word}s?\\b`).test(sentences(textOf(line), what))));
    const through = step.questStages?.encounters?.find((encounter) => encounter.foe === name)?.throughLine;
    const found = [about(KILL), lines.filter((line) => through && line.k === through), about(FIGHT)].find((list) => list.length) ?? [];
    for (const line of found) told.set(line, [...(told.get(line) ?? []), name]);
  }
  return (line) => told.get(line) ?? [];
}

export function withFightNotes(step: Step, fights: readonly FightEstimate[]): Step {
  const stages = step.questStages?.stages;
  if (!stages) return step;
  const about = foesByLine(step, fights.map((fight) => fight.foe.name));
  return { ...step, questStages: { ...step.questStages!, stages: stages.map((stage) => ({ ...stage, do: stage.do.map((line) => {
    const [text, ...dialogue] = line.t.split(' Dialogue:'), foes = about(line);
    const fought = fights.filter((fight) => foes.includes(fight.foe.name)), f = stageFights(step, fought);
    if (!f.length) return line;
    // The game marks what this fight takes from the bag.
    const wear = [...new Set(f.flatMap((x) => x.wear ?? []))], marked = { ...line, f, ...(wear.length ? { hl: { ...line.hl, item: [...new Set([...(line.hl?.item ?? []), ...wear])] } } : {}) };
    const own = fought.map((fight) => ({ name: fight.foe.name.replace(/ \(.*\)$/, ''), notes: notesOf(fight, text) }));
    const shared = [...new Set(own.flatMap(({ notes }) => notes))].filter((note) => own.every(({ notes }) => notes.includes(note)));
    const each = new Set(own.flatMap(({ name, notes }) => {
      const rest = notes.filter((note) => !shared.includes(note)).join(' ');
      return rest ? [`${name}: ${rest[0]!.toLowerCase()}${rest.slice(1)}`] : [];
    }));
    const kit = [...shared, ...each], fits = (fn: string) => fn && line.t.length + fn.length <= 490;
    // The plugin refuses a line over 500 characters (TargetGuide.MAX_WHERE): 6 bosses keep only their rows.
    const fn = [[...kit, ...tipsOf(fought)].join(' '), kit.join(' ')].find(fits);
    if (!fn) return marked;
    return { ...marked, fn, t: [`${text!.replace(/[^.!?]$/, '$&.')} ${fn}`, ...dialogue].join(' Dialogue:'), s: line.s ?? shortLine(text!) };
  }) })) } };
}
