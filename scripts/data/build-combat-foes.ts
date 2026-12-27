// Builds src/data/generated/combatFoes.json from the OSRS Wiki: what the combat estimate needs of a training opponent, for every version of the article
// (the level 12 and the level 27 Minotaur are separate): hitpoints, levels, the defence bonuses the player's hit is rolled against, and what it does
// back (attack level and bonus, style, max hit, speed, aggression). monsters.json (build-gear) keeps one version per opponent for the gear advisor;
// validate.ts checks the two agree. It needs a network. Run: npm run build-combat-foes. No numbers of our own: only the infobox.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { wikitext } from './wiki.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const OUT = `${root}src/data/generated/combatFoes.json`;

/** The opponents whose fights are estimated, read from the data that names them so new content inherits them: the route
 * steps' foes and threats, the NPCs of the combat training methods, and the trainers' spots (scripts/data/trainers.defs.json). */
const TRAINER_FOES = (JSON.parse(readFileSync(`${root}scripts/data/trainers.defs.json`, 'utf8')) as { spots: { foe: string }[] }).spots.map((s) => s.foe);
const STEPS = JSON.parse(readFileSync(`${root}src/data/authored/steps.json`, 'utf8')) as { title: string; foes?: string[]; threats?: string[] }[];
const QUESTS = new Set(STEPS.map((s) => s.title));
const METHODS = (JSON.parse(readFileSync(`${root}src/data/authored/trainingMethods.json`, 'utf8')) as { methods: { skill: string | string[]; npcNames?: string[] }[] }).methods;
const COMBAT = new Set(['attack', 'strength', 'defence', 'ranged', 'magic']);
const MECHANICS = (JSON.parse(readFileSync(`${root}src/data/authored/fightMechanics.json`, 'utf8')) as { foes: Record<string, { url: string; company?: { foe: string }[] }> }).foes;
/** A foe without a page of its own is a tab of the page its fight rules cite (Mudfoot's Big Adventure's three outlaws). */
const CITED = (name: string) => decodeURIComponent(MECHANICS[name]?.url.split('/w/')[1] ?? '').replace(/_/g, ' ');
/** Opponents a fight's mechanics say come first (fightMechanics.json company): estimated with it, so their numbers are needed too. */
const COMPANY = Object.values(MECHANICS)
  .flatMap((m) => (m.company ?? []).map((c) => c.foe));
/** The Money engine's combat methods (fundingMethods.json): their kills are timed by the same estimate (abyssal walkers for a pouch). */
const FUNDING_FOES = (JSON.parse(readFileSync(`${root}src/data/authored/fundingMethods.json`, 'utf8')) as { methods: { combat?: { foe: string } }[] }).methods
  .flatMap((m) => m.combat ? [m.combat.foe] : []);
/** The monsters of Slayer tasks the Wiki gives no rate, whose kills time the task (slayerRates.ts, build-slayer.ts). */
const SLAYER_FOES = Object.values((JSON.parse(readFileSync(`${root}src/data/generated/slayer.json`, 'utf8')) as { masters: Record<string, { tasks: { foe?: string }[] }> }).masters)
  .flatMap((m) => m.tasks.flatMap((t) => t.foe ?? []));
/** Ensouled heads (processing.defs.json) are raised and killed for Prayer XP. */
const RAISED_FOES = (JSON.parse(readFileSync(`${root}scripts/data/processing.defs.json`, 'utf8')) as { recipes: { reanimate?: { monster: string } }[] }).recipes
  .flatMap((r) => r.reanimate ? [r.reanimate.monster] : []);
const PAGES = [...new Set([...STEPS.flatMap((s) => [...(s.foes ?? []), ...(s.threats ?? [])]),
  ...METHODS.filter((m) => [m.skill].flat().some((s) => COMBAT.has(s))).flatMap((m) => m.npcNames ?? []), ...TRAINER_FOES, ...COMPANY,
  // A fight the route walks past (combat audit S3-02), so no step names it as its foe.
  'Black Knight', ...FUNDING_FOES, ...SLAYER_FOES, ...RAISED_FOES])];


/** The infobox fields as written: "|hitpoints1 = 10". */
function fields(text: string, quest?: string): Map<string, string> {
  // A {{Switch infobox}} tab labelled with the route name's quest holds that quest's monster box (Vanstrom Klause, "Vampyre (Sins of the Father)").
  const tab = quest ? [...text.matchAll(/^\|text\d+[ \t]*=[ \t]*(.*)\n\|item\d+[ \t]*=[ \t]*\n?\{\{Infobox Monster([\s\S]*?)\n\}\}/gm)].find((m) => m[1].includes(`(${quest})`) || [quest, 'Quest'].includes(m[1].trim())) : undefined;
  const box = tab?.[2] ?? /\{\{Infobox Monster([\s\S]*?)\n\}\}/.exec(text)?.[1] ?? '';
  const out = new Map<string, string>();
  // Spaces only, never a line break: an empty field ("|xpbonus = ") must not take the next line as its value.
  // A listed value ("{{plainlist|\n*31 (auto)") is read as its first row.
  for (const m of box.replace(/\{\{plainlist\|\s*\*\s*/gi, '').matchAll(/^\|[ \t]*([a-z0-9 ]+?)[ \t]*=[ \t]*(.*)$/gim)) out.set(m[1].toLowerCase(), m[2].trim());
  return out;
}

const num = (v: string | undefined): number | null => {
  const m = /^[+-]?\d+(?:\.\d+)?/.exec((v ?? '').replace(/,/g, '').trim());
  return m ? Number(m[0]) : null;
};
/** An unknown "?" max hit (Menaphite Akh) is the OSRS Wiki melee formula for an NPC: 0.5 + (Strength + 9) x (strength bonus + 64) / 640. */
const npcMaxHit = (v: string | undefined, str: number | null, bonus: number | null) =>
  v?.trim().startsWith('?') && str !== null && bonus !== null ? Math.floor(0.5 + (str + 9) * (bonus + 64) / 640) : null;
const plain = (v: string | undefined) => (v ?? '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/<[^>]*>/g, '').trim();

/** The max hit the infobox gives this attack style, a double hit added up: 40 for a ranged attacker with "9 (melee), 20x2 (ranged/magic)". */
const styleHit = (v: string | undefined, style: string) => {
  const m = new RegExp(`(\\d+)(?:\\s*[x×]\\s*(\\d))?\\s*\\([^)]*\\b${style}\\b`, 'i').exec(plain(v));
  return m ? Number(m[1]) * Number(m[2] ?? 1) : 0;
};

export interface CombatFoe {
  name: string;
  version?: string;
  combat: number;
  members: boolean;
  hitpoints: number;
  attackLevel: number;
  strengthLevel: number;
  defenceLevel: number;
  magicLevel: number;
  attackBonus: number;
  /** ranged: the standard ranged defence, what arrows roll against (OSRS Wiki, Ranged: "Standard: Arrows…"); absent when the infobox has none. */
  defence: { stab: number; slash: number; crush: number; magic: number; ranged?: number };
  /** Melee type of its attack: crush, slash or stab; anything else (magic, ranged) is written as is. */
  attackStyle: string;
  maxHit: number;
  /** Ticks between its attacks. */
  speedTicks: number;
  aggressive: boolean;
  /** The infobox's experience bonus in percent (Brutus: +100, each point of damage gives twice the combat XP); absent when there is none. */
  xpBonus?: number;
  /** Never dies ("∞" hitpoints): its fights are rated by damage dealt (combatRates endlessRate). */
  endless?: true;
  /** Elemental weakness (OSRS Wiki Elemental weakness): a strike, bolt or blast of this element gets this many percent more magic accuracy and
   * this share of its base max hit added. Absent when the infobox has none. */
  weakness?: { element: string; percent: number };
  /** The infobox's magic attack bonus, for a foe with a magic attack (a prayer may leave only that one); absent when the infobox has none. */
  magicBonus?: number;
}

const foes: CombatFoe[] = [];
const problems: string[] = [];
for (const page of PAGES) {
  // A route name "Foe (Quest)" with no page of its own is that foe under the quest's own fight rules (Hopespear's Will refights the Land of the Goblins priests bare-handed).
  const own = /^(.*) \(([^)]+)\)$/.exec(page);
  const f = fields(await wikitext(page).catch((e) => (own && QUESTS.has(own[2]) ? wikitext(own[1]) : own && CITED(page) ? wikitext(CITED(page)) : Promise.reject(e))), own?.[2]);
  const versions: string[] = [];
  for (let i = 1; f.has(`version${i}`); i++) versions.push(f.get(`version${i}`)!);
  const at = (key: string, i: number) => f.get(`${key}${i + 1}`) ?? f.get(key);
  for (let i = 0; i < Math.max(1, versions.length); i++) {
    const version = versions[i];
    if (version && /unused|beta/i.test(version)) continue;
    // A route name that carries its version ("Pirate (Cabin Fever)", a redirect to Pirate) is that version only.
    const named = /\(([^)]+)\)$/.exec(page)?.[1];
    if (named && versions.includes(named) && version !== named) continue;
    // The Icefiend's infobox says "Magical" for a magic attack.
    // A typeless part is a special attack beside the rolled style (the Moons of Peril list "Typeless, slash"); the max hit stays the total.
    const attackStyle = (plain(at('attack style', i)).toLowerCase().split(/[,\s]+/).find((s) => s && s !== 'typeless') ?? 'typeless').replace(/^magical$/, 'magic');
    // A ranged attacker rolls with its Ranged level and ranged bonus, not its melee ones.
    const shoots = plain(at('attack style', i)).toLowerCase().startsWith('ranged');
    // "∞" hitpoints (the Gemstone Crab): it never dies, so its fights are rated by damage dealt, not kills.
    const endless = plain(at('hitpoints', i)) === '∞';
    const row = {
      // A raised monster has no combat level ("N/A").
      combat: num(at('combat', i)) ?? (at('combat', i)?.trim() === 'N/A' ? 0 : null), hitpoints: endless ? 0 : num(at('hitpoints', i)), attackLevel: num(at(shoots ? 'range' : 'att', i)), strengthLevel: num(at('str', i)),
      defenceLevel: num(at('def', i)), magicLevel: num(at('mage', i)), attackBonus: num(at(shoots ? 'arange' : 'attbns', i)),
      stab: num(at('dstab', i)), slash: num(at('dslash', i)), crush: num(at('dcrush', i)), magic: num(at('dmagic', i)),
      // Porazdir's special attack comes first: "62+ (Special), 43 (Magic)".
      maxHit: num(at('max hit', i)?.replace(/^\d+\+? \(special\),/i, '')) ?? npcMaxHit(at('max hit', i), num(at('str', i)), num(at('strbns', i))),
      // "Varies" (Tolna's heads) counts as the common 4 ticks, faster than the 5 one head states, so damage is not understated.
      speedTicks: num(at('attack speed', i)) ?? (/^\s*varies/i.test(at('attack speed', i) ?? '') ? 4 : null),
    };
    const missing = Object.entries(row).filter(([, v]) => v === null).map(([k]) => k);
    if (missing.length) { problems.push(`${page}${version ? ` (${version})` : ''}: no ${missing.join(', ')}`); continue; }
    const members = /yes/i.test(at('members', i) ?? '');
    // Since the 2024 split the infobox gives dlight/dstandard/dheavy; older articles still have one drange.
    const ranged = num(at('dstandard', i)) ?? num(at('drange', i)), heavy = num(at('dheavy', i));
    const xpBonus = num(at('xpbonus', i));
    const element = plain(at('elementalweaknesstype', i)).toLowerCase(), percent = num(at('elementalweaknesspercent', i));
    const foe: CombatFoe = {
      name: page, ...(version ? { version } : {}), combat: row.combat!, members, hitpoints: row.hitpoints!,
      attackLevel: row.attackLevel!, strengthLevel: row.strengthLevel!, defenceLevel: row.defenceLevel!, magicLevel: row.magicLevel!, attackBonus: row.attackBonus!,
      defence: { stab: row.stab!, slash: row.slash!, crush: row.crush!, magic: row.magic!, ...(ranged !== null ? { ranged } : {}), ...(heavy !== null && heavy !== ranged ? { heavy } : {}) },
      attackStyle, maxHit: Math.max(row.maxHit!, styleHit(at('max hit', i), attackStyle)), speedTicks: row.speedTicks!,
      aggressive: /yes/i.test(at('aggressive', i) ?? ''), ...(endless ? { endless: true as const } : {}),
      ...(xpBonus ? { xpBonus } : {}),
      ...(element && percent ? { weakness: { element, percent } } : {}),
    };
    // Versions that differ only by where they stand ("1", "2"... of the Hill Giant) carry the same numbers: the first is kept.
    const same = (a: CombatFoe) => JSON.stringify({ ...a, version: undefined }) === JSON.stringify({ ...foe, version: undefined });
    const magicBonus = num(at('amagic', i));
    if (/magic/i.test(at('attack style', i) ?? '') && magicBonus !== null) foe.magicBonus = magicBonus;
    if (!foes.some(same)) foes.push(foe);
  }
}
if (problems.length) console.warn(`Skipped:\n  ${problems.join('\n  ')}`);
writeFileSync(OUT, JSON.stringify({
  source: 'OSRS Wiki: Infobox Monster of each article, every version (scripts/data/build-combat-foes.ts)',
  generatedAt: new Date().toISOString().slice(0, 10),
  foes,
}, null, 2) + '\n');
console.log(`Written ${foes.length} versions to ${OUT}: ${foes.map((f) => `${f.name}${f.version ? ` ${f.version}` : ''}`).join(', ')}`);
