import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allSteps } from '../src/data';
import { gearData } from '../src/domain/combat/gearAdvisor';

// Items a quest itself hands out or the player gathers on the way: the route never buys them.
const QUEST_GIVEN = new Set(['Ghostspeak amulet', 'Steamforge brew', 'Dwarven stout', 'Goblin potion(3)', "Nuff's certificate", 'Ardrigal', 'Snake weed', 'Volcanic sulphur', 'Dark essence block', 'Seal of Passage', 'Goutweed', "Rat's tail", 'Burnt meat', 'Research package', 'Pet rock', 'Fremennik shield', 'Chewed bones', 'Roe', 'Ghostly hood', 'Ghostly robe (top)', 'Ghostly robe (bottom)', 'Ghostly gloves', 'Ghostly boots', 'Ghostly cloak', 'Blurite ore', 'Stake', 'Karamjan rum',
  'Maze key', "Glarial's pebble", 'Khazard helmet', 'Khazard armour', 'Hangover cure', 'Picture', 'Red vine worm', 'Excalibur', 'Ecto-token',
  'Druid pouch', 'Blisterwood flail', 'Silver sickle (b)', 'Dramen staff', 'Rotten tomato', 'Asgarnian ale', 'Raw karambwanji', 'Phoenix feather', 'Dusty key', 'Pet kitten', 'Bucket of slime', 'Nettle tea', 'Ogre bow', 'Ogre bellows', 'Silverlight', 'Ring of Charos', 'Catspeak amulet', 'Ice gloves', 'Boots of lightness', 'Ice arrows', 'Pigeon cage', 'Trowel', 'Specimen brush', 'Ammo mould', 'Animate rock scroll', 'Rotten apple', 'Black dye', 'Chaos core', 'Brown apron', 'Insect repellent', "Beekeeper's hat", 'Magic insect net',
  // Monkey Madness II buys the talisman on Ape Atoll with its own coins, and King Narnode replaces the book.
  'Monkey talisman', 'Translation book',
  // The mourner set is kept from Mourning's End Part I.
  'Gas mask', 'Mourner top', 'Mourner trousers', 'Mourner gloves', 'Mourner boots', 'Mourner cloak',
  // Freeing Pirate Pete leaves the underwater gear for The Great Brain Robbery.
  'Fishbowl helmet', 'Diving apparatus',
  // Wanted! leaves the Commorb; the dead sea slug lies in the Witchaven dungeon.
  'Commorb', 'Dead sea slug',
  // Rasolo hands out the ring of visibility during Desert Treasure I.
  'Ring of visibility',
  // Forthos Dungeon monsters drop the tattered pages for In Search of Knowledge (fundingMethods.json supply method).
  'Tattered sun page', 'Tattered moon page', 'Tattered temple page',
  // My Arm's Big Adventure: Pollnivneach's kebab seller gives the hot sauce, and the camel trough yields the dung.
  'Red hot sauce', 'Ugthanki dung',
  // Freeing Sir Amik Varze: the vanilla pod grows in the Kharazi Jungle and the dramen branch is cut in the Entrana Dungeon.
  'Vanilla pod', 'Dramen branch',
  // Otto hands out the barbarian rod for Barbarian Fishing.
  'Barbarian rod',
  // Cold War: the cowbells are stolen from a dairy cow during the quest.
  'Cowbells',
  // Monkey Madness I leaves the amulet and Karamjan greegree; Zooknock makes the other greegrees for Freeing King Awowogei.
  "M'speak amulet", 'Karamjan monkey greegree', 'Gorilla greegree', 'Ninja monkey greegree', 'Zombie monkey greegree',
  // Devious Minds: the abyssal walkers drop the large pouch (an item-only money method).
  'Large pouch',
  // A Taste of Hope: Veliaf hands the rod back, and the rod becomes the flail that Sins of the Father turns into the Blisterwood flail.
  'Rod of Ivandis', 'Ivandis flail',
  // Mage Arena II: the Chamber Guardian in the arena bank hands over the god staves.
  'Saradomin staff', 'Guthix staff', 'Zamorak staff',
  // The Path of Glouphrie: the dungeon key and the crystal chime are found or made in the quest.
  'Key (Tree Gnome Village Dungeon)', 'Crystal chime',
  // A New Leaf: Dishop Dennis hands out the seeds and the compost.
  'Compost', 'Rosemary seed']);
// Sold only by the Slayer Equipment shop, never on the exchange: the gate prices them from the shop row in the item data.
const SHOP_ONLY = new Set(['Ice cooler', 'Fishing explosive']);

describe('route gate prices', () => {
  it('every item a route step, a training method or the melee gear advice asks for has a fixed gate price, so the route gate does not stop 25 minutes in', () => {
    const prices = JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices as Record<string, unknown>;
    const kit = (JSON.parse(readFileSync('src/data/authored/trainingMethods.json', 'utf8')) as { methods: { needs?: { type: string; name?: string }[] }[] }).methods
      .flatMap((m) => (m.needs ?? []).filter((n) => n.type === 'item').map((n) => n.name ?? ''));
    // Leather kit is a Ranged style, which melee advice never picks over metal armour.
    const melee = gearData.items.filter((p) => p.tradeable && !p.reqUnverified && !['quest', 'tool', 'leather'].includes(p.kind)).map((p) => p.name);
    const missing = [...new Set([...melee, ...allSteps.flatMap((s) => (s.itemsRequired ?? []).map((i) => i.nameEn)), ...kit])]
      .filter((name) => name !== 'Coins' && !prices[name] && !QUEST_GIVEN.has(name) && !SHOP_ONLY.has(name));
    expect(missing).toEqual([]);
  });
});
