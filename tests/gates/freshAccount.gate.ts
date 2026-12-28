// Route gate: a fresh F2P account played turn by turn through the one planner. Each turn the decided action is applied as the game
// would answer it (earn coins, buy, equip, withdraw, gather, train to the target, do the quest step and take its rewards), and the next
// decision is made from the new state. It fails when the planner stops at a check (VERIFY or MANUAL_WAIT) or does not finish the 24 F2P
// quests. Run: npm run gate:f2p (about ten minutes; not part of npm test).
// Fixed inputs keep it repeatable: the GE prices of tests/fixtures/gePrices.json, earning at a cowhide rate. The
// game is simplified: training reaches its target at once (melee adds its Hitpoints XP), purchases land in the bag, rewards come with
// the last step, and an item a later step takes "from step X" is in the bag after X. Turns whose remaining time is UNKNOWN are known debt:
// the gate fails when they rise above UNKNOWN_TIME_DEBT; lower it as it shrinks, never raise it.
import { expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { allSteps, itemById, rangedGearJson, stepById, stepsFor } from '../../src/data';
import { cursorFromValues, questVars, type QuestInstruction } from '../../src/domain/quests/questCursor';
import { worldRoutingJson } from '../../src/data/worldRouting';
import { FOODS } from '../../src/data/threats';
import { buildPlayerState, type PlayerState, type WorldPoint } from '../../src/domain/player/playerState';
import { toolFamilyOf } from '../../src/domain/items/toolTiers';
import { emptyProgress } from '../../src/domain/persistence/progress';
import { questCatalogue, questPrerequisites } from '../../src/domain/planning/catalogue';
import type { CommittedDecision, DecisionScope, Minutes, PlanningSnapshot } from '../../src/domain/planning/contracts';
import { runtimeDecision, type RuntimePlanInput } from '../../src/domain/planning/runtime';
import { combatPersonaliser } from '../../src/domain/economy/funding/combatAdapter';
import { gatherPersonaliser } from '../../src/domain/economy/funding/gatherAdapter';
import { processPersonaliser } from '../../src/domain/economy/funding/processAdapter';
import type { EvalContext } from '../../src/domain/economy/funding/evaluate';
import { bestEarnRate, earnAction, earnTarget, gatherTime, herbRunRate, productSaleRate, richerEarn, trainingEarnRate, type EarnRate } from '../../src/domain/planning/earn';
import { herbRun } from '../../src/domain/training/cropRuns';
import { netCoinsPerHour } from '../../src/domain/training/trainingGoal';
import { personalize, trainingMethods } from '../../src/domain/training/trainingRouter';
import { GAME_SLOT, gearData, gearPieceByName } from '../../src/domain/combat/gearAdvisor';
import { canWear } from '../../src/domain/items/gearRequirements';
import { nameKey } from '../../src/domain/items/itemKey';
import { combatLevel, levelForXp, sideXp, xpForLevel } from '../../src/domain/player/xp';
import { isReusable } from '../../src/domain/items/reusable';
import { ctxOf, fakePrices, fakeSnap } from '../funding/helpers';
import type { GameMode, Step } from '../../src/types';
import { createPriceService } from '../../src/services/pricesApi';
import { buildPriceView } from '../../src/domain/market/quotes';
import { SKILL_NAMES } from '../../src/domain/training/skillTrack';
import { scopeCheck } from '../../src/domain/training/methodRates';
import { placeRoutes } from '../../src/domain/travel/entrances';
import { walkingMap } from '../../src/domain/travel/worldRouting';
import { travelInputOf } from '../../src/domain/travel/travelInput';
import { withGrave } from '../../src/domain/travel/grave';
import { slayerJson } from '../../src/data';
import { RING_QUESTS } from '../../src/domain/travel/openNet';
import { withTeleports } from '../../src/domain/planning/teleportWalk';
import { createWalkingCosts } from '../../src/domain/planning/trip';

// TRAINING_SCOPE_VERIFY=N recomputes every Nth training forecast reused across states and fails on any difference (CI checks a sample).
scopeCheck.every = Number(process.env.TRAINING_SCOPE_VERIFY) || 0;

const stepOf = new Map(allSteps.map(s => [s.id, s]));
const fixture = JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')) as { prices: Record<string, { buy: number; sell: number }> };
// LIVE=1 takes today's exchange prices through the app's own price view: saved prices go by name and hid six wrong item numbers.
const exchange = createPriceService(url => fetch(url, { headers: { 'User-Agent': 'osrs-path-planner/1.0' } }));
const prices = process.env.LIVE
  ? buildPriceView({ board: await exchange.getQuoteBoard({ volumes: true }), mapping: await exchange.getMapping(), baked: new Map(), now: Date.now() })
  : fakePrices(fixture.prices);
// Everything the route, the gear table and the foods name, for the item spelling.
const f2pItems = (JSON.parse(readFileSync('src/data/generated/f2p-items.json', 'utf8')) as { nameEn: string }[]).map(i => i.nameEn);
const namesOf = (steps: Step[]) => {
  const named = steps.flatMap(s => [...(s.itemsRequired ?? []), ...(s.itemsRecommended ?? [])].flatMap(i => [i.nameEn, ...(i.anyOf ?? [])]));
  return [...new Set([...named, ...named.flatMap(n => toolFamilyOf(n) ?? []), ...gearData.items.map(p => p.name), ...f2pItems, ...FOODS.map(f => f.name), ...recipeItems])];
};
// Training recipes buy and make their own items (Herblore potions for The Dig Site), with their tools (moulds, a glassblowing pipe).
const recipeItems = (Object.values(JSON.parse(readFileSync('src/data/generated/processing.json', 'utf8')).recipes) as { inputs: { name: string }[]; output: { name: string } | null; tools?: string[] }[])
  .flatMap(r => [...r.inputs.map(i => i.name), ...(r.output ? [r.output.name] : []), ...(r.tools ?? [])])
  // A training method's own kit (a barbarian rod, a binding necklace).
  .concat((JSON.parse(readFileSync('src/data/authored/trainingMethods.json', 'utf8')).methods as { needs?: { type: string; name?: string; anyOf?: string[] }[] }[])
    .flatMap(m => (m.needs ?? []).flatMap(n => (n.type === 'item' && n.name ? [n.name, ...n.anyOf ?? []] : []))));
const rate = { methodId: 'cowhides', title: 'Collect cowhides', netPerHour: { fast: 25_000, typical: 18_000, slow: 12_000 } };
// The app's own route search and prices. Straight lines hid until 2.292.0 that the app had no time for most Members places.
const surface = await walkingMap(worldRoutingJson), scope: DecisionScope = { characterId: 'Gate', mode: 'f2p', gameSessionId: 'gate', snapshotRevision: 1 };
const tile = (p: WorldPoint) => `${p.x},${p.y},${p.plane}`;
const places = new Map<string, WorldPoint>(allSteps.flatMap(s => s.mapLocation ? [[tile(s.mapLocation), s.mapLocation]] : []));
const legs = new Map<string, Minutes | null>();
let searchMs = 0; // The app searches in a worker, so this is not decision time.
const walk = (from: WorldPoint | null, to: WorldPoint): Minutes | null => {
  if (!from) return null;
  const key = `${tile(from)}>${tile(to)}`;
  if (!legs.has(key)) {
    const started = performance.now();
    places.set(tile(to), to);
    const targets = [...places.values()], cost = createWalkingCosts(scope, [{ scope, from, targets, routes: placeRoutes(surface, from, targets) }]);
    for (const target of targets) legs.set(`${tile(from)}>${tile(target)}`, cost(from, target));
    searchMs += performance.now() - started;
  }
  return legs.get(key)!;
};
const F2P_SKILLS = ['attack', 'strength', 'defence', 'hitpoints', 'ranged', 'prayer', 'magic', 'cooking', 'woodcutting', 'fletching', 'fishing',
  'firemaking', 'crafting', 'smithing', 'mining', 'runecraft'];
// The Members cap grows with the route: 166 quests take about 1,320 turns (2.201.0).
const MAX_TURNS: Record<GameMode, number> = { f2p: 300, members: 2000 };
const UNKNOWN_TIME_DEBT = 0;
// A fresh Members account finishes every quest; the turns whose remaining time is unknown are known debt. Lower it as it
// shrinks, never raise it.
const MEMBERS_UNKNOWN_TIME_DEBT = 0;
// The app runs this decision on every game update. CI fails when a run's median or slowest-5% decision gets about twice as slow as
// on 2026-11-22 (CI, per part: F2P 72/337 ms, Members at most 1,303/4,541 ms); local runs only print the times, as parallel parts
// share the CPU. Raise a budget only with the owner's agreement. The owner raised the Members median to 2,800 ms on 2026-12-06, as part 2
// sat at 2,200-2,670 ms on CI and failed on runner noise alone. On 2026-12-17 the owner raised the Members p95 to 12,000 ms, as part 1's cold
// opening turns sat at 9,069-10,607 ms on CI with unchanged local times.
const DECISION_BUDGET_MS: Record<GameMode, { p50: number; p95: number }> = { f2p: { p50: 150, p95: 700 }, members: { p50: 3_600, p95: 14_000 } };
const withinBudget = (mode: GameMode, ms: { p50: number; p95: number }) => {
  if (!process.env.CI) return;
  expect(ms.p50, `${mode} median decision time (ms)`).toBeLessThanOrEqual(DECISION_BUDGET_MS[mode].p50);
  expect(ms.p95, `${mode} slowest-5% decision time (ms)`).toBeLessThanOrEqual(DECISION_BUDGET_MS[mode].p95);
};
// GATE_SEGMENT=k/n replays part k of the Members route from the checkpoint saved before it, so CI runs the parts in parallel; without
// it the whole route is replayed from a fresh account. GATE_CHECKPOINTS=n on a whole Members run saves the n-1 checkpoints that split
// its time evenly (rerun it when quest steps change).
const CHECKPOINTS = 'tests/fixtures/membersGateCheckpoints.json';
interface Checkpoint {
  turn: number; done: number; xp: Record<string, number>; bag: [string, number][]; bank: [string, number][]; worn: string[]; quiver?: number; coins: number;
  position: { x: number; y: number; plane: number }; quests: Record<string, { state: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED'; stepId?: string; cursor?: QuestInstruction }>;
  /** Minutes left on each started step that waits (the farming contract's crop). */
  timers?: Record<string, number>;
  /** Minutes until the herbs of the last herb run have grown. */
  herbIn?: number;
}

/** An account that did not start fresh: levels (1, Hitpoints 10 where absent), coins and gear. */
interface Start { name: string; levels: Record<string, number>; coins: number; worn: string[]; bag: [string, number][]; bank?: [string, number][]; quests?: Checkpoint['quests']; position?: Checkpoint['position']; /** Everything carried lies in a grave. */ died?: boolean; /** The plan is to train Slayer with this task, until the training starts. */ slayer?: string }

// One fresh account played through the route of a mode; it stops at the first check and returns what is left.
function play(mode: GameMode, start?: Start) {
  const steps = stepsFor(mode), NAMES = namesOf(steps), SKILLS: readonly string[] = mode === 'members' ? SKILL_NAMES : F2P_SKILLS;
  const [part, parts] = mode === 'members' && process.env.GATE_SEGMENT ? process.env.GATE_SEGMENT.split('/').map(Number) : [1, 1];
  const saved: Checkpoint[] = parts > 1 ? JSON.parse(readFileSync(CHECKPOINTS, 'utf8')) : [];
  if (saved.length !== parts - 1) throw new Error(`${CHECKPOINTS} has ${saved.length} checkpoints, GATE_SEGMENT needs ${parts - 1}`);
  const from: Checkpoint | undefined = start ? { turn: 0, done: 0, bank: [], position: { x: 3222, y: 3218, plane: 0 }, quests: {}, ...start,
    xp: Object.fromEntries(SKILLS.map(s => [s, xpForLevel(start.levels[s] ?? (s === 'hitpoints' ? 10 : 1))])) } : saved[part - 2],
    stopAt = part < parts ? saved[part - 1].done : Infinity;
  const writeParts = mode === 'members' && parts === 1 ? Number(process.env.GATE_CHECKPOINTS) || 0 : 0, snaps: { t: number; done: number; cp: string }[] = [];
  let blocked: string | undefined;
  const xp: Record<string, number> = from ? { ...from.xp } : Object.fromEntries(SKILLS.map(s => [s, s === 'hitpoints' ? xpForLevel(10) : 0]));
  const bag = new Map<string, number>(from?.bag), bank = new Map<string, number>(from?.bank), worn: string[] = [...from?.worn ?? []];
  // Items are kept under the route's spelling, as the planner matches names without case ("Seal of passage" from a flow).
  const spelling = new Map(NAMES.map(n => [nameKey(n), n]));
  const add = (given: string, n: number) => { const name = spelling.get(nameKey(given)) ?? given; bag.set(name, Math.max(0, (bag.get(name) ?? 0) + n)); };
  // Arrows go into the quiver as one stack; in the weapon slot they took the bow off, and an archer swapped the two for ever.
  const isAmmo = (name: string) => /\b(arrow|bolts)\b/i.test(name);
  let quiver = from?.quiver ?? 1;
  // A quest amulet the gear data lacks (the Ghostspeak amulet) is still worn on the neck, never in the weapon slot; vambraces have a slot in the ranged data only.
  const slotOf = (name: string) => { const slot = gearPieceByName(name)?.slot ?? rangedGearJson.items.find((g) => nameKey(g.name) === nameKey(name))?.slot; return slot && slot !== 'ammo' ? Object.keys(GAME_SLOT).find((game) => GAME_SLOT[game] === slot)! : isAmmo(name) ? 'ammo' : /amulet|necklace/i.test(name) ? 'amulet' : 'weapon'; };
  // As in the game, a two-handed weapon and a shield take each other off (the Sulphur blades for the Naguas).
  const clash = (a: string, b: string) => {
    const slots = [slotOf(a), slotOf(b)];
    return slots[0] === slots[1] || (slots.includes('weapon') && slots.includes('shield') && [a, b].some(n => gearPieceByName(n)?.twoHanded));
  };
  const equip = (name: string) => {
    for (let i = worn.length - 1; i >= 0; i--) if (clash(worn[i], name)) { add(worn[i], isAmmo(worn[i]) ? quiver : 1); worn.splice(i, 1); }
    const count = isAmmo(name) ? quiver = Math.max(1, bag.get(name) ?? 0) : 1;
    add(name, -count);
    worn.push(name);
  };
  let died = !!start?.died && bag.size + worn.length > 0;
  let coins = from?.coins ?? 0, position = from?.position ?? { x: 3222, y: 3218, plane: 0 }, previous: CommittedDecision | undefined, unknownTime = 0, walked = 0, turn = from?.turn ?? 0, routeMinutes = 0;
  // Route minute at which each started waiting step is ready.
  const timers: Record<string, number> = { ...from?.timers };
  let herbReadyAt = from?.herbIn ?? 0;
  const waits = () => Object.fromEntries(Object.entries(timers).map(([id, at]) => [id, at - routeMinutes]));
  // A quest added after the checkpoint was saved has not been started there.
  const quests: Checkpoint['quests'] = { ...Object.fromEntries(questCatalogue.filter(q => mode === 'members' || !q.members)
    .map(q => [q.id, { state: 'NOT_STARTED' as const }])), ...(from ? structuredClone(from.quests) : {}) };
  const log: string[] = [], decisionMs: number[] = [];
  // As in the app, an account earns with the best method the Money ranking allows at its levels and quests, or the richest training method that pays.
  const rates = new Map<string, EarnRate | null>();
  const supplyOf = (levels: Record<string, number>, done: string[]) => {
    const { cash: _c, mode: _m, target: _t, needItems: _n, ...supply } = ctxOf({ prices, snap: fakeSnap({ levels: { ...levels, combat: combatLevel(levels) ?? 3 }, members: mode === 'members', 
      // As the plugin reports them: a quest not done is known to be open, so its methods stay locked.
      questPoints: questCatalogue.filter(q => done.includes(q.id)).reduce((n, q) => n + (q.rewards.questPoints ?? 0), 0),
      quests: Object.fromEntries(questCatalogue.map(q => [q.id, done.includes(q.id) ? 'DONE' : 'NOT_DONE'])) }) });
    return supply;
  };
  const ranked = (levels: Record<string, number>, done: string[], cash: number, player: PlayerState, short: number) => {
    const key = `${JSON.stringify(levels)}|${worn.join(',')}|${done.join(',')}|${Math.floor(cash / 1000)}|${earnTarget(short)}`;
    // The character's own pace, as in the app: without gear every kill had the pace of level 40 with an Adamant scimitar.
    const gear = { equipment: worn.map(n => ({ id: gearPieceByName(n)?.id ?? 1, name: n, slot: slotOf(n), count: 1 })), inventory: [], coins: cash, bankCoins: 0 };
    const combat = combatPersonaliser({ stats: levels, xp: null, gear, state: player, fights: [], train: null }, prices), gathering = gatherPersonaliser(player), process = processPersonaliser(player);
    const personalise: NonNullable<EvalContext['personalise']> = (m, tool) => combat(m) ?? gathering(m, tool) ?? process(m);
    if (!rates.has(key)) rates.set(key, richerEarn(bestEarnRate({ ...supplyOf(levels, done), personalise }, cash, earnTarget(short)), trainingEarnRate(player, { prices })));
    return rates.get(key) ?? rate;
  };
  // As in the app (decisionContext.tsx), an item no shop or exchange sells is gathered by the Money engine's supply mode (the large pouch).
  const gathered = new Map<string, Minutes | null>();
  const gatherFor = (levels: Record<string, number>, done: string[], cash: number) => (name: string, count: number, goalId: string | undefined, train: (skill: string, level: number) => Minutes | null) => {
    const key = `${name}:${count}:${goalId}|${JSON.stringify(levels)}|${done.join(',')}|${Math.floor(cash / 1000)}`;
    if (!gathered.has(key)) gathered.set(key, gatherTime(supplyOf(levels, done), new Map([[name, count]]), cash, train, goalId));
    return gathered.get(key)!;
  };
  // GATE_MAX_TURNS cuts a run short for profiling; the run then fails its quest count.
  for (; turn < (Number(process.env.GATE_MAX_TURNS) || MAX_TURNS[mode]); turn++) {
    const stats = Object.fromEntries(SKILLS.map(s => [s, Math.max(1, levelForXp(xp[s]))]));
    const done = Object.entries(quests).filter(([, q]) => q.state === 'COMPLETED').map(([id]) => id);
    if (done.length >= stopAt) break;
    if (writeParts) snaps.push({ t: Date.now(), done: done.length, cp: JSON.stringify({ turn, done: done.length, xp, bag: [...bag], bank: [...bank], worn, quiver, coins, position, quests, timers: waits(), herbIn: Math.max(0, herbReadyAt - routeMinutes) }) });
    // As the plugin reports it: worn items count as carried.
    const held = { bankSeen: true, complete: true as const, items: new Map([...new Set([...bag.keys(), ...bank.keys(), ...worn])].map(n => [n.toLowerCase(), { name: n, carried: died ? 0 : (bag.get(n) ?? 0) + (worn.includes(n) ? isAmmo(n) ? quiver : 1 : 0), bank: bank.get(n) ?? 0, noted: 0 }])) };
    const equipment = worn.map(n => ({ id: gearPieceByName(n)?.id ?? 1, name: n, slot: slotOf(n), count: isAmmo(n) ? quiver : 1 }));
    const inventory = [...bag].filter(([, c]) => c > 0).map(([name, count]) => ({ id: 1, name, count }));
    const slayer = start?.slayer ? { slayer: { task: start.slayer, left: 40 } } : {};
    const { gear, owned } = died
      ? withGrave({ equipment: [], inventory: [], coins, bankCoins: 0, grave: { at: { x: 2848, y: 9640, plane: 0 }, since: 1, items: [...equipment, ...inventory] } }, held, 0)
      : { gear: { equipment, inventory, coins, bankCoins: 0, ...slayer }, owned: held };
    const player = buildPlayerState({ mode, connected: true, player: 'Gate', stats, progress: emptyProgress(), questsDone: done, owned, gear, position });
    const qp = questCatalogue.filter(q => done.includes(q.id)).reduce((s, q) => s + (q.rewards.questPoints ?? 0), 0);
    const snapshot = { scope: { characterId: 'Gate', mode, gameSessionId: 'gate', snapshotRevision: turn + 1 }, player, combat: { stats, gear },
      bankRead: { kind: 'current' }, xp: Object.fromEntries(SKILLS.map(s => [s, { known: true, value: xp[s], source: 'game' }])),
      manual: { 'Shield of Arrav:partner': true, "Heroes' Quest:partner": true }, questPoints: { known: true, value: qp, source: 'game' },
      cursors: Object.fromEntries(Object.values(quests).flatMap(({ cursor }) => (cursor ? [[cursor.stepId, cursor]] : []))),
      quests: Object.fromEntries(Object.entries(quests).map(([id, q]) => [id, { ...q, source: 'game' }])) } as unknown as PlanningSnapshot;
    // A herb run pays when its herbs have grown (the gate's clock) and the coins buy its seeds.
    const herbs = () => (mode === 'members' && routeMinutes >= herbReadyAt ? herbRun(stats.farming, new Set(done), prices) : null);
    // Only the missing coins are earned, as in the app (decisionContext.tsx).
    const earn: RuntimePlanInput['earn'] = (step, gp, budget, goalId) => {
      const short = Math.max(0, gp - (budget.liquid.amount ?? 0));
      return earnAction(snapshot, step, goalId, short,
        richerEarn(richerEarn(ranked(stats, done, coins, player, short), productSaleRate(player, step, short, { prices })), herbRunRate(herbs(), short, coins)), undefined,
        (cash) => ranked(stats, done, cash, { ...player, coins: { bag: { known: true, value: cash, source: 'game' }, bank: { known: true, value: 0, source: 'game' } } }, short));
    };
    // The ways this account has open: rings, trees, gliders, ships, quetzals and the teleports in its bag.
    const { from: _from, to: _to, ...teleports } = travelInputOf({ from: position, to: position, levels: stats, stats, gear, owned, mode, questsDone: done, spellbook: 0, fairyRings: RING_QUESTS.some(q => done.includes(q)) });
    const started = performance.now(), searched = searchMs;
    const d = runtimeDecision({ snapshot, intent: start?.slayer ? { kind: 'training', training: { skill: 'slayer', mode: 'fast', target: 81 } } : { kind: 'auto' }, previous, progress: emptyProgress(), prices, steps,
      detail: id => itemById.get(id), ironman: false, earn, walk, teleports, gather: gatherFor(stats, done, coins), waits: waits() });
    decisionMs.push(performance.now() - started - (searchMs - searched));
    if (!d) break;
    previous = d;
    const a = d.activeAction;
    if (!d.estimatedRemaining) unknownTime++;
    // Route clock: the typical minutes of every planned action so far (from this part's start when GATE_SEGMENT is set).
    // The app plans again at every level, so fight training goes at most 5 levels a turn, in its share of the time.
    const trained = a.kind === 'TRAIN' ? /TRAIN:([a-z]+):(\d+)/.exec(a.id) ?? /Train ([a-z]+) to (\d+)/.exec(a.title) : null;
    const gainTo = (level: number) => Math.max(0, xpForLevel(level) - xp[trained![1]]), target = Number(trained?.[2]);
    const reached = trained && ['attack', 'strength', 'defence', 'ranged'].includes(trained[1]) ? Math.min(target, Math.floor(levelForXp(xp[trained[1]]) / 5) * 5 + 5) : target;
    const minutes = (a.time?.typical ?? 0) * (trained && gainTo(target) ? gainTo(reached) / gainTo(target) : 1);
    routeMinutes += minutes;
    // The clock counts work, training and shopping trips; the walks to quests and training spots are shown apart.
    const spot = a.kind === 'QUEST' ? stepOf.get(a.stepId!)?.mapLocation : a.kind === 'TRAIN' ? a.destination : undefined;
    if (spot) walked += withTeleports(walk, teleports)(position, { x: spot.x, y: spot.y, plane: spot.plane ?? 0 })?.typical ?? 0;
    // DBG=<turn> prints the first candidates of every later decision.
    if (process.env.DBG && turn >= Number(process.env.DBG)) console.log('CAND', turn, d.objectiveId, JSON.stringify(d.candidates?.slice(0, 6).map((c) => [c.id, c.minutes, c.verdict])));
    log.push(`${turn}: ${d.objectiveId} | ${a.kind} | ${a.title} | cb ${stats.attack}/${stats.strength}/${stats.defence}/${stats.hitpoints} | ${coins} gp | ${Math.round(decisionMs.at(-1)!)} ms | h ${(routeMinutes / 60).toFixed(1)}${d.estimatedRemaining ? '' : ` | time unknown: ${[...d.candidates?.[0]?.unknown ?? [], ...d.candidates?.[0]?.laterUnknown ?? []].slice(0, 4).join(', ')}`}`);
    // CI shows only the console, so an untimed turn names itself and its unknown parts there.
    if (!d.estimatedRemaining) console.log(`Untimed turn ${log.at(-1)} | ${JSON.stringify(d.candidates?.[0]?.unknown ?? [])} ${JSON.stringify(d.candidates?.[0]?.laterUnknown?.slice(0, 3) ?? [])}`);
    if (start?.slayer && a.kind === 'TRAIN') break;
    if (a.kind === 'VERIFY' || a.kind === 'MANUAL_WAIT') { blocked = `turn ${turn}: ${a.kind} ${a.title}\n${log.slice(-8).join('\n')}`; break; }
    const execution: Step | undefined = a.executionStep ?? (a.stepId ? stepOf.get(a.stepId) : undefined);
    const countOf = (name: string) => {
      const item = (execution?.itemsRequired ?? []).find(i => nameKey(i.nameEn) === nameKey(name) || i.anyOf?.some(x => nameKey(x) === nameKey(name)));
      const n = Number(String(item?.amount ?? 1).replace('+', ''));
      return Number.isFinite(n) && n > 0 ? n : 1;
    };
    const subject = /^(.+?) (in your bag|worn)/.exec(a.completionEvidence[0]?.predicate ?? '')?.[1] ?? null;
    const nameFrom = (key: string) => NAMES.find(n => nameKey(n) === key || n.toLowerCase() === key) ?? key;
    if (a.destination) position = a.destination;
    switch (a.kind) {
      case 'QUEST': {
        const q = questCatalogue.find(x => x.id === a.goalId)!;
        const at = q.stepIds.indexOf(a.stepId!);
        const step = stepOf.get(a.stepId!);
        if (step?.mapLocation) position = { x: step.mapLocation.x, y: step.mapLocation.y, plane: step.mapLocation.plane };
        // A waiting step starts here and is finished by a later QUEST action once its time is up.
        if (step?.activity?.wait && !(a.stepId! in timers)) { timers[a.stepId!] = routeMinutes + step.activity.wait.typical; break; }
        delete timers[a.stepId!];
        for (const i of execution?.itemsRequired ?? []) if (!isReusable(i.nameEn) && !gearPieceByName(i.nameEn)) add(i.nameEn, -countOf(i.nameEn));
        if (at === q.stepIds.length - 1) {
          quests[q.id] = { state: 'COMPLETED' };
          for (const [s, amount] of Object.entries(q.rewards.xp)) xp[s] = (xp[s] ?? 0) + Math.floor(amount); // the game reports whole XP
          for (const [s, amount] of Object.entries(d.lamps?.[q.id] ?? {})) xp[s] = (xp[s] ?? 0) + amount;
          coins += q.rewards.coins ?? 0;
          for (const r of q.resourceFlow?.receives ?? []) add(r.name, r.count);
          // An uncertain receipt (the Ghostspeak amulet) is uncertain for the app, which cannot see whether it was kept;
          // the account played here keeps it.
          for (const name of [...(q.resourceFlow?.uncertainReceipts ?? []), ...(q.resourceFlow?.ensures ?? [])]) add(name, 1);
        } else {
          quests[q.id] = { state: 'IN_PROGRESS', stepId: q.stepIds[at + 1] };
          for (const later of q.stepIds.slice(at + 1).map(id => stepOf.get(id))) {
            for (const item of later?.itemsRequired ?? []) if (item.fromStep === a.stepId) add(item.nameEn, Number(item.amount) || 1);
          }
        }
        if (at === 0) for (const r of (q.resourceFlow?.receives ?? []).filter(r => r.when === 'start')) add(r.name, r.count);
        break;
      }
      case 'BUY': {
        const name = subject ?? a.title.replace(/^Get (and equip )?/, ''), unit = prices.buy(name)?.price;
        const pieces = a.gpCost?.pieces ?? (unit && a.gpCost ? Math.max(1, Math.round(a.gpCost.amount / unit)) : countOf(name));
        // Bought early for a later goal: it waits in the bank, and that goal pays for the bank visit.
        if (!a.id.startsWith(`${d.objectiveId}:`)) bank.set(name, (bank.get(name) ?? 0) + pieces); else add(name, pieces);
        coins -= a.gpCost?.amount ?? 0;
        if (a.title.startsWith('Get and equip ')) equip(name);
        break;
      }
      case 'WITHDRAW': { for (const name of (subject ?? nameFrom(a.id.split(':').slice(2).join(':'))).split(', ')) { add(name, bank.get(name) ?? 0); bank.set(name, 0); } break; }
      case 'EQUIP': {
        equip(a.title.replace(/^Equip /, '').replace(/ before the fight$/, ''));
        break;
      }
      case 'GATHER': { if (a.id === 'grave:GATHER') { died = false; break; } for (const name of (subject ?? nameFrom(a.id.split(':').slice(2).join(':'))).split(', ')) add(name, countOf(name)); break; }
      case 'EARN': {
        const run = a.id.endsWith(':herb-run') ? herbs() : null;
        const m = /Earn ([\d,]+) gp/.exec(a.title);
        if (run) { coins += run.net; xp.farming = (xp.farming ?? 0) + run.xp; herbReadyAt = routeMinutes + run.everyMinutes; }
        else coins += m ? Number(m[1].replace(/,/g, '')) : 0;
        break;
      }
      case 'TRAIN': {
        if (trained) {
          const gain = gainTo(reached);
          xp[trained[1]] += gain;
          for (const [skill, side] of Object.entries(sideXp(trained[1], gain, trainingMethods.some((x) => x.task && a.id.endsWith(`:${x.id}`))))) xp[skill] = (xp[skill] ?? 0) + Math.floor(side);
        // The method choice counts these coins as time saved (coinTimeShare), so the account gets them.
        const [used] = personalize(trainingMethods.filter(x => a.id.endsWith(`:${x.id}`)), trained[1], player, prices);
        // Not the rate that prices materials at hand as owned: they last for one batch, and are paid back below.
        coins += Math.max(0, Math.round((used ? used.refillNetPerHour ?? netCoinsPerHour(used) ?? 0 : 0) * minutes / 60));
        // Training uses up its materials; the hourly coins count their cost, so what was paid for them comes back once.
        for (const c of used?.consumables ?? []) for (const n of [c.name, ...(c.anyOf ?? [])]) {
          const name = spelling.get(nameKey(n)) ?? n, inBag = bag.get(name) ?? 0, inBank = bank.get(name) ?? 0;
          const spent = Math.min(inBag + inBank, Math.ceil(gain / (used.xpa || Infinity) * c.qty));
          coins += Math.round(spent * (prices.buy(name)?.price ?? 0));
          bag.set(name, Math.max(0, inBag - spent));
          bank.set(name, inBank - Math.max(0, spent - inBag));
        }
        }
        const e = /then earn ([\d,]+) gp/.exec(a.title);
        if (e) coins += Number(e[1].replace(/,/g, ''));
        break;
      }
    }
  }
  const unfinished = Object.entries(quests).filter(([, q]) => q.state !== 'COMPLETED').map(([id]) => id);
  const total = Object.keys(quests).length, open = unfinished.length === 0 || total - unfinished.length >= stopAt ? [] : unfinished;
  if (from || parts > 1) console.log(`Route gate (${mode}) part ${part}/${parts}: turns ${from?.turn ?? 0}-${turn}, quests ${from?.done ?? 0}-${total - unfinished.length}`);
  if (writeParts && !blocked && !unfinished.length) {
    const t0 = snaps[0].t, span = snaps.at(-1)!.t - t0;
    // Each cut is the turn a quest was just completed: the part before stops there (its quest count), so the parts join exactly.
    // The nearest completion in time, before or after, and never the previous cut again: a long stretch without one
    // (Dragon Slayer I preparation) put two cuts on one turn, leaving one part empty and the next twice as long.
    const completes = (j: number) => j > 0 && snaps[j].done !== snaps[j - 1].done;
    let last = 0;
    const cps = Array.from({ length: writeParts - 1 }, (_, i) => {
      const at = t0 + span * (i + 1) / writeParts;
      let after = snaps.findIndex(s => s.t >= at), before = after;
      while (after < snaps.length - 1 && !completes(after)) after++;
      while (before > last + 1 && !completes(before)) before--;
      last = completes(before) && before > last && at - snaps[before].t < snaps[after].t - at ? before : after;
      return JSON.parse(snaps[last].cp);
    });
    writeFileSync(CHECKPOINTS, `${JSON.stringify(cps)}\n`);
  }
  console.log(`Route gate (${mode}): ${turn} turns, ${total - unfinished.length} of ${total} quests, remaining time unknown on ${unknownTime} turns${blocked ? `, stopped at ${blocked.split('\n')[0]}` : ''}.`);
  // The app runs the same decision on every game update, so this is also its delay for this route.
  const ms = decisionMs.sort((a, b) => a - b), at = (q: number) => Math.round(ms[Math.floor(q * (ms.length - 1))] ?? 0);
  console.log(`Route gate (${mode}) decision time: p50 ${at(0.5)} ms, p95 ${at(0.95)} ms, max ${at(1)} ms`);
  console.log(`Route gate (${mode}) planned action time: ${(routeMinutes / 60).toFixed(1)} h, walks to quests and spots ${(walked / 60).toFixed(1)} h, ${coins} gp left`);
  const earned = [...new Set(log.filter(l => l.includes(' | EARN | ')).map(l => l.split(' | ')[2].replace(/^Earn [\d,]+ gp: /, '')))];
  console.log(`Route gate (${mode}) earned with: ${earned.join(', ') || 'nothing'}.`);
  // GATE_LOG=<file> keeps the whole turn log for diagnosis.
  if (process.env.GATE_LOG) writeFileSync(`${process.env.GATE_LOG}.${mode}${start ? `-${start.name}` : ''}.txt`, log.join('\n'));
  return { open, blocked, unknownTime, log, decisionMs: { p50: at(0.5), p95: at(0.95) } };
}

it('a fresh account finishes the 24 F2P quests through planned actions, without a check', () => {
  const run = play('f2p');
  expect(run.blocked ?? null).toBeNull();
  expect(run.open, run.log.slice(-8).join('\n')).toEqual([]);
  expect(run.unknownTime, 'turns with an unknown remaining time (known debt)').toBeLessThanOrEqual(UNKNOWN_TIME_DEBT);
  withinBudget('f2p', run.decisionMs);
}, 1_800_000);

// Accounts that trained or bought something first. Each of these once met a loop, an unknown time or no plan at all (2.268.0).
const F2P_STARTS: Start[] = [
  { name: 'archer', levels: { ranged: 50, hitpoints: 40, defence: 30 }, coins: 3000, worn: ['Maple shortbow'], bag: [['Mithril arrow', 300]] },
  { name: 'mage', levels: { magic: 55, hitpoints: 35, defence: 20 }, coins: 8000, worn: ['Staff of fire'], bag: [['Mind rune', 500], ['Air rune', 1500]] },
  { name: 'skiller', levels: { mining: 60, smithing: 50, woodcutting: 60, fishing: 60, cooking: 60, crafting: 50, firemaking: 50, runecraft: 30 }, coins: 50_000, worn: [], bag: [] },
  { name: 'borrower', levels: { attack: 20, strength: 20, defence: 20, hitpoints: 20, ranged: 20 }, coins: 1000, worn: ['Bronze pickaxe'], bag: [['Rune scimitar', 1], ['Rune kiteshield', 1], ['Iron arrow', 200]] },
  // Swordfish in the bank read "Withdraw Trout" for good (2.293.0).
  { name: 'banker', levels: { attack: 14, strength: 30, defence: 22, hitpoints: 29 }, coins: 300, worn: [], bag: [], bank: [['Swordfish', 6], ['Steel scimitar', 1], ['Mind rune', 200], ['Spade', 1]] },
];
it.each(F2P_STARTS)('the F2P $name finishes the 24 quests too', (start) => {
  const run = play('f2p', start);
  expect(run.blocked ?? null).toBeNull();
  expect(run.open, run.log.slice(-8).join('\n')).toEqual([]);
  expect(run.unknownTime, 'turns with an unknown remaining time').toBe(0);
}, 1_800_000);

it('a fresh Members account finishes every quest through planned actions, without a check', () => {
  const run = play('members');
  expect(run.blocked ?? null).toBeNull();
  expect(run.open, run.log.slice(-8).join('\n')).toEqual([]);
  expect(run.unknownTime, 'Members turns with an unknown remaining time (known debt)').toBeLessThanOrEqual(MEMBERS_UNKNOWN_TIME_DEBT);
  withinBudget('members', run.decisionMs);
}, 5_400_000);

/** What a quest has made by this stage for its own later fights: nobody sells V's shield. */
const madeIn = (id: string, at: number): [string, number][] => (id === 'The Fremennik Exiles' && at > 50 ? [["V's shield", 1]] : []);

// RAND=<count> [SEED=<first>] plays accounts made up by chance from the middle of the game: levels, finished quests, coins and items.
// GATE_MAX_TURNS=150 keeps a Members account to a few minutes. Example: RAND=20 LIVE=1 npm run gate:f2p -- -t "made-up f2p"
function madeUp(mode: GameMode, k: number): Start {
  let seed = 5000 + k;
  const chance = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = <T,>(all: readonly T[]): T => all[Math.floor(chance() * all.length)];
  const members = mode === 'members', top = pick(members ? [15, 35, 55, 75, 95] : [5, 15, 25, 35, 45, 60]), share = chance() * .8;
  const levels: Record<string, number> = Object.fromEntries((members ? SKILL_NAMES : F2P_SKILLS).map(s => [s, Math.max(s === 'hitpoints' ? 10 : 1, Math.floor(top * (.4 + .6 * chance())))]));
  const quests: Checkpoint['quests'] = {}, byId = new Map(questCatalogue.map(q => [nameKey(q.id), q]));
  // As in the game, a finished quest has its prerequisites finished and its levels reached.
  const finish = (id: string): void => {
    const quest = byId.get(nameKey(id));
    if (!quest || quests[quest.id]) return;
    quests[quest.id] = { state: 'COMPLETED' };
    for (const [skill, level] of Object.entries(quest.requirements.skills)) levels[skill] = Math.max(levels[skill] ?? 1, level);
    questPrerequisites(id).forEach(finish);
  };
  for (const q of questCatalogue) if ((members || !q.members) && chance() < share) finish(q.id);
  while (xpForLevel(levels.hitpoints + 1) <= 1154 + (xpForLevel(levels.attack) + xpForLevel(levels.strength) + xpForLevel(levels.defence) + xpForLevel(levels.ranged)) / 3) levels.hitpoints++;
  const weapons = members ? ['Dragon scimitar', 'Rune 2h sword', 'Magic shortbow', 'Staff of air', 'Rune crossbow', 'Abyssal whip', 'Dragon dagger']
    : ['Rune scimitar', 'Rune 2h sword', 'Shortbow', 'Staff of air', 'Steel scimitar', 'Mithril scimitar'];
  const kit = [...weapons, 'Rune kiteshield', 'Bronze pickaxe', ...(members ? ['Rune arrow', 'Broad bolts', 'Shark', 'Prayer potion(4)', 'Death rune'] : ['Iron arrow', 'Swordfish', 'Trout', 'Mind rune', 'Air rune'])];
  const wearable = weapons.filter(n => { const piece = gearPieceByName(n); return !piece || canWear(piece, levels as never); });
  const items = kit.filter(() => chance() < .3).map((n): [string, number] => [n, /arrow|bolts|rune$/.test(n) ? 200 : 1]);
  // Quests half done, with the stage and the counts the plugin reads, and a player who stands anywhere, as in a real save. Drawn apart, so an older seed keeps its levels and kit.
  let other = 9000 + k;
  const luck = () => { other = (other * 1103515245 + 12345) % 2147483648; return other / 2147483648; };
  for (const q of questCatalogue) if ((members || !q.members) && !quests[q.id] && luck() < .2 && [...questPrerequisites(q.id)].every((id) => quests[byId.get(nameKey(id))?.id ?? id]?.state === 'COMPLETED')
    && Object.entries(q.requirements.skills).every(([skill, level]) => (levels[skill] ?? 1) >= level)) {
    const step = stepById.get(q.stepIds[Math.floor(luck() * q.stepIds.length)])!, ats = step.questStages?.stages.map((stage) => stage.at).sort((a, b) => a - b) ?? [];
    const n = Math.floor(luck() * ats.length), value = ats[n] + Math.floor(luck() * ((ats[n + 1] ?? ats[n] + 20) - ats[n]));
    const read = ats.length ? questVars(step.questStages!).map(({ varp, said }, i) => (!i || varp ? Math.max(1, value) : said ? Math.floor(luck() * 27) - 1 : Math.floor(luck() * 3))) : [];
    quests[q.id] = { state: 'IN_PROGRESS', stepId: step.id, cursor: cursorFromValues(step, read) ?? undefined };
  }
  const spots = [[3222, 3218], [3185, 3440], [2964, 3378], [3274, 3170], [3116, 9850], [2925, 3180], ...(members ? [[2662, 3305], [2809, 3440], [3493, 3488], [2660, 3657], [2444, 4431], [1640, 3673]] : [])];
  const [x, y] = spots[Math.floor(luck() * spots.length)];
  return { name: `${mode} ${k}`, position: { x, y, plane: 0 }, levels, quests, coins: pick(members ? [1, 3000, 80_000, 2_000_000] : [1, 300, 5000, 80_000]),
    died: luck() < .1, worn: chance() < .7 && wearable.length ? [pick(wearable)] : [], bag: [...items.filter((_, i) => i % 2 === 0), ...Object.entries(quests).flatMap(([id, q]) => (q.cursor ? madeIn(id, q.cursor.stageAt) : []))], bank: items.filter((_, i) => i % 2 === 1) };
}
const MADE_UP = Array.from({ length: Number(process.env.RAND) || 0 }, (_, i) => (Number(process.env.SEED) || 1) + i);
it.runIf(MADE_UP.length).each((['f2p', 'members'] as const).flatMap(mode => MADE_UP.map(k => [mode, k] as const)))('made-up %s account %i has a plan and a time on every turn', (mode, k) => {
  const run = play(mode, madeUp(mode, k)), seen = new Map<string, number>();
  expect(run.blocked ?? null).toBeNull();
  expect(run.unknownTime, 'turns with an unknown remaining time').toBe(0);
  // The same step at the same levels and coins for the third time is a loop.
  for (const line of run.log) { const key = line.replace(/^\d+: /, '').split(' | ').slice(0, 5).join(' | '); seen.set(key, (seen.get(key) ?? 0) + 1); }
  expect([...seen].filter(([key, n]) => n > 2 && !key.includes(' | BUY | '))).toEqual([]);
}, 5_400_000);

// FIGHTS=members|f2p [LEVEL=60] [COINS=5000000] plays each quest with a fight as the only open one. The whole route misses these: no kit or
// level beat Galvek (Dragon Slayer II), and two weapons were equipped in turns for good (Secrets of the North).
// Example: FIGHTS=members npm run gate:f2p -- -t "to its end"
const fightMode = process.env.FIGHTS as GameMode | undefined;
const fightQuests = questCatalogue.filter((q) => (fightMode === 'members' || !q.members) && q.stepIds.some((id) => stepOf.get(id)?.foes?.length || stepOf.get(id)?.threats?.length));
it.runIf(fightMode).each(fightQuests.map((q) => [q.id, q] as const))('%s is planned to its end', (id, quest) => {
  const level = Number(process.env.LEVEL) || 60, open = questCatalogue.filter((q) => q.id !== id && (fightMode === 'members' || !q.members));
  const levels = Object.fromEntries((fightMode === 'members' ? SKILL_NAMES : F2P_SKILLS).map((s) => [s, Math.max(level, s === 'hitpoints' ? 10 : 1, quest.requirements.skills[s] ?? 1)]));
  const run = play(fightMode!, { name: id.replace(/\W+/g, '-'), levels, quests: Object.fromEntries(open.map((q) => [q.id, { state: 'COMPLETED' }])), coins: Number(process.env.COINS) || 5_000_000, worn: [], bag: [] });
  expect(run.blocked ?? null).toBeNull();
  expect(run.open, run.log.slice(-8).join('\n')).toEqual([]);
  expect(run.unknownTime, 'turns with an unknown remaining time').toBe(0);
}, 600_000);

// STAGES=members|f2p [LEVEL=80] [COINS=20000000] plays each quest as the only open one from its middle and its last stage, as the plugin reads them.
// Example: STAGES=f2p npm run gate:f2p -- -t "goes on from stage"
const stageMode = process.env.STAGES as GameMode | undefined;
const halfDone = questCatalogue.filter((q) => stageMode === 'members' || !q.members).flatMap((q) => q.stepIds.slice(-1).flatMap((id) => {
  const ats = stepById.get(id)!.questStages?.stages.map((stage) => stage.at).filter((at) => at > 0).sort((a, b) => a - b) ?? [];
  return [...new Set([ats[ats.length >> 1], ats.at(-1), stepById.get(id)!.questStages?.asked?.at])].flatMap((at) => (at === undefined ? [] : [[q.id, at, id, q] as const]));
}));
it.runIf(stageMode).each(halfDone)('%s goes on from stage %i', (id, at, stepId, quest) => {
  const level = Number(process.env.LEVEL) || 80, step = stepById.get(stepId)!, read = questVars(step.questStages!).map(({ varbit, said }, i) => (!i ? at : varbit ? 0 : said ? 9 : at));
  // Of the items an NPC picks, those the exchange does not sell.
  const { asked } = step.questStages!, rare = asked?.items.flatMap((it, i) => (it.howToGet.startsWith('Buy') ? [] : [i])) ?? [];
  if (asked) read.splice(-asked.vars.length - 1, Infinity, 1, ...rare.slice(0, asked.vars.length));
  // A started quest had the combat level that starting takes.
  const own = quest.requirements.skills, fit = Math.max(level, (own.combat ?? 0) - 10);
  const levels = Object.fromEntries((stageMode === 'members' ? SKILL_NAMES : F2P_SKILLS).map((s) => [s, Math.max(fit, own[s] ?? 1)]));
  const others = questCatalogue.filter((q) => q.id !== id && (stageMode === 'members' || !q.members)).map((q) => [q.id, { state: 'COMPLETED' as const }]);
  const run = play(stageMode!, { name: `${id.replace(/\W+/g, '-')}-${at}`, levels, quests: { ...Object.fromEntries(others), [id]: { state: 'IN_PROGRESS', stepId, cursor: cursorFromValues(step, read) ?? undefined } },
    coins: Number(process.env.COINS) || 20_000_000, worn: [], bag: madeIn(id, at) });
  expect(run.blocked ?? null).toBeNull();
  expect(run.open, run.log.slice(-8).join('\n')).toEqual([]);
  expect(run.unknownTime, 'turns with an unknown remaining time').toBe(0);
}, 600_000);

// SLAYER=1 [LEVEL=55] [COINS=500] prepares each Slayer task until its training starts: an item nobody sells would stop the plan there.
// Example: SLAYER=1 LIVE=1 npm run gate:f2p -- -t "Slayer task"
it.runIf(process.env.SLAYER).each(Object.keys(slayerJson.tasks))('the Slayer task %s is prepared to its end', (task) => {
  const run = play('members', { name: `slayer-${task.replace(/\W+/g, '-')}`, slayer: task, levels: Object.fromEntries(SKILL_NAMES.map(s => [s, Number(process.env.LEVEL) || 80])), coins: Number(process.env.COINS) || 3_000_000, worn: [], bag: [],
    quests: Object.fromEntries(questCatalogue.map(q => [q.id, { state: 'COMPLETED' as const }])) });
  expect(run.blocked ?? null).toBeNull();
  expect(run.log.at(-1)).toContain(`TRAIN | Slayer task, ${task}`);
}, 600_000);
