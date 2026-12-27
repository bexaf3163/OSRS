// Typed access to authored/fightMechanics.json: the Wiki's facts about a fight that a plain damage roll does not cover.
import mechanicsJson from './authored/fightMechanics.json';

export interface FightMechanics {
  url: string;
  /** It restores 1 hit point every this many ticks. */
  regenTicks?: number;
  /** Hitpoints the foe heals once in the fight, which the player must also deal (Ennius Tullus heals 120 at 0 and enrages). */
  heals?: number;
  /** Hitpoints the player gets back in the fight beside the spell's own leech (blood spells on the Fragment of Seren's beams). */
  restores?: number;
  /** An item in the inventory that weakens it when the fight starts; its levels come back 1 every restoreTicks. */
  carried?: { item: string; drain: { hitpoints?: number; attack?: number; strength?: number; defence?: number }; restoreTicks: number; maxHitBonus?: number }[];
  /** Items the killing blow needs in the inventory. */
  finisher?: string[];
  /** The weapon the fight must be done with, and what it multiplies the damage dealt by. */
  weapon?: { item: string; damageMultiplier: number; accuracy?: number };
  /** A worn item that strengthens the hits on this foe, counted when the step carries it (Efaritay's aid against vampyres). */
  aid?: { item: string; damage: number; accuracy: number };
  /** Opponents that must be dealt with first (single-way combat). */
  company?: { foe: string; version?: string; /** What the prayer against this one leaves of its attacks; {} is nothing (Dragon Slayer II). */ prayed?: { leaves?: 'magic' | 'ranged'; leftMax?: number; leftShare?: number } }[];
  /** A telegraphed attack after every afterAttacks basic ones: a share of the player's Hitpoints level, up to maxHit. */
  specials?: { label: string; afterAttacks: number; hitpointsShare: number; maxHit: number }[];
  /** Other attacks with no known share: always lands, rolls 0..maxHit; unprotected applies without the named protection worn. */
  attacks?: { label: string; maxHit: number; protection?: string; unprotected?: number }[];
  /** The route fights it from a spot it cannot reach, or behind a `prayer` that blocks all it does (Kolodion, whom only Magic hurts), with this spell: no damage taken, the casts its runes pay for. */
  safespot?: { spell: string };
  /** Where its safespot is, for the card in the game. */
  tip?: string;
  /** The spell is cast by turns with others (the Dagannoth Mother's colours): what the fight line calls them and the mean runes of a cast. */
  turns?: { label: string; runes: Record<string, number> };
  /** Cast with this combat spell in the foe's reach, so it still attacks (Mage Arena II's god spells): the casts the step's runes pay for. */
  spell?: string;
  /** At this distance every attack of the foe is one that this prayer blocks (the Jungle Demon's magic): no damage while it is on. */
  prayer?: {
    name: string;
    level: number;
    distance: string;
    /** The foe's other attacks, which still hit: their defence bonus (Strongbones' melee and Ranged under Protect from Magic). */
    leaves?: 'stab' | 'slash' | 'crush' | 'melee' | 'ranged' | 'magic';
    /** Those other attacks' max hit when the Wiki gives one (Dessous's Magic and Ranged: 5); the foe's own max hit otherwise. */
    leftMax?: number;
    /** The share of its attacks in the style left, when the Wiki gives one (Typhor picks melee or magic at random: 0.5); all of them otherwise. */
    leftShare?: number;
    /** The share of each hit that still lands through the prayer, when it lessens rather than blocks (Vanstrom Klause's
     * magic through Protect from Magic in Sins of the Father: 0.5). */
    cut?: number;
  };
  /** Fought on a trip of its own: the player banks before it, so its food is carried apart from the step's other fights (Desert Treasure I's bosses). A name: the fights of that name share the trip. */
  trip?: boolean | string;
  /** Bag slots left for food on its trip, when its weapon switches take more than the usual 2. */
  room?: number;
  /** Pieces of food the fight leaves for the next ones of its trip (Theatre of Blood bandages). */
  finds?: number;
  /** Every version of the monster is fought in a row, without a break (one shapeshifting opponent). */
  forms?: boolean;
  /** Its forms share one pool of Hitpoints: how many the player takes off in each, by the Wiki's version (the Strange Creature). */
  phases?: Record<string, number>;
  /** The place allows no weapon, armour or runes (Glarial's Tomb): fought bare-handed, whatever is worn. */
  bare?: boolean;
  /** Magic does nothing to it. */
  immune?: 'magic';
  /** Only melee hurts the foe here (Knight Waves Training Ground): a bow has no estimate, so the setup swaps to an owned melee weapon. */
  melee?: boolean;
  /** It lowers every combat level, Hitpoints included, to this before the fight (the Mourner's potion). */
  levelCap?: number;
  /** The place allows no food (Recruitment Drive's test rooms): the fight must be won on Hitpoints alone. */
  noFood?: boolean;
  /** The share of the fight the route's one attack type can hurt it (the Dagannoth Mother takes only the attack her colour names): the rest is waited out under her attacks. */
  hurtShare?: number;
  /** Its basic attack is this series of max hits, and a miss ends the series (the Moons of Peril: 4, 8, 20). */
  chain?: number[];
  /** The fight area's free potion boosts Attack, Strength and Defence by flat + percent% (the moonlight potion); prayers: it also restores prayer, so the best boost prayers stay on; 'Piety' or 'Eagle Eye': the step carries the prayer potions for it and Prayer is trained to its level. With an item it is a bought potion that counts only when the step carries it (Hopespear's Will super combat). */
  boost?: { flat: number; percent: number; prayers?: boolean | 'Piety' | 'Eagle Eye'; item?: string; /** The potion raises only this skill. */ only?: 'strength' | 'ranged' };
  /** The fight ends after this many of its attacks, hit or miss, and it cannot be killed (Vanstrom Klause in Darkness of Hallowvale). */
  withstand?: number;
  /** A second phase of this many Hitpoints whose hits never miss and ignore the prayer (Vanstrom Klause in Sins of the Father). */
  enraged?: number;
  /** The quest kills this many of it one after another (A Soul's Bane's fear reapers, The Fremennik Isles' ice trolls). */
  kills?: number;
  /** The quest fights this Wiki version of it (Between a Rock's avatar at "Level 75"), not the first one. */
  version?: string;
  /** The fight is shot with this bow and ammunition at the Ranged level, whatever weapon is worn: only that arrow hurts the foe (Temple of Ikov's ice arrows), or melee cannot reach it and the quest supplies the bow (Another Slice of H.A.M.). */
  ammo?: { item: string; bow: string };
  /** Fought from a distance, where no melee weapon reaches (the Jungle Demon): the bows that suit, strongest first. The Ranged level picks one as `ammo`. */
  bows?: { item: string; bow: string }[];
  /** Others bring it down to this many Hitpoints and the player finishes it (the 10th squad and the Jungle Demon). */
  finish?: number;
  /** Its great blows are healed at once: this many brew doses to one restore dose, then the levels are full again (the Fragment of Seren: 3). */
  brewsPerRestore?: number;
  /** Worn for this fight in place of the player's own pieces of those slots (dragonhide against Galvek's magic). */
  armour?: readonly string[];
  facts: string[];
}

const data = mechanicsJson as unknown as { potions: Record<string, NonNullable<FightMechanics['boost']>>; spareBow: NonNullable<FightMechanics['ammo']>; prayed: Record<'melee' | 'magic' | 'ranged', string[]>; protections: Record<string, string[]>; foes: Record<string, FightMechanics> };
export const FIGHT_MECHANICS: Readonly<Record<string, FightMechanics>> = data.foes;
/** Potions that raise the melee levels of any fight once they are carried. */
export const POTIONS = data.potions;
/** The prayer that stops all damage of a foe with one attack style: worth it in a hard fight, and never trained for. */
export const PRAYED: ReadonlyMap<string, NonNullable<FightMechanics['prayer']>> = new Map(([['melee', 'Protect from Melee', 43], ['ranged', 'Protect from Missiles', 40], ['magic', 'Protect from Magic', 37]] as const)
  .flatMap(([style, name, level]) => data.prayed[style].map((foe) => [foe, { name, level, distance: `it attacks only with ${style}` }])));
/** A bow worth carrying beside a melee weapon: its bolts take a share of a boss's Hitpoints. */
export const SPARE_BOW = data.spareBow;
/** Worn items that count as a protection, by the hazard's name as the Wiki labels the attack. */
export const PROTECTIONS: Readonly<Record<string, readonly string[]>> = data.protections;
