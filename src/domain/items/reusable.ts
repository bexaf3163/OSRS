// Items that a step uses without consuming them: tools, worn gear and style-specific equipment.
import { nameKey } from './itemKey';
import { toolFamilyOf } from './toolTiers';
import { gearJson, styleGearJson as styleJson } from '../../data';

/**
 * Tools and gear: they are not used up, so one is enough for all the steps: the largest
 * quantity per step is taken, not the sum. Everything else (ore, food, quest items) is summed.
 */
export const REUSABLE = new Set([
  'bronze axe', 'bronze pickaxe', 'mithril axe', 'small fishing net', 'fly fishing rod', 'harpoon', 'lobster pot',
  'tinderbox', 'spade', 'hammer', 'knife', 'shears', 'chisel', 'secateurs', 'rake', 'seed dibber', 'pestle and mortar', 'needle', 'saw', 'bullseye lantern', 'ghostspeak amulet', 'dramen staff',
  // Keepsakes and talismans a later stage or quest shows or uses again: the Ring of Charos, the Commorb, the underwater gear,
  // Desert Treasure I's Ring of visibility (Curse of the Empty Lord, Hopespear's Will, The General's Shadow).
  'ring of charos', 'ring of visibility', 'commorb', 'fishbowl helmet', 'diving apparatus', 'elemental talisman', 'mind talisman', 'death talisman',
  // Ogre bellows inflate toads for Skrach Uglogwee and again for Mourning's End Part I.
  'ogre bellows',
  // Family Crest's ice gloves are worn against Fareed (Desert Treasure I) and again against Flambeed (the Culinaromancer); the greegrees serve
  // Freeing King Awowogei and later Ape Atoll trips.
  'ice gloves', "m'speak amulet", 'karamjan monkey greegree', 'gorilla greegree', 'ninja monkey greegree', 'zombie monkey greegree',
  // The catspeak amulet from Icthlarin's Little Helper is worn in Ratcatchers and again in A Tail of Two Cats.
  'catspeak amulet',
  // Brundt's seal of passage from Lunar Diplomacy lets you stay on Lunar Isle again in Dream Mentor.
  'seal of passage',
  'anti-dragon shield', 'rune shortsword', 'rune scimitar', 'adamant scimitar', 'holy symbol',
  // Bows of quest fights (fightMechanics.json ammo) that the gear data does not list.
  'ogre bow', 'yew shortbow',
  // The outfit kept from Mourning's End Part I, worn in Part II and Song of the Elves.
  'gas mask', 'mourner top', 'mourner trousers', 'mourner gloves', 'mourner boots', 'mourner cloak',
]);
/** Anything worn (weapons, armour, amulets) is not used up either: the gear data knows every one of them. */
const WORN = new Set((gearJson as { items: { name: string; slot?: string }[] }).items.filter((p) => p.slot).map((p) => nameKey(p.name)));
// Style-specific equipment uses its existing registry too; ammunition remains consumable.
const STYLE_WORN = new Set([styleJson.magic, styleJson.ranged].flatMap(style => Object.entries(style)
  .flatMap(([slot, options]) => slot === 'ammo' ? [] : options.flatMap(option => option.names.map(nameKey)))));
/** Wearable gear (weapons, armour, amulets; not ammunition): nothing but a hand-in uses it up. */
export function isWornGear(nameEn: string): boolean {
  const k = nameKey(nameEn);
  return WORN.has(k) || STYLE_WORN.has(k);
}
/** One is enough for every step: a tool of any tier, or something worn. */
export function isReusable(nameEn: string): boolean {
  const k = nameKey(nameEn);
  return REUSABLE.has(k) || WORN.has(k) || STYLE_WORN.has(k) || toolFamilyOf(nameEn) !== null;
}
