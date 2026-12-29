// What to click in the open window of a transport or a craft, as a text for the plugin's Puzzle.java (plugin 2.324.0 and later).
import { TRANSPORT } from './network';

const W = TRANSPORT.windows;
const click = (button: string | undefined) => (button ? [`v${button}=1 > ${button}`] : []);
const rules = (lines: readonly string[]) => (lines.length ? `rules ${lines.join('; ')}` : undefined);

/** The dials of a fairy ring by their variables: the letters in the order of their values. */
const DIALS = ['ADCB', 'ILKJ', 'PSRQ'];

/** A code in the travel log takes one click, once the player has been there. Otherwise the dials turn one after another. */
export function ringWindow(code: string): string | undefined {
  const at = DIALS.map((dial, i) => dial.indexOf(code[i] ?? ' '));
  if (at.includes(-1)) return undefined;
  const row = `381.${12 + 2 * ('ABCD'.indexOf(code[0]!) * 16 + 'IJKL'.indexOf(code[1]!) * 4 + 'PQRS'.indexOf(code[2]!))}`;
  const wrong = at.map((value, i) => `b${3985 + i}!${value}`), log = W.ringLog[code];
  return rules([
    ...(log ? wrong.map((dial) => `b${log}=1 v${row}=1 ${dial} > ${row}`) : []),
    ...wrong.map((dial, i) => `v398.${19 + 2 * i}=1 ${dial} > 398.${19 + 2 * i}`),
    ...click('398.26'),
  ]);
}

export const gliderWindow = (station: string | undefined) => rules(click(W.gliders[station ?? '']));
/** First the canoe to make, then the station on the river map. */
export const canoeWindow = (type: string, to: string) => rules([...click(W.canoeTypes[type]), ...click(W.canoe[to])]);
/** The row with this name in a list of places: spirit trees, ships, quetzals, the options of a ring or necklace. */
export const listWindow = (to: string) => `text ${W.lists} ${W.names[to] ?? to}`;
/** The answers that lead to a trip of a boat or a person, menu after menu. */
export const talkWindow = (id: string) => (W.talk[id] ? `text 219.1 ${W.talk[id].join('|')}` : undefined);
/** One of these products or spells in the "make" window, the anvil, gold and silver jewellery or the spellbook. */
export const makeWindow = (names: string) => rules(click(W.tanner[names])) ?? `make 270.14,312.0,446.0,6.4,218.3 ${names}`;
/** The minigame's row in the open list, else the spell in the book. The rat pits ask for the town after it. */
export const minigameWindow = (game: string, town: string) => `text 951.4,219.1,218.3 ${game}${game === 'Rat Pits' ? `|${town}` : ''}|Minigame Teleport`;
export const spellWindow = (spell: string) => `text 218.3 ${spell}`;
