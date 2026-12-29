// The ways to travel as data: the hand-written transport.json and transportNet.json, built from the OSRS Wiki, with their types.

import { transportJson, transportNetJson as netJson } from '../../data';
import type { RuneStaff } from './castingStaff';

export interface Point { x: number; y: number; plane: number }
export interface Teleport {
  id: string;
  kind: 'home' | 'spell' | 'item' | 'minigame';
  name: string;
  magic?: number;
  runes?: Record<string, number>;
  items?: string[];
  dest: Point & { label: string };
  cooldownMin?: number;
  /** How long the cast itself takes, in seconds (the wiki's upper bound): counted against the saving. Absent means it is short or not known. */
  castSeconds?: number;
  /** A charged item (the Chronicle): what charges it, how many charges one gives, the most it holds. */
  charges?: { item: string; perItem: number; max: number; note?: string };
  note?: string;
  /** The Members quest that teaches the spell. */
  quest?: string;
  /** The levels that open a minigame's teleport, and what the app cannot read about it. */
  levels?: Readonly<Record<string, number>>;
  check?: string;
}
/** A teleport item (a ring, a necklace, a quest reward): its names, the most charges first, and where it lands. */
export interface TeleportItem { id: string; names: string[]; traded: boolean; /** A free account can use it too. */ free?: true; /** Never runs out, and its names are versions. Otherwise they run from the most charges to one. */ endless?: true; dests: (Point & StopCondition & { label: string })[] }

export interface CanoeStation { id: string; name: string; x: number; y: number; plane: number; wakaOnly?: boolean; /** The station attendant (River Dougne). */ npc?: string }

/**
 * A node of a network that goes from node to node (spirit trees, gnome gliders). quest / departQuest / check are what must be true to arrive or to leave
 * from it; the game's completed-quest list answers the first two, a check is something the game does not tell (shown as "not checked").
 */
export interface NetNode {
  id: string; name: string; x: number; y: number; plane: number;
  /** The person to talk to (a glider captain). */
  npc?: string;
  /** Needed to use this node at all. */
  quest?: string;
  /** Needed only to leave from this node. */
  departQuest?: string;
  check?: string;
  /** A one-way destination: nothing leaves from it (the crashed glider at Lemanto Andra). */
  arriveOnly?: boolean;
  /** A walk the straight line does not see (the Gnome Maze), in tiles. */
  extraTiles?: number;
  note?: string;
}
export interface SpiritTreeNet { quest: string; overheadSeconds: number; trees: NetNode[]; note?: string }
/** Gliders fly from the hub to every station and from every station to the hub only: a trip between two outer stations is two flights. */
export interface GliderNet { quest: string; hub: string; overheadSeconds: number; stations: NetNode[]; note?: string }
/** The Cowbell amulet: one item name for two states, told apart by the item id the game reports (empty or charged). */
export interface CowbellWay {
  item: string; emptyId: number; chargedId: number; chargeWith: string; maxCharges: number; castSeconds: number; maxWilderness: number;
  dest: Point & { label: string }; note?: string;
}
export interface CanoeType { name: string; level: number; stops: number }

/** A ferry or a boat from pier to pier. needs: what the wiki says must be true first (a quest started), listed as "not checked" because the app cannot read it. */
export interface Boat { id: string; name: string; from: Point & { label: string }; to: Point & { label: string }; cost: number; note?: string; needs?: string[]; /** The Members quest that opens it. */ quest?: string; members?: true; /** Finished quests that show its `needs` are met. */ proof?: string[] }

/**
 * A teleport that exists once, from a person: walk to them, talk, arrive. Whether the player already used it is not in the game's data, so it is a
 * possible way ("maybe"), and it is dropped once the route step that uses it is closed (TravelInput.oneTimeUsed).
 */
export interface OneTimeWay {
  id: string;
  name: string;
  at: Point & { label: string };
  dest: Point & { label: string };
  /** The route step that is the use of it: closed means used. */
  usedAfter: string;
  /** What must be true, in a few words (it is "not checked": the app cannot read it). */
  needs: string;
  note?: string;
}

/** Seconds of a boat ride with its menu. */
export const BOAT_SECONDS = 8;
export const TRANSPORT = transportJson as unknown as {
  checked: string;
  teleports: Teleport[];
  /** One free spell to a minigame of choice (members), once every 20 minutes: https://oldschool.runescape.wiki/w/Minigame_Teleport.
   * Ferox Enclave is left out, because the way from there leads through the Wilderness. */
  minigames: Teleport[];
  oneTime?: OneTimeWay[];
  /** Networks a route step opens, by the step that opens them (done, not skipped): data, so a new network or a moved milestone needs no code. */
  unlocks?: Record<string, { afterStep: string; /** Or one of these quests, finished. */ quests?: string[]; note?: string }>;
  boats: Boat[];
  staves: { list: RuneStaff[] };
  canoe: { stations: CanoeStation[]; types: CanoeType[]; axes: string[] };
  /** The River Dougne canoes (members): the same canoe types as the River Lum, stations in river order. */
  dougne?: { members: boolean; stations: CanoeStation[]; note?: string };
  spiritTrees?: SpiritTreeNet;
  gliders?: GliderNet;
  cowbell?: CowbellWay;
  /** Buttons of the travel windows (windows.ts). */
  windows: Record<'gliders' | 'canoeTypes' | 'canoe' | 'names' | 'tanner', Record<string, string>> & { lists: string; ringLog: Record<string, number>; talk: Record<string, string[]> };
};

/** What a stop needs: a completed quest, and a first visit to its land, which any of the `proof` quests shows. Only a note: the player checks it. */
export interface StopCondition { note?: string; quest?: string; proof?: string[] }
export interface FairyRing extends StopCondition { code: string; x: number; y: number; place: string; underground: boolean }
export interface CharterPort extends StopCondition { id: string; name: string; x: number; y: number }
export interface Tablet { id: string; item: string; spell: string }

/** Fairy rings, charter ports with the fare table and the teleport tablets: generated from the wiki by scripts/data/build-transport-net.ts. */
/** The generated networks, with the teleport items of diaries, quests and scrolls (transport.json, `items`): https://oldschool.runescape.wiki/w/Teleportation_items */
export const NET = { ...netJson, items: [...netJson.items, ...transportJson.items] } as unknown as {
  checked: string;
  fairyRings: FairyRing[];
  charter: { ports: CharterPort[]; fares: (number | null)[][] };
  tablets: Tablet[];
  spells: Teleport[];
  items: TeleportItem[];
  quetzals: SpiritTreeNet;
};

/** Every spell and book: a members' one is left out on a known free-to-play account, where it is noise and not "not yet". */
export const TELEPORTS: readonly Teleport[] = [...TRANSPORT.teleports, ...NET.spells, ...TRANSPORT.minigames];
