import { afterEach, describe, expect, it } from 'vitest';
import { FIGHT_MECHANICS, type FightMechanics } from '../../../data/fightMechanics';
import type { Step } from '../../../types';
import { gearData, gearPieceByName } from '../../combat/gearAdvisor';
import { buildPlayerState } from '../../player/playerState';
import { emptyProgress } from '../../persistence/progress';
import { nameKey } from '../../items/itemKey';
import { gearByName } from '../../items/gearRegistry';
import { fakePrices } from '../../../../tests/funding/helpers';
import type { OwnedItem } from '../../items/checklist';
import type { PlanningSnapshot } from '../contracts';
import { createTacticalResolver, type TacticalInput } from '../tactical';
import { earnAction } from '../earn';
import { trainedCombatStats, fightTrainingTarget } from '../../readiness/stepAssessment';
import { estimateStepFights } from '../../combat/fightEstimate';
import { xpForLevel } from '../../player/xp';
import { runtimeDecision } from '../runtime';
import type { QuestFact } from '../catalogue';
import { itemById } from '../../../data';
import { decisionStep } from '../../../state/decision';
import { resolveActiveActivity } from '../../quests/activeActivity';
import { createReadinessEngine } from '../../readiness/readinessEngine';
import { aggregateShopping } from '../../prep/shopping';
import { shopRows } from '../../economy/shoppingView';
import { toInGameTarget } from '../../guide/inGameTarget';
import { planningWindow } from '../window';
import { prerequisiteTraining } from '../training';
import { chooseEncounter } from './strategy';
import { encounterSetups, evaluateSetups, type EncounterSetup } from './setups';

// Setups without the spare staff, whose spells need no weapon and other training.
const handheld = (setups: EncounterSetup[]) => setups.filter((s) => !s.label.includes('Staff of air'));

const fight: Step = { id: 'S99-01', title: 'A supported quest encounter', stage: 1, type: 'quest', requires: [],
  foes: ['Black Knight'], doneWhen: 'Observed quest stage', mapLocation: { x: 3030, y: 3500, plane: 0, label: 'Encounter' },
  itemsRequired: [{ nameEn: 'Trout', amount: 26, heals: 7, howToGet: '' }] };
// A Black Knight no spell hurts, so no spare staff joins the comparison.
const MECHANICS = FIGHT_MECHANICS as Record<string, FightMechanics>;
const noSpells = () => { MECHANICS['Black Knight'] = { url: '', facts: [], immune: 'magic' }; };
afterEach(() => { delete MECHANICS['Black Knight']; });
function fixture(level = 1, coins = 5000, worn: string[] = [], bank: string[] = [], archer?: { ranged: number; arrows: number; carried?: number; arrow?: string }): TacticalInput {
  const progress = emptyProgress();
  const stats = { attack: level, strength: level, defence: level, hitpoints: Math.max(10, level), magic: level, ranged: archer?.ranged ?? 1, prayer: 1 };
  const equipment = [...worn.map(name => { const p = gearPieceByName(name)!; return { name, id: p.id, slot: p.slot === 'neck' ? 'amulet' : p.slot, count: 1 }; }),
    ...(archer ? [{ name: archer.arrow ?? 'Mithril arrow', id: 888, slot: 'ammo', count: archer.arrows }] : [])];
  const gear = { equipment, inventory: [{ name: 'Trout', id: 333, count: 26 }, ...(archer?.carried ? [{ name: 'Mithril arrow', id: 888, count: archer.carried }] : [])], coins, bankCoins: 0 };
  const owned = { bankSeen: true, items: new Map<string, OwnedItem>([...gearData.items.map(p => [nameKey(p.name), { name: p.name, carried: 0, bank: bank.includes(p.name) ? 1 : 0, noted: 0 }] as const),
    ['trout', { name: 'Trout', carried: 26, bank: 0, noted: 0 }] as const, ['mithril arrow', { name: 'Mithril arrow', carried: archer?.carried ?? 0, bank: 0, noted: 0 }] as const,
    ['bronze arrow', { name: 'Bronze arrow', carried: 0, bank: 0, noted: 0 }] as const]) };
  const snapshot: PlanningSnapshot = { scope: { characterId: 'Combat', mode: 'f2p', gameSessionId: 'login', snapshotRevision: 1 },
    player: buildPlayerState({ progress, mode: 'f2p', stats, gear, owned, questsDone: [], connected: true, position: { x: 3164, y: 3486, plane: 0 } }),
    combat: { stats, gear }, xp: {}, quests: {}, questPoints: { known: true, value: 0, source: 'game' }, manual: {} };
  return { snapshot, progress, prices: fakePrices({ Trout: { buy: 10 }, 'Mithril arrow': { buy: 20 }, 'Bronze arrow': { buy: 2 }, 'Willow shortbow': { buy: 40 } }), window: [], ironman: false, earn: () => null,
    walk: () => ({ fast: 1, typical: 2, slow: 3, source: 'Fixture routed walking' }) };
}

describe('complete encounter strategy comparison', () => {
  it('keeps an already strong, adequately supplied player on the quest without buying gear or food', () => {
    const input = fixture(40);
    const before = JSON.stringify(input.snapshot);
    const result = createTacticalResolver(input).resolve(fight, 'test');
    expect(result.action).toBeNull();
    expect(result.encounter?.reasons[0]).toContain('Current equipment');
    expect(result.step.itemsRequired?.filter(i => i.heals).every(i => Number(i.amount) < 26)).toBe(true);
    expect(JSON.stringify(input.snapshot)).toBe(before);
  });
  it('a bow fight carries the arrows it shoots, as it carries the food', () => {
    const ready = createTacticalResolver(fixture(30, 5000, ['Maple shortbow'], [], { ranged: 50, arrows: 500 })).resolve(fight, 'test');
    expect(ready.action).toBeNull();
    const quiver = ready.step.itemsRequired?.find(i => i.nameEn === 'Mithril arrow');
    expect(quiver).toMatchObject({ equip: true });
    expect(Number(quiver?.amount)).toBeGreaterThan(5);
    expect(Number(quiver?.amount)).toBeLessThan(500);
    // Five arrows do not last the fight: the plan gets the rest before it, and never calls the fight ready.
    const short = createTacticalResolver(fixture(30, 5000, ['Maple shortbow'], [], { ranged: 50, arrows: 5 })).resolve(fight, 'test');
    expect(short.action).toMatchObject({ kind: 'BUY', title: 'Get Mithril arrow' });
    // Bought: the bag's arrows go into the quiver with the worn ones, nothing more is bought.
    const bought = createTacticalResolver(fixture(30, 5000, ['Maple shortbow'], [], { ranged: 50, arrows: 5, carried: Number(quiver?.amount) })).resolve(fight, 'test');
    expect(bought.action).toMatchObject({ kind: 'EQUIP', title: 'Equip Mithril arrow' });
    // The game reports worn arrows as carried too: counted twice, the plan said to equip arrows that were not there.
    const most = Number(quiver?.amount) - 1;
    const worn = createTacticalResolver(fixture(30, 5000, ['Maple shortbow'], [], { ranged: 50, arrows: most, carried: most })).resolve(fight, 'test');
    expect(worn.action).toMatchObject({ kind: 'BUY', title: 'Get Mithril arrow', gpCost: { pieces: 1 } });
  });
  it('offers a bow user the bow the Ranged level unlocks, with arrows it fires, when the worn bow is not safe', () => {
    const result = createTacticalResolver(fixture(1, 5000, ['Shortbow'], [], { ranged: 20, arrows: 500, arrow: 'Bronze arrow' })).resolve(fight, 'test');
    expect(result.action).toMatchObject({ kind: 'BUY', title: 'Get and equip Willow shortbow' });
    expect(result.encounter?.reasons[0]).toMatch(/^Combat strategy: Willow shortbow \+ (Bronze|Mithril) arrow\./);
    expect(result.step.itemsRequired).toContainEqual(expect.objectContaining({ nameEn: 'Willow shortbow', equip: true }));
  });
  it('buys a justified affordable upgrade when its complete preparation is faster than training', () => {
    const result = createTacticalResolver(fixture(20)).resolve(fight, 'test');
    expect(result.action).toMatchObject({ kind: 'BUY', title: 'Get and equip Mithril scimitar' });
    expect(result.step.itemsRequired).toContainEqual(expect.objectContaining({ nameEn: 'Mithril scimitar', equip: true }));
    expect(result.action?.executionStep).toBe(result.step);
    expect(result.encounter?.reasons.join(' ')).toContain('Train attack to 26');
    expect(result.preparationMinutes?.typical).toBeLessThan(10);
  });
  it('counts the coins at hand that a costly kit uses as time, by the share of them it takes', () => {
    // While Guthix Sleeps: 13.5 million gp of gear saved 6 minutes. The cowhide price is what a minute of earning is worth.
    const rune = Object.fromEntries(['Rune scimitar', 'Rune chainbody', 'Rune platelegs', 'Rune full helm', 'Rune kiteshield', 'Amulet of power'].map((name) => [name, { buy: 5_000_000 }]));
    const pick = (coins: number, cowhide: object) => createTacticalResolver({ ...fixture(40, coins), prices: fakePrices({ Trout: { buy: 10 }, ...rune, ...cowhide }) })
      .resolve({ ...fight, foes: ['Greater demon'] }, 'test').encounter?.reasons[0];
    const hides = { Cowhide: { sell: 150 } };
    expect(pick(40_000_000, {})).toContain('Rune scimitar');
    expect(pick(40_000_000, hides)).toContain('Train attack');
    expect(pick(2_000_000_000, hides)).toContain('Rune scimitar');
  });

  it('trains with almost no GP when no supported funding method can finance a useful upgrade', () => {
    const result = createTacticalResolver(fixture(20, 0)).resolve(fight, 'test');
    expect(result.action).toMatchObject({ kind: 'TRAIN', id: expect.stringContaining(':TRAIN:attack:') });
    expect(result.step.followsMethod).toBe('attack');
    expect(result.encounter?.reasons[0]).toContain('Train attack to 26');
    expect(result.step.itemsRequired?.some(i => i.nameEn === 'Mithril scimitar')).toBe(false);
  });
  it('swaps a worn bow without arrows for the owned weapon that fights, instead of a review', () => {
    const result = createTacticalResolver(fixture(40, 5000, ['Maple shortbow'], ['Mithril scimitar'])).resolve(fight, 'test');
    expect(result.action?.kind).not.toBe('VERIFY');
    expect(result.step.itemsRequired).toContainEqual(expect.objectContaining({ nameEn: 'Mithril scimitar', equip: true }));
  });
  it('withdraws suitable owned equipment instead of rebuying it', () => {
    const input = fixture(20, 0, [], ['Mithril scimitar']);
    const before = JSON.stringify([...input.snapshot.player.owned!.items]);
    const result = createTacticalResolver(input).resolve(fight, 'test');
    expect(result.action).toMatchObject({ kind: 'WITHDRAW', title: 'Withdraw Mithril scimitar', gpCost: null, expectedEffects: [] });
    expect(result.plan.lines.find(l => l.name === 'Mithril scimitar')?.where).toBe('BANK');
    expect(JSON.stringify([...input.snapshot.player.owned!.items])).toBe(before);
  });
  it('equips a suitable carried item instead of buying it', () => {
    const input = fixture(20, 0);
    const piece = gearPieceByName('Mithril scimitar')!;
    input.snapshot.player.owned!.items.get('mithril scimitar')!.carried = 1;
    input.snapshot.combat!.gear!.inventory!.push({ name: piece.name, id: piece.id, count: 1 });
    const result = createTacticalResolver(input).resolve(fight, 'test');
    expect(result.action).toMatchObject({ kind: 'EQUIP', title: 'Equip Mithril scimitar', expectedEffects: [] });
  });
  it('prefers training to an affordable purchase whose travel makes it slower', () => {
    const input = fixture(20);
    input.walk = (_from, to) => ({ fast: to.x > 3200 ? 100 : 1, typical: to.x > 3200 ? 120 : 2, slow: to.x > 3200 ? 140 : 3, source: 'Fixture routed distant shop' });
    const result = createTacticalResolver(input).resolve(fight, 'test');
    expect(result.action?.kind).toBe('TRAIN');
    expect(result.encounter?.reasons.join(' ')).toContain('Mithril scimitar');
  });
  it('trains first, then upgrades equipment when the actual unlock is the faster strategy', () => {
    // 2,000 coins buy the scimitar but not the black platebody (Heroes' Quest gear), so the comparison stays between training and the scimitar.
    const input = fixture(19, 2000);
    const result = createTacticalResolver(input).resolve(fight, 'test');
    expect(result.action).toMatchObject({ kind: 'TRAIN', id: expect.stringContaining(':TRAIN:attack:20:') });
    expect(result.encounter?.reasons[0]).toContain('Train attack to 20, then Mithril scimitar');
    expect(input.snapshot.combat?.stats?.strength).toBe(19);
    expect(input.snapshot.player.owned?.items.get('mithril scimitar')?.carried).toBe(0);
  });
  it('does not claim safety or spend money for unknown or unsupported mechanics', () => {
    // Count Draynor in a step without the stake and hammer is not his modelled fight; the unknown foe has no numbers at all.
    for (const foe of ['Count Draynor', 'Synthetic unknown foe']) {
      const result = createTacticalResolver(fixture(40, 100000)).resolve({ ...fight, foes: [foe] }, 'test');
      expect(result.action?.kind).toBe('VERIFY');
      expect(result.encounter).toBeUndefined();
    }
  });
  it('plans a fight with special mechanics from the data instead of a check: levels, kit and food', () => {
    const kit = (names: string[]) => names.map(nameEn => ({ nameEn, amount: 1, howToGet: '' }));
    const carrying = (input: TacticalInput, names: string[]) => {
      for (const name of names) {
        input.snapshot.player.owned!.items.set(nameKey(name), { name, carried: 1, bank: 0, noted: 0 });
        input.snapshot.combat!.gear!.inventory!.push({ name, id: gearPieceByName(name)?.id ?? 1, count: 1 });
      }
      return input;
    };
    const draynor: Step = { ...fight, foes: ['Count Draynor'], itemsRequired: [...fight.itemsRequired!, ...kit(['Garlic', 'Stake', 'Hammer'])] };
    const strong = createTacticalResolver(carrying(fixture(40), ['Garlic', 'Stake', 'Hammer'])).resolve(draynor, 'test');
    expect(strong.action).toBeNull();
    expect(strong.encounter?.reasons[0]).toContain('Current equipment');
    // Too weak to outpace his regeneration: trained first, never sent in and never left with a check.
    const weak = createTacticalResolver(carrying(fixture(5, 0), ['Garlic', 'Stake', 'Hammer'])).resolve(draynor, 'test');
    expect(weak.action?.kind).toBe('TRAIN');
    expect(weak.encounter?.reasons[0]).toMatch(/Combat strategy: Train /);
    // Delrith is fought with Silverlight: no other weapon is bought or trained for.
    const delrith = createTacticalResolver(fixture(10)).resolve({ ...fight, foes: undefined, threats: ['Delrith'] }, 'test');
    expect(delrith.encounter).toBeDefined();
    expect(delrith.encounter!.reasons.join(' ')).not.toMatch(/scimitar|sword|mace|dagger|warhammer|battleaxe/);
    expect(delrith.action?.kind).not.toBe('VERIFY');
    // Elvarg: the Anti-dragon shield stays on in every option, so no kiteshield and no two-handed weapon is proposed.
    const elvarg: Step = { ...fight, foes: undefined, threats: ['Elvarg'], itemsRequired: [{ nameEn: 'Lobster', amount: 20, heals: 12, howToGet: '' }, ...kit(['Anti-dragon shield'])] };
    const dragon = createTacticalResolver(fixture(30, 200_000, ['Anti-dragon shield'])).resolve(elvarg, 'test');
    expect(dragon.encounter?.reasons[0]).toMatch(/Combat strategy: Train attack, strength, defence to \d+, then /);
    expect(dragon.encounter!.reasons.join(' ')).not.toMatch(/kiteshield|sq shield|2h sword|battleaxe|warhammer/);
    expect(dragon.action?.kind).not.toBe('VERIFY');
    // Carried, the shield goes on as the last preparation, after any training or kit: with no money for kit it is the next action.
    const unshielded = createTacticalResolver(carrying(fixture(60, 0, ['Rune scimitar']), ['Anti-dragon shield'])).resolve(elvarg, 'test');
    expect(unshielded.action).toMatchObject({ kind: 'EQUIP', title: expect.stringContaining('Anti-dragon shield') });
  }, 20_000);
  it('replans after actually acquiring and wearing the proposed item', () => {
    const before = createTacticalResolver(fixture(20)).resolve(fight, 'test');
    const after = createTacticalResolver(fixture(20, 0, ['Mithril scimitar'])).resolve(fight, 'test');
    expect(before.action?.kind).toBe('BUY');
    expect(after.action).toBeNull();
    expect(after.encounter?.reasons[0]).toContain('Current equipment');
  });
  it('compares earning plus purchase with training: fast funding wins, slow funding loses', () => {
    const run = (perHour: number) => {
      const input = fixture(20, 100);
      input.earn = (step, total, budget, id) => earnAction(input.snapshot, step, id, total - (budget.liquid.amount ?? 0), {
        methodId: 'fixture', title: 'Supported earning', netPerHour: { fast: perHour, typical: perHour, slow: perHour } });
      return createTacticalResolver(input).resolve(fight, 'test');
    };
    const fast = run(60000), slow = run(100);
    expect(fast.action).toMatchObject({ kind: 'EARN', title: 'Earn 950 gp: Supported earning' });
    expect(fast.action?.completionEvidence[0].predicate).toBe('you have 1,050 gp');
    expect(fast.step.itemsRequired).toContainEqual(expect.objectContaining({ nameEn: 'Mithril scimitar' }));
    expect(slow.action?.kind).toBe('TRAIN');
    expect(fast.preparationMinutes!.typical).toBeLessThan(slow.preparationMinutes!.typical);
  });
  it('expects no Hitpoints from Magic training, which enchanting and alchemy give', () => {
    const stats = { attack: 65, strength: 65, defence: 65, hitpoints: 66, magic: 78, ranged: 1, prayer: 70 };
    expect([trainedCombatStats(stats, 'magic', 84), trainedCombatStats(stats, 'attack', 75)].map(s => s.hitpoints)).toEqual([66, 69]);
  });
  it('uses only the selected skill and its damage-earned HP; a one-level-short forecast is not certified', () => {
    const input = fixture(20, 0), stats = input.snapshot.combat!.stats!, gear = input.snapshot.combat!.gear!;
    const xp = { attack: xpForLevel(20), hitpoints: xpForLevel(20) };
    const target = fightTrainingTarget(fight, stats, gear, 'attack', xp)!;
    const future = trainedCombatStats(stats, 'attack', target.level, xp);
    expect(future).toMatchObject({ strength: 20, defence: 20, magic: 20 });
    expect(future.hitpoints).toBeGreaterThanOrEqual(20);
    expect(future.hitpoints).toBeLessThan(target.level);
    expect(estimateStepFights(fight, future, gear).reduce((n, f) => n + f.food.high, 0)).toBeLessThanOrEqual(26);
    const short = trainedCombatStats(stats, 'attack', target.level - 1, xp);
    expect(estimateStepFights(fight, short, gear).reduce((n, f) => n + f.food.high, 0)).toBeGreaterThan(26);
    expect(stats.attack).toBe(20);
  });
  it('preserves account trading restrictions and unknown-route evidence', () => {
    const input = fixture(20, 0);
    input.ironman = true;
    input.walk = () => null;
    const result = createTacticalResolver(input).resolve(fight, 'test');
    expect(result.action?.kind).not.toBe('BUY');
    expect(result.preparationMinutes).toBeNull();
    expect(result.encounter?.reasons[0]).toContain('Time comparison incomplete');
  });
  it('carries one chosen action and kit through Decision, preparation, Shopping/Gear activity, Ledger reasons and the bridge', () => {
    const input = fixture(20);
    const goal: QuestFact = { id: 'Fixture encounter', stepIds: [fight.id], members: false,
      requirements: { skills: {}, questPoints: 0, quests: [], text: '', capabilities: ['combat'] },
      rewards: { questPoints: 1, xp: {} }, length: 'Short', source: { url: 'https://oldschool.runescape.wiki/w/Black_Knight', revision: 1, retrievedAt: 'fixture' } };
    input.snapshot.quests = { [goal.id]: { state: 'NOT_STARTED', source: 'game' } };
    const decision = runtimeDecision({ ...input, steps: [fight], catalogue: [goal], intent: { kind: 'quest', questId: goal.id },
      ironman: false, detail: id => itemById.get(id) })!;
    expect(decision.activeAction).toMatchObject({ kind: 'BUY', title: 'Get and equip Mithril scimitar', stepId: fight.id });
    expect(decision.why.join(' ')).toContain('Combat strategy: Mithril scimitar');
    const execution = decisionStep(decision, [fight])!;
    const activity = resolveActiveActivity({ steps: [fight], progress: input.progress, decided: execution, activeStepId: fight.id });
    expect(activity.step).toBe(execution); // The game reporting the same ID must not restore the authored kit.
    const window = planningWindow({ snapshot: input.snapshot, decision, current: execution, catalogue: [goal], steps: [fight] });
    const engine = createReadinessEngine({ steps: [execution], window, state: input.snapshot.player, progress: input.progress, mode: 'f2p', qp: 0, prices: input.prices });
    expect(engine.plan(execution).lines.find(l => l.name === 'Mithril scimitar')).toMatchObject({ where: 'MISSING', equip: true });
    const rows = shopRows(aggregateShopping([activity.step!]), { state: input.snapshot.player, detail: id => itemById.get(id),
      onGe: () => false, gePrice: () => null, priceOf: name => input.prices.buy(name)?.price ?? null, qp: 0 });
    expect(rows.find(r => r.name === 'Mithril scimitar')).toMatchObject({ channel: 'shop', qty: 1 });
    const payload = toInGameTarget(execution)!;
    expect(payload.checklist).toContainEqual(expect.objectContaining({ name: 'Mithril scimitar', equip: true, count: 1 }));
    expect(payload.guide?.items).toContainEqual(expect.objectContaining({ name: 'Mithril scimitar', count: 1 }));
    expect([...(payload.watchItems ?? []), ...(payload.checklist ?? []).map(i => i.name)]).toContain('Mithril scimitar');
    expect(new TextEncoder().encode(JSON.stringify(payload)).byteLength).toBeLessThan(65536);
    expect(fight.itemsRequired?.some(i => i.nameEn === 'Mithril scimitar')).toBe(false);
    expect(input.snapshot.player.owned?.items.get('mithril scimitar')?.carried).toBe(0);
  });
  it('keeps the committed future payment reserve while returning from a virtual training action', () => {
    const input = fixture(20, 3000);
    const goal: QuestFact = { id: 'Encounter', stepIds: [fight.id], members: false,
      requirements: { skills: {}, questPoints: 0, quests: [], text: '', capabilities: ['combat'] }, rewards: { questPoints: 1, xp: {} },
      length: 'Short', source: { url: 'https://oldschool.runescape.wiki/w/Black_Knight', revision: 1, retrievedAt: 'fixture' } };
    const fee: Step = { ...fight, id: 'S99-02', title: 'Required later payment', foes: undefined,
      itemsRequired: [{ nameEn: 'Coins', amount: 2000, howToGet: '' }] };
    const later = { ...goal, id: 'Later', stepIds: [fee.id], requirements: { ...goal.requirements, capabilities: [] } };
    input.snapshot.quests = { Encounter: { state: 'NOT_STARTED', source: 'game' }, Later: { state: 'NOT_STARTED', source: 'game' } };
    const options = { ...input, steps: [fight, fee], catalogue: [goal, later], intent: { kind: 'quest' as const, questId: goal.id }, ironman: false,
      detail: (id: number) => itemById.get(id) };
    const first = runtimeDecision(options)!;
    expect(first.activeAction).toMatchObject({ kind: 'BUY', gpCost: { amount: 1050 } });
    const virtual = prerequisiteTraining({ snapshot: input.snapshot, goalId: goal.id, skill: 'attack', target: 26, prices: input.prices })!.step!;
    const previous = { ...first, followingObjectiveId: later.id,
      activeAction: { ...first.activeAction, kind: 'TRAIN' as const, stepId: virtual.id, executionStep: virtual } };
    const window = planningWindow({ snapshot: input.snapshot, decision: previous, current: virtual, catalogue: [goal, later], steps: [fight, fee] });
    expect(window.map(s => s.id)).toEqual([virtual.id, fight.id, fee.id]);
    expect(createTacticalResolver({ ...input, window }).resolve(fight, goal.id).budget.reserve).toBe(2000);
    const protectedPlan = runtimeDecision({ ...options, previous })!;
    expect(protectedPlan.activeAction.gpCost?.amount ?? 0).toBeLessThanOrEqual(1000);
    expect(protectedPlan.activeAction.title).not.toBe('Get Mithril scimitar'); // 3,000 - 1,050 violates the reserved 2,000 GP payment.
    expect(input.snapshot.player.coins.bag).toMatchObject({ value: 3000 });
  });
  it('ranks an option with fewer unknown parts first: an unrouted purchase beats training whose two trips are unknown', () => {
    noSpells();
    const input = fixture(20);
    input.walk = () => null; // No route at all: every option is incomplete, and none may win by what it leaves out.
    const result = createTacticalResolver(input).resolve(fight, 'test');
    expect(result.action).toMatchObject({ kind: 'BUY', title: 'Get and equip Mithril scimitar' });
    expect(result.preparationMinutes).toBeNull();
    expect(result.encounter?.reasons[0]).toContain('Time comparison incomplete');
  });
  it('never counts unknown training time as zero: the unmeasured skill loses to measured ones and to less unmeasured XP', () => {
    noSpells();
    const input = fixture(20, 0);
    const resolver = createTacticalResolver(input);
    const candidates = (unknown: readonly string[]) => (skill: string, target: number) => {
      const candidate = prerequisiteTraining({ snapshot: input.snapshot, goalId: 'test', skill, target, prices: input.prices });
      return candidate && unknown.includes(skill) ? { ...candidate, remaining: null } : candidate;
    };
    const choose = (unknown: readonly string[]) => chooseEncounter(input, fight, 'test', step => resolver.resolve(step, 'test'), candidates(unknown), 0)!;
    const measured = choose([]);
    const skill = /Train (\w+) to/.exec(measured.encounter.reasons[0])![1];
    // The fastest measured option loses its time: it must not stay first as a zero-minute detour.
    const partly = choose([skill]);
    expect(partly.encounter.reasons[0]).toContain('Lowest estimated complete time');
    expect(partly.encounter.reasons[0]).not.toContain(`Train ${skill} to`);
    // Nothing is measured: the least XP still to earn comes first, never the quickest kill behind the longest grind.
    const none = choose(['attack', 'strength', 'defence']);
    expect(none.encounter.reasons[0]).toContain('Time comparison incomplete');
    const [, first, level] = /Train ([\w, ]+) to (\d+)/.exec(none.encounter.reasons[0])!;
    const stats = input.snapshot.combat!.stats!;
    const xp = (label: string, to: number) => label.split(', ').reduce((sum, name) => sum + xpForLevel(to) - xpForLevel(stats[name]), 0);
    for (const line of none.encounter.reasons.slice(1)) {
      const other = /^Train ([\w, ]+) to (\d+)/.exec(line);
      if (other) expect(xp(other[1], Number(other[2])), line).toBeGreaterThanOrEqual(xp(first, Number(level)));
    }
  });
  it('keeps the way to win of the last plan until another one is clearly faster', () => {
    // The Ides of Milk: a bow and a melee plan each looked faster in the other's body armour, 133 swaps in a row.
    const input = fixture(20, 0), resolver = createTacticalResolver(input);
    const trained = (attack: number, last?: string) => {
      const minutes: Record<string, number> = { attack, strength: 100, defence: 1_000 };
      return chooseEncounter({ ...input, ...(last ? { lastAction: { goalId: 'test', trains: [{ skill: last, level: 30 }] } as unknown as TacticalInput['lastAction'] } : {}) }, fight, 'test',
        step => resolver.resolve(step, 'test'), (skill, target) => {
          const candidate = prerequisiteTraining({ snapshot: input.snapshot, goalId: 'test', skill, target, prices: input.prices }), n = minutes[skill];
          return candidate && { ...candidate, remaining: { fast: n, typical: n, slow: n, source: 'fixture' } };
        }, 0)!.action!.trains![0].skill;
    };
    expect([trained(95), trained(95, 'strength'), trained(80, 'strength'), trained(95, 'attack')]).toEqual(['attack', 'strength', 'attack', 'attack']);
  });
  it('offers a weak character even training instead of one skill to an absurd level', () => {
    const weak = fixture(5, 0);
    const result = createTacticalResolver(weak).resolve(fight, 'test');
    const [, skills, level] = /Combat strategy: Train ([\w, ]+) to (\d+)/.exec(result.encounter!.reasons[0])!;
    expect(skills).toBe('attack, strength');
    expect(Number(level)).toBeLessThan(40);
    // Lowest skill first; the single-skill alternatives stay visible but need far higher levels.
    expect(result.action).toMatchObject({ kind: 'TRAIN', id: expect.stringContaining(':TRAIN:attack:') });
    const single = result.encounter!.reasons.flatMap(line => { const m = /^Train (\w+) to (\d+)/.exec(line); return m ? [Number(m[2])] : []; });
    expect(single.every(target => target > Number(level))).toBe(true);
    expect(weak.snapshot.combat?.stats).toMatchObject({ attack: 5, strength: 5, defence: 5 });
  });
  it('verifies an unread bank balance rather than silently dropping the otherwise feasible purchase strategies', () => {
    const input = fixture(20, 0);
    input.snapshot.player.coins.bank = { known: false };
    input.snapshot.combat!.gear!.bankCoins = null;
    input.prices = fakePrices(Object.fromEntries([...gearData.items.map(p => [p.name, { buy: 200 }]), ['Trout', { buy: 10 }]]));
    const frame = chooseEncounter(input, fight, 'test', () => { throw Error('No supported training method'); }, () => null, 0)!;
    expect(frame.action).toMatchObject({ kind: 'VERIFY', title: 'Check your bank balance before earning more' });
    expect(frame.preparationMinutes).toBeNull();
    expect(frame.encounter.uncertain).toBe(true);
  });
});

describe('a safespot spell fight', () => {
  it('trains Magic to the spell, with the staff and runes of the step counted (Tree Gnome Village, Fire Bolt)', async () => {
    const { allSteps } = await import('../../../data');
    const { encounterSetups } = await import('./setups');
    const { readFileSync } = await import('node:fs');
    const prices = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);
    const stats = { attack: 50, strength: 47, defence: 45, hitpoints: 44, ranged: 1, magic: 20, prayer: 1 };
    const gear = { equipment: [], inventory: [], coins: 5000, bankCoins: 0 };
    const player = buildPlayerState({ mode: 'members', connected: true, player: 'Test', stats, progress: emptyProgress(), questsDone: [],
      owned: { bankSeen: true, items: new Map() }, gear, position: { x: 3222, y: 3218, plane: 0 } } as never);
    const snapshot = { scope: { characterId: 'Test', mode: 'members', gameSessionId: 't', snapshotRevision: 1 }, player, combat: { stats, gear }, quests: {}, xp: {} } as unknown as PlanningSnapshot;
    const setups = encounterSetups(allSteps.find((s) => s.id === 'S7-03')!, snapshot, prices, false, {});
    expect(setups[0]).toMatchObject({ label: 'Train Magic to 35, then Current equipment', targets: [{ skill: 'magic', level: 35 }] });
  });
});

describe('a fight won only behind a protection prayer', () => {
  it('trains Prayer to the level the foe needs before any kit (The Heart of Darkness, Protect from Melee 43)', async () => {
    const { allSteps } = await import('../../../data');
    const { encounterSetups } = await import('./setups');
    const { readFileSync } = await import('node:fs');
    const prices = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);
    const stats = { attack: 70, strength: 70, defence: 70, hitpoints: 70, ranged: 1, magic: 1, prayer: 30 };
    const gear = { equipment: [], inventory: [], coins: 5000, bankCoins: 0 };
    const player = buildPlayerState({ mode: 'members', connected: true, player: 'Test', stats, progress: emptyProgress(), questsDone: [],
      owned: { bankSeen: true, items: new Map() }, gear, position: { x: 3222, y: 3218, plane: 0 } } as never);
    const snapshot = { scope: { characterId: 'Test', mode: 'members', gameSessionId: 't', snapshotRevision: 1 }, player, combat: { stats, gear },
      quests: {}, xp: {} } as unknown as PlanningSnapshot;
    const step = allSteps.find((s) => s.id === 'S9-116')!;
    const setups = encounterSetups(step, snapshot, prices, false, {});
    expect(setups.length).toBeGreaterThan(0);
    expect(setups.every((s) => s.targets[0]?.skill === 'prayer' && s.targets[0].level === 43 && !s.current)).toBe(true);
    expect(encounterSetups(step, snapshot, prices, false, { currentOnly: true })).toEqual([]);
  });

  it('trains past the safe level when its food overflows the bag (Perilous Moons in rune and dragon: route turn 446)', async () => {
    const { allSteps } = await import('../../../data');
    const { encounterSetups } = await import('./setups');
    const { readFileSync } = await import('node:fs');
    const prices = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);
    const stats = { attack: 66, strength: 66, defence: 63, hitpoints: 64, ranged: 1, magic: 1, prayer: 43 };
    const equipment = ['Rune scimitar', 'Amulet of power', 'Dragon platelegs', 'Rune kiteshield', 'Dragon chainbody', 'Dragon med helm'].map((n) => {
      const p = gearPieceByName(n)!; return { id: p.id, name: p.name, slot: p.slot, count: 1 };
    });
    const gear = { equipment, inventory: [], coins: 2_330, bankCoins: 0 };
    const player = buildPlayerState({ mode: 'members', connected: true, player: 'Test', stats, progress: emptyProgress(), questsDone: [],
      owned: { bankSeen: true, items: new Map() }, gear, position: { x: 3222, y: 3218, plane: 0 } } as never);
    const snapshot = { scope: { characterId: 'Test', mode: 'members', gameSessionId: 't', snapshotRevision: 1 }, player, combat: { stats, gear },
      quests: {}, xp: {} } as unknown as PlanningSnapshot;
    expect(encounterSetups(allSteps.find((s) => s.id === 'S9-129')!, snapshot, prices, false, {}).length).toBeGreaterThan(0);
  });

  it('fights a foe with a carried weapon when it beats the worn one (Dessourt: stab defence 10, slash 150)', () => {
    const stats = { attack: 70, strength: 70, defence: 70, hitpoints: 70, ranged: 1, magic: 1, prayer: 43 };
    const equipment = ['Rune full helm', 'Rune platebody', 'Rune platelegs', 'Rune kiteshield', 'Rune scimitar'].map((n) => { const p = gearPieceByName(n)!; return { id: p.id, name: p.name, slot: p.slot, count: 1 }; });
    const gear = { equipment, inventory: [], coins: 0, bankCoins: 0 };
    const step = { foes: ['Dessourt'], itemsRequired: [] } as unknown as Step;
    const armed = { ...step, itemsRequired: [{ nameEn: 'Rune dagger', amount: 1, howToGet: '' }] } as unknown as Step;
    const time = (s: Step) => estimateStepFights(s, stats, gear)[0].seconds.mid;
    expect(time(armed)).toBeLessThan(time(step));
  });
});

describe('a shield the fight must wear', () => {
  it('swaps a worn two-handed weapon for an owned one-handed one, since both cannot be worn', () => {
    const dragon: Step = { ...fight, id: 'S99-02', foes: ['Elvarg'] };
    const input = fixture(70, 50000, ['Rune 2h sword'], ['Bronze scimitar', 'Anti-dragon shield']);
    const setups = encounterSetups(dragon, input.snapshot, input.prices, false);
    expect(setups.length).toBeGreaterThan(0);
    expect(setups.some((s) => s.gear.equipment?.some((p) => p.name === 'Rune 2h sword'))).toBe(false);
    // The stand-in is only where the kits start: one may swap in a stronger one-handed weapon on sale.
    expect(setups.some((s) => s.gear.equipment?.some((p) => p.slot === 'weapon' && p.name !== 'Bronze scimitar'))).toBe(true);
  });

  it('offers a weapon when only some of the fights bring their own', () => {
    // Desert Treasure II: without a weapon to add, the route swapped a shield and a two-handed weapon for 400 turns.
    const mixed: Step = { ...fight, id: 'S99-04', foes: ['Damien Leucurte', 'Moss giant'] };
    const input = fixture(90, 50000, ['Rune kiteshield'], ['Bronze scimitar', 'Ivandis flail']);
    const setups = encounterSetups(mixed, input.snapshot, input.prices, false);
    expect(setups.some((s) => s.gear.equipment?.some((p) => p.slot === 'weapon'))).toBe(true);
  });

  it('keeps a slot free for the item in the hand', () => {
    // Below Ice Mountain: the worn pickaxe still took a bag slot, so the staff looked better, and the other way round.
    const need = (worn: string[]) => {
      const input = fixture(99, 50_000, worn), step: Step = { ...fight, itemsRequired: [...fight.itemsRequired ?? [], { nameEn: 'Bronze pickaxe', amount: 1, howToGet: '' }] };
      const full = { ...step, itemsRequired: [...step.itemsRequired!, ...Array.from({ length: 28 }, (_, i) => ({ nameEn: `Relic ${i}`, amount: 1, howToGet: '' }))] };
      return encounterSetups(full, input.snapshot, input.prices, false, { currentOnly: true }).length;
    };
    expect([need(['Bronze pickaxe']), need(['Bronze scimitar'])]).toEqual([1, 0]);
  });

  it('keeps the pickaxe of the step and the way of the last plan, whatever the training put on', async () => {
    // Below Ice Mountain at Defence 2: a scimitar, two bodies and two amulets took turns for good.
    const { allSteps } = await import('../../../data');
    const ice = allSteps.find((s) => s.title === 'Below Ice Mountain')!;
    const input = fixture(20, 5_000, ['Iron scimitar', 'Iron full helm', 'Amulet of strength'], ['Bronze pickaxe', 'Amulet of power']);
    const stats = { ...input.snapshot.combat!.stats!, attack: 3, strength: 2, defence: 2, magic: 1, hitpoints: 12 }, combat = { ...input.snapshot.combat!, stats };
    const armour = ['Amulet of power', 'Iron chainbody', 'Iron platelegs', 'Iron kiteshield'];
    const ways = encounterSetups(ice, { ...input.snapshot, combat }, input.prices, false, { keep: armour, trains: [{ skill: 'defence', level: 70 }] });
    const last = ways.find((s) => s.label.startsWith('Train defence to 70'))!;
    expect(last.gear.equipment!.map((p) => p.name).sort()).toEqual([...armour, 'Bronze pickaxe', 'Iron full helm'].sort());
  });

  it('offers the worn kit with a spare weapon, not only a changed kit with one', () => {
    // Perilous Moons: the Amulet of power and the Amulet of strength each looked better while the other was worn.
    const moons: Step = { ...fight, id: 'S99-09', foes: ['Blood Moon', 'Blue Moon', 'Eclipse Moon'] };
    const input = fixture(90, 5_000_000, ['Dragon scimitar', 'Rune kiteshield', 'Rune platebody', 'Rune platelegs', 'Rune full helm', 'Amulet of power'], ['Rune mace', 'Rune shortsword']);
    const snapshot = { ...input.snapshot, scope: { ...input.snapshot.scope, mode: 'members' as const }, player: { ...input.snapshot.player, mode: 'members' as const } };
    const worn = encounterSetups(moons, snapshot, input.prices, false).find((s) => !s.current && s.label === 'Current equipment');
    expect(worn?.kit).toEqual([]);
    expect(worn?.step.itemsRequired?.some((i) => gearPieceByName(i.nameEn)?.slot === 'weapon')).toBe(true);
  });

  it('offers the Amulet of power for its defence, also when the Amulet of strength hits harder', async () => {
    // Once the Dragon mace was worn, the amulet left the kit that needed it, and the plan trained for hours.
    const { allSteps } = await import('../../../data');
    const exiles = allSteps.find((s) => s.title === 'The Fremennik Exiles')!;
    const input = fixture(81, 6_000_000, ['Dragon mace', 'Amulet of strength', 'Dragon chainbody', 'Dragon platelegs', 'Dragon boots', 'Dragon full helm', 'Imbued Saradomin cape']);
    const quests = Object.fromEntries(['Dragon Slayer I', 'Monkey Madness I', 'Lost City'].map((q) => [q, { state: 'COMPLETED' }])) as never;
    const snapshot = { ...input.snapshot, quests, scope: { ...input.snapshot.scope, mode: 'members' as const }, player: { ...input.snapshot.player, mode: 'members' as const },
      combat: { ...input.snapshot.combat!, stats: { ...input.snapshot.combat!.stats, attack: 60, strength: 60, defence: 60, hitpoints: 76, prayer: 60 } as never } };
    const kits = encounterSetups(exiles, snapshot, fakePrices({ 'Amulet of power': { buy: 2_000 }, 'Dragon platebody': { buy: 2_170_000 } }), false).filter((s) => !s.targets.length).map((s) => s.label);
    expect(kits.length).toBeGreaterThan(0);
    expect(kits.filter((label) => !label.includes('Amulet of power'))).toEqual([]);
    // It is trained for as well: with the Amulet of strength on, A Kingdom Divided lost its shorter plan and took 178 min, not 87.
    const weak = { ...snapshot, combat: { ...input.snapshot.combat!, stats: { ...input.snapshot.combat!.stats, attack: 55, strength: 55, defence: 55, hitpoints: 60, prayer: 60 } as never } };
    const trained = encounterSetups(exiles, weak, fakePrices({ 'Amulet of power': { buy: 2_000 }, 'Dragon platebody': { buy: 2_170_000 } }), false).filter((s) => s.targets.length);
    expect(trained.map((s) => s.label)).toContain('Train attack, strength to 86, then Rune boots + Amulet of power');
  });

  it('keeps the kit of the last plan on offer, whichever of two owned amulets is worn', async () => {
    // A Kingdom Divided equipped the Amulet of power and of strength in turns: the Dragon 2h sword was advised beside only one of them.
    const { allSteps } = await import('../../../data');
    const step = allSteps.find((s) => s.title === 'A Kingdom Divided')!;
    const dear = Object.fromEntries(['Zombie axe', 'Sarachnis cudgel', 'Tzhaar-ket-om'].map(name => [name, { buy: 50_000_000 }]));
    const prices = fakePrices({ ...dear, 'Dragon 2h sword': { buy: 134_000 }, 'Super combat potion(4)': { buy: 11_000 } });
    const swords = (worn: string, spare: string, keep?: string[]) => {
      const input = fixture(64, 1_250_000, ['Rune scimitar', 'Rune kiteshield', worn, 'Dragon chainbody', 'Dragon med helm', 'Dragon platelegs', 'Dragon boots'], [spare]);
      const snapshot = { ...input.snapshot, scope: { ...input.snapshot.scope, mode: 'members' as const }, player: { ...input.snapshot.player, mode: 'members' as const },
        combat: { ...input.snapshot.combat!, stats: { ...input.snapshot.combat!.stats, attack: 64, strength: 65, defence: 60, hitpoints: 63, prayer: 45 } as never } };
      return encounterSetups(step, snapshot, prices, false, { keep }).some((s) => !s.targets.length && s.label.includes('Dragon 2h sword'));
    };
    expect([swords('Amulet of strength', 'Amulet of power'), swords('Amulet of power', 'Amulet of strength')]).toEqual([true, false]);
    expect(swords('Amulet of power', 'Amulet of strength', ['Amulet of power', 'Dragon 2h sword'])).toBe(true);
  });
  it('offers a Super combat potion for a members fight that still needs training', () => {
    const input = fixture(60, 50_000, ['Rune scimitar', 'Rune platebody', 'Rune platelegs'], []);
    const hard: Step = { ...fight, id: 'S99-11', foes: ['Ranis Drakan'] };
    const setups = (mode: 'members' | 'f2p') => encounterSetups(hard, { ...input.snapshot, scope: { ...input.snapshot.scope, mode }, player: { ...input.snapshot.player, mode } }, input.prices, false);
    const least = (rows: ReturnType<typeof setups>) => Math.min(...rows.map((s) => Math.max(...s.targets.map((t) => t.level))));
    const potion = setups('members').filter((s) => s.step.itemsRequired?.some((i) => i.nameEn === 'Super combat potion(4)'));
    expect(least(potion)).toBeLessThan(least(setups('members').filter((s) => !potion.some((p) => p.label === s.label))));
    expect(setups('f2p').some((s) => /potion/.test(s.label))).toBe(false);
    input.snapshot.combat!.gear!.inventory!.push({ id: 12695, name: 'Super combat potion(4)', count: 1 });
    expect(setups('members').every((s) => s.step.itemsRequired?.some((i) => i.nameEn === 'Super combat potion(4)'))).toBe(true);
  });

  it('skips training that loses even at 4 times the best rate, or 1.5 times that of the same skills', () => {
    const { snapshot } = fixture(20, 5_000, [], []);
    const row = (skill: string, level: number) => ({ label: `${skill} ${level}`, targets: [{ skill, level }] }) as unknown as EncounterSetup;
    const seen: string[] = [];
    evaluateSetups([row('strength', 76), row('strength', 22), row('strength', 24), row('attack', 24)], snapshot, (s) => { seen.push(s.label); return s.targets[0].level; }, (n) => ({ train: n, total: n }));
    expect(seen).toEqual(['strength 22', 'attack 24']);
  });

  it('offers the kit the coins buy beside the supplies of the fight', async () => {
    // The Fremennik Isles: every earning trip opened dearer gear and another trip, as the coins for brews went to gear.
    const { readFileSync } = await import('node:fs'), { allSteps } = await import('../../../data');
    const prices = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);
    const isles = allSteps.find((s) => s.title === 'The Fremennik Isles' && s.foes?.length)!;
    const input = fixture(60, 197_000);
    Object.assign(input.snapshot.combat!.stats!, { attack: 50, defence: 65, prayer: 45 });
    const snapshot = { ...input.snapshot, scope: { ...input.snapshot.scope, mode: 'members' as const }, player: { ...input.snapshot.player, mode: 'members' as const } };
    const cost = (s: EncounterSetup) => (s.step.itemsRequired ?? []).reduce((n, i) => n + Number(i.amount) * (prices.buy(i.nameEn)?.price ?? 0), 0);
    const kits = encounterSetups(isles, snapshot, prices, false).filter((s) => !s.current && s.kit.length > 2);
    expect(kits.some((s) => cost(s) <= 200_000)).toBe(true);
  });

  it('compares every bought spare weapon with doing without it', () => {
    // Dragon Slayer II: each setup asked for a Dragon warhammer as the spare, 11 million gp, where one more level was enough.
    const moons: Step = { ...fight, id: 'S99-10', foes: ['Blood Moon', 'Blue Moon', 'Eclipse Moon'] };
    const input = fixture(70, 5_000_000, ['Dragon scimitar', 'Rune kiteshield', 'Rune platebody', 'Rune platelegs', 'Rune full helm', 'Amulet of power']);
    const snapshot = { ...input.snapshot, scope: { ...input.snapshot.scope, mode: 'members' as const }, player: { ...input.snapshot.player, mode: 'members' as const } };
    const setups = encounterSetups(moons, snapshot, fakePrices({ 'Dragon warhammer': { buy: 11_000_000 }, 'Rune mace': { buy: 9_000_000 }, 'Rune shortsword': { buy: 9_000_000 } }), false).filter((s) => !s.current);
    const spare = (s: (typeof setups)[number]) => s.step.itemsRequired?.some((i) => !i.equip && gearPieceByName(i.nameEn)?.slot === 'weapon');
    expect(setups.some(spare)).toBe(true);
    expect(setups.some((s) => !spare(s))).toBe(true);
  });

  it('asks for no stand-in weapon that the kit replaces', () => {
    // Knight Waves: the Rune 2h sword stand-in and the Rune kiteshield of the kit took each other off.
    const giants: Step = { ...fight, id: 'S99-08', foes: ['Moss giant'] };
    const input = fixture(60, 500_000, ['Shortbow'], ['Rune 2h sword']);
    const kits = encounterSetups(giants, input.snapshot, input.prices, false).map((s) => (s.step.itemsRequired ?? []).filter((i) => i.equip).map((i) => gearPieceByName(i.nameEn)!));
    expect(kits.length).toBeGreaterThan(0);
    expect(kits.some((kit) => kit.some((p) => p.twoHanded) && kit.some((p) => p.slot === 'shield'))).toBe(false);
  });

  it('does not offer the two-handed weapon that such a step would take off again', () => {
    // While Guthix Sleeps: Staff of earth and Sulphur blades replaced each other for 570 turns.
    const mixed: Step = { ...fight, id: 'S99-05', foes: ['Vyrewatch', 'Moss giant'] };
    const input = fixture(90, 50000, ['Bronze scimitar'], ['Rune 2h sword', 'Ivandis flail']);
    const setups = encounterSetups(mixed, input.snapshot, input.prices, false);
    expect(setups.length).toBeGreaterThan(0);
    expect(setups.some((s) => s.gear.equipment?.some((p) => p.name === 'Rune 2h sword'))).toBe(false);
  });

  it('plans the same training whichever weapon is in the hand', () => {
    // While Guthix Sleeps: with Staff of earth worn the plan trained Defence, with Sulphur blades Magic, for 570 turns.
    const mixed: Step = { ...fight, id: 'S99-07', foes: ['Vyrewatch', 'Moss giant'] };
    const plans = (worn: string, other: string) => {
      const input = fixture(20, 0, [worn], [other, 'Bronze scimitar', 'Ivandis flail']);
      return handheld(encounterSetups(mixed, input.snapshot, input.prices, false)).map((s) => JSON.stringify([s.targets, s.gear.equipment?.find((p) => p.slot === 'weapon')?.name])).sort();
    };
    const staff = plans('Staff of earth', 'Rune 2h sword');
    expect(staff.length).toBeGreaterThan(0);
    expect(staff).toEqual(plans('Rune 2h sword', 'Staff of earth'));
  });

  it('trains Magic to the spell of a fight before it plans the fight', async () => {
    // Barbarian Training casts Earth Wave (Magic 70): at Magic 47 it had no plan, so the route bought its kit and left.
    const { allSteps } = await import('../../../data');
    const training = allSteps.find((s) => s.id === 'S9-154')!;
    const input = fixture(75, 50000, ['Dragon scimitar'], ['Anti-dragon shield']);
    input.snapshot.combat!.stats!.magic = 47;
    input.snapshot.combat!.stats!.prayer = 47;
    const setups = encounterSetups(training, input.snapshot, input.prices, false);
    expect(setups.length).toBeGreaterThan(0);
    expect(setups.every((s) => s.targets.some((x) => x.skill === 'magic' && x.level >= 70))).toBe(true);
  });

  it('trains Magic to a spell cast from a safe spot too', async () => {
    // Dream Mentor mixes melee fights with Fire Blast (Magic 59) from a safe spot: below 59 no training plan covered both.
    const { allSteps } = await import('../../../data');
    const mentor = allSteps.find((s) => s.id === 'S9-135')!;
    const input = fixture(80, 50_000_000, ['Dragon scimitar', 'Rune kiteshield', 'Rune platebody', 'Rune platelegs', 'Rune full helm'], []);
    input.snapshot.combat!.stats!.magic = 50;
    const setups = encounterSetups(mentor, input.snapshot, input.prices, false);
    expect(setups.length).toBeGreaterThan(0);
    expect(setups.every((s) => s.targets.some((x) => x.skill === 'magic' && x.level >= 59))).toBe(true);
  });

  it('shoots a worn or owned bow with the arrows in the bag', () => {
    // An archer with 300 mithril arrows in the bag was planned as a melee fighter with a bronze pickaxe, at Attack 1.
    for (const [worn, bank] of [[['Maple shortbow'], ['Bronze pickaxe']], [['Bronze pickaxe'], ['Maple shortbow']]]) {
      const input = fixture(1, 0, worn, bank, { ranged: 50, arrows: 0, carried: 300 });
      input.snapshot.combat!.gear!.equipment = input.snapshot.combat!.gear!.equipment!.filter((p) => p.slot !== 'ammo');
      Object.assign(input.snapshot.combat!.stats!, { hitpoints: 40, defence: 30 });
      const free = encounterSetups(fight, input.snapshot, input.prices, false).filter((s) => !s.targets.length);
      expect(free.some((s) => s.gear.equipment?.some((p) => p.name === 'Maple shortbow') && s.gear.equipment.some((p) => p.name === 'Mithril arrow'))).toBe(true);
    }
  });

  it('plans with empty hands and only a bow in the bag', () => {
    // 2.269.0 crashed here: no weapon worn, no arrows and no melee weapon owned.
    const setups = encounterSetups(fight, fixture(20, 5000, [], ['Willow shortbow'], { ranged: 30, arrows: 0 }).snapshot, fixture().prices, false);
    expect(setups.some((s) => s.gear.equipment?.some((p) => p.name === 'Willow shortbow'))).toBe(true);
  });

  it('fights in the worn kit once the bow the foe is immune to is put away', async () => {
    // Fairytale I: the Amulet of power that won the fight left the plan once it was worn, and two amulets took turns 106 times.
    const { allSteps } = await import('../../../data');
    const step = allSteps.find((s) => s.title === 'Fairytale I - Growing Pains')!;
    const input = fixture(65, 0, ['Rune crossbow', 'Dragon med helm', 'Dragon chainbody', 'Dragon platelegs', 'Dragon sq shield', 'Amulet of power']);
    Object.assign(input.snapshot.combat!.stats!, { hitpoints: 74 });
    const ready = encounterSetups(step, { ...input.snapshot, scope: { ...input.snapshot.scope, mode: 'members' } }, input.prices, false).filter((s) => !s.targets.length && !s.kit.length);
    expect(ready.length).toBeGreaterThan(0);
  });

  it('plans a fight that no bow can win without the bow', async () => {
    // Perilous Moons: with a bow and arrows in hand the search trained Ranged only and found no plan.
    const { allSteps } = await import('../../../data');
    const moons = allSteps.find((s) => s.title === 'Perilous Moons')!;
    const { readFileSync } = await import('node:fs');
    const prices = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);
    const input = fixture(1, 20_000, ['Maple shortbow'], [], { ranged: 60, arrows: 400 });
    Object.assign(input.snapshot.combat!.stats!, { hitpoints: 50, defence: 40 });
    const setups = encounterSetups(moons, { ...input.snapshot, scope: { ...input.snapshot.scope, mode: 'members' } }, prices, false);
    expect(setups.length).toBeGreaterThan(0);
    expect(setups.some((s) => s.targets.some((x) => x.skill === 'ranged'))).toBe(false);
  });

  it('times the skills of a fight as trained together, when the planner knows their share', () => {
    const minutes = (trainShare?: () => number) => createTacticalResolver({ ...fixture(1, 0), trainShare }).resolve(fight, 'test').preparationMinutes!.typical;
    expect(minutes(() => 0.5)).toBeLessThan(minutes() * 0.8);
  });

  it('keeps the shield when the two-handed weapon it would buy wins only at a higher level', async () => {
    // Perilous Moons was planned at 66 with a Dragon 2h sword (35 h) and won at 61 with a scimitar and a shield (12 h).
    const { readFileSync } = await import('node:fs');
    const input = fixture(60, 900_000, ['Rune scimitar', 'Rune kiteshield']);
    const snapshot = { ...input.snapshot, scope: { ...input.snapshot.scope, mode: 'members' as const }, player: { ...input.snapshot.player, mode: 'members' as const } };
    const setups = encounterSetups({ ...fight, foes: ['Demonic gorilla'] }, snapshot, fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices), false);
    const level = (rows: EncounterSetup[]) => Math.min(...rows.map((s) => Math.max(...s.targets.map((t) => t.level))));
    const twoHanded = (s: EncounterSetup) => s.kit.some((a) => a.item.twoHanded);
    expect(level(setups.filter((s) => !twoHanded(s)))).toBeLessThan(level(setups.filter(twoHanded)));
  });

  it('tries another owned weapon before it trains for the fastest one', () => {
    // Monkey Madness II trained 14 h for Sulphur blades, while an owned Arkan blade and a shield won at once.
    const input = fixture(40, 0, ['Rune 2h sword'], ['Rune sword', 'Rune longsword', 'Rune kiteshield']);
    const setups = encounterSetups({ ...fight, foes: ['Greater demon'] }, input.snapshot, input.prices, false);
    expect(setups.some((s) => !s.targets.length && s.gear.equipment?.some((p) => p.name === 'Rune longsword'))).toBe(true);
  });

  it('compares melee when the bow to train with is owned, not worn', async () => {
    // Below Ice Mountain: with the bow on melee won, with the scimitar on the bow won, and the two kits replaced each other for good.
    const { allSteps } = await import('../../../data');
    const step = allSteps.find((s) => s.title === 'Below Ice Mountain')!;
    const input = fixture(6, 70_000, ['Iron scimitar'], ['Iron scimitar']);
    const stats = { ...input.snapshot.combat!.stats!, strength: 13, defence: 9, hitpoints: 15, ranged: 9 };
    const held = (name: string, carried: number): [string, OwnedItem] => [name.toLowerCase(), { name, carried, bank: 0, noted: 0 }];
    const owned = { bankSeen: true, items: new Map([...input.snapshot.player.owned!.items, held('Oak shortbow', 1), held('Bronze arrow', 500)]) };
    const player = buildPlayerState({ progress: input.progress, mode: 'f2p', stats, gear: input.snapshot.combat!.gear!, owned, questsDone: [], connected: true });
    const setups = handheld(encounterSetups(step, { ...input.snapshot, player, combat: { ...input.snapshot.combat!, stats } }, input.prices, false));
    const trains = (skill: string) => setups.some((s) => s.targets.some((t) => t.skill === skill));
    expect([setups.every((s) => s.targets.length > 0), trains('ranged'), trains('attack')]).toEqual([true, true, true]);
  });

  it('puts one piece in every slot of a kit', async () => {
    // Below Ice Mountain: the owned bow stands in for the scimitar and drops the worn shield, so the kit held the shield
    // in the bag and the worn one, and the plan equipped an Iron and a Steel kiteshield in turns for good.
    const { readFileSync } = await import('node:fs');
    const { allSteps } = await import('../../../data');
    const step = allSteps.find((s) => s.title === 'Below Ice Mountain')!;
    const input = fixture(6, 2_680, ['Iron full helm', 'Steel platelegs', 'Steel chainbody', 'Iron scimitar', 'Steel kiteshield']);
    const stats = { ...input.snapshot.combat!.stats!, attack: 21, strength: 8, hitpoints: 14, ranged: 12, prayer: 13 };
    const held = (name: string, carried = 1): [string, OwnedItem] => [name.toLowerCase(), { name, carried, bank: 0, noted: 0 }];
    const gear = { ...input.snapshot.combat!.gear!, inventory: [{ name: 'Iron kiteshield', id: gearPieceByName('Iron kiteshield')!.id, count: 1 }, { name: 'Oak shortbow', id: 843, count: 1 }, { name: 'Steel arrow', id: 886, count: 80 }] };
    const owned = { bankSeen: true, items: new Map([...input.snapshot.player.owned!.items, ...gear.equipment!.map((p) => held(p.name)), held('Iron kiteshield'), held('Oak shortbow'), held('Steel arrow', 80)]) };
    const player = buildPlayerState({ progress: input.progress, mode: 'f2p', stats, gear, owned, questsDone: [], connected: true });
    const setups = encounterSetups(step, { ...input.snapshot, player, combat: { ...input.snapshot.combat!, stats, gear } }, fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices), false);
    expect(setups.length).toBeGreaterThan(0);
    for (const s of setups) expect(new Set(s.kit.map((a) => a.slot)).size, s.label).toBe(s.kit.length);
  });

  it('keeps the worn shield that saves the most damage', async () => {
    const { allSteps } = await import('../../../data');
    // Below Ice Mountain: with the Black kiteshield on, the setups started from the Steel one and asked to equip it.
    const step = allSteps.find(s => s.id === 'S3-04')!, armour = ['Steel scimitar', 'Amulet of strength', 'Black platelegs', 'Black platebody', 'Black full helm'];
    const input = fixture(12, 1466, [...armour, 'Black kiteshield'], ['Iron mace', 'Steel kiteshield']);
    input.snapshot.combat!.stats!.defence = 10;
    const shields = encounterSetups(step, input.snapshot, input.prices, false).map(s => s.gear.equipment!.find(p => p.slot === 'shield')?.name);
    expect(new Set(shields)).toEqual(new Set(['Black kiteshield']));
  }, 20_000);
  it('offers the same owned shield whichever one is worn, when a bow stands in for the worn weapon', async () => {
    // A Kingdom Divided: the bow took off the worn shield, and the adviser found only the other one, 25 swaps in a row.
    const { allSteps } = await import('../../../data');
    const step = allSteps.find(s => s.id === 'S9-138')!, armour = ['Amulet of strength', 'Dragon med helm', 'Dragon boots', 'Dragon chainbody', 'Dragon platelegs', 'Leather gloves', 'Rune scimitar'];
    const shields = (worn: string, other: string) => {
      const input = fixture(65, 12_200, [...armour, worn], ['Rune shortsword', 'Amulet of power', other], { ranged: 62, arrows: 901, arrow: 'Amethyst arrow' });
      for (const [name, carried] of [['Magic shortbow', 1], ['Amethyst arrow', 901]] as const) input.snapshot.player.owned!.items.set(name.toLowerCase(), { name, carried, bank: 0, noted: 0 });
      const quests = Object.fromEntries(['Dragon Slayer I', 'Lost City', 'Legends\' Quest'].map(q => [q, { state: 'COMPLETED' }])) as never;
      const snapshot = { ...input.snapshot, quests, scope: { ...input.snapshot.scope, mode: 'members' as const }, player: { ...input.snapshot.player, mode: 'members' as const },
        combat: { ...input.snapshot.combat!, stats: { ...input.snapshot.combat!.stats, attack: 55, strength: 67, defence: 65, hitpoints: 65, prayer: 51, magic: 75 } as never } };
      return new Set(encounterSetups(step, snapshot, input.prices, false).flatMap(s => s.kit.filter(a => a.slot === 'shield' && a.how === 'wear').map(a => a.item.name)));
    };
    expect([shields('Rune kiteshield', 'Dragon sq shield'), shields('Dragon sq shield', 'Rune kiteshield')].map(s => [...s])).toEqual([['Dragon sq shield'], ['Dragon sq shield']]);
  }, 20_000);
  it('offers Ranged training for the next dragonhide against magic, also in the hide of that training', async () => {
    // A Taste of Hope trained melee for 5 h at Ranged 34. In the green hide of the Ranged training the way was lost again.
    const { allSteps } = await import('../../../data');
    const step = allSteps.find(s => s.id === 'S9-131')!, quests = { 'Dragon Slayer I': { state: 'COMPLETED' } } as never;
    const targets = (ranged: number, worn: string[]) => {
      const input = fixture(50, 5_000_000, worn, ['Rune scimitar']);
      const snapshot = { ...input.snapshot, quests, scope: { ...input.snapshot.scope, mode: 'members' as const }, player: { ...input.snapshot.player, mode: 'members' as const },
        combat: { ...input.snapshot.combat!, stats: { ...input.snapshot.combat!.stats, ranged } as never } };
      return [...new Set(encounterSetups(step, snapshot, input.prices, false, { hides: true }).flatMap(s => s.targets.filter(t => t.skill === 'ranged').map(t => t.level)))].sort();
    };
    expect(targets(34, ['Rune scimitar', 'Rune platebody', 'Rune platelegs'])).toEqual([40, 50]);
    expect(targets(45, ['Green d\'hide body'])).toEqual([50, 60]);
  }, 20_000);
  it('plans a kit without a shield beside the two-handed weapon in hand', async () => {
    // Secrets of the North: every kit held a Rune kiteshield beside the worn Sulphur blades, so no level had a plan.
    const { allSteps } = await import('../../../data');
    const step = allSteps.find(s => s.id === 'S9-157')!, input = fixture(75, 1_088_500, ['Sulphur blades', 'Barrows gloves']);
    const quests = Object.fromEntries(['Dragon Slayer I', 'Lost City', 'Legends\' Quest', 'Heroes\' Quest', 'Perilous Moons', 'King\'s Ransom'].map(q => [q, { state: 'COMPLETED' }])) as never;
    const snapshot = { ...input.snapshot, quests, scope: { ...input.snapshot.scope, mode: 'members' as const }, player: { ...input.snapshot.player, mode: 'members' as const },
      combat: { ...input.snapshot.combat!, stats: { ...input.snapshot.combat!.stats, attack: 75, strength: 71, defence: 65, hitpoints: 71, prayer: 53, magic: 75, ranged: 62 } as never } };
    const dear = Object.fromEntries(['Zombie axe', 'Abyssal whip', 'Abyssal dagger', 'Saradomin sword', 'Sarachnis cudgel', 'Tzhaar-ket-om'].map(name => [name, { buy: 50_000_000 }]));
    const prices = fakePrices({ ...dear, 'Rune kiteshield': { buy: 32_000 }, 'Dragon chainbody': { buy: 181_000 }, 'Dragon platelegs': { buy: 161_000 }, 'Dragon med helm': { buy: 59_000 }, 'Amulet of power': { buy: 2_200 } });
    const worn = encounterSetups(step, snapshot, prices, false).map(s => s.gear.equipment!.filter(p => p.slot === 'weapon' || p.slot === 'shield').map(p => p.name).join('+'));
    expect(new Set(worn)).toEqual(new Set(['Sulphur blades']));
  }, 20_000);
  it('counts the spare weapon that a trained level opens, and uneven levels only when asked', async () => {
    // Perilous Moons was timed for 61 or more in all three skills: the second weapon of Attack 60 was left out.
    const { allSteps } = await import('../../../data');
    const step = allSteps.find(s => s.id === 'S9-129')!, input = fixture(55, 0, ['Rune platelegs', 'Rune platebody', 'Rune full helm', 'Rune kiteshield', 'Amulet of strength', 'Rune scimitar'], ['Dragon dagger']);
    const quests = Object.fromEntries(['Lost City', 'Dragon Slayer I', 'Monkey Madness I', 'Heroes\' Quest', 'Legends\' Quest'].map(q => [q, { state: 'COMPLETED' }])) as never;
    const snapshot = { ...input.snapshot, quests, scope: { ...input.snapshot.scope, mode: 'members' as const }, player: { ...input.snapshot.player, mode: 'members' as const },
      combat: { ...input.snapshot.combat!, stats: { ...input.snapshot.combat!.stats, attack: 55, strength: 55, defence: 55, hitpoints: 56, prayer: 50, slayer: 48 } as never } };
    const prices = fakePrices({ 'Dragon scimitar': { buy: 59_000 }, 'Dragon mace': { buy: 30_000 }, 'Dragon boots': { buy: 58_000 }, 'Dragon chainbody': { buy: 181_000 }, 'Dragon platelegs': { buy: 161_000 }, 'Dragon med helm': { buy: 59_000 }, 'Rune boots': { buy: 6_816 },
      'Saradomin brew(4)': { buy: 5_000 }, 'Super restore(4)': { buy: 7_000 }, 'Super combat potion(4)': { buy: 11_000 } });
    const ways = (uneven: boolean) => encounterSetups(step, snapshot, prices, false, uneven ? { uneven } : {}).filter(s => s.targets.length > 1);
    const levels = (s: ReturnType<typeof ways>[number]) => ['attack', 'strength', 'defence'].map(k => s.targets.find(t => t.skill === k)?.level ?? 55).join('/');
    const spare = ways(false).filter(s => levels(s) === '60/60/60').map(s => s.step.itemsRequired!.filter(i => gearByName.get(nameKey(i.nameEn))?.slot === 'weapon').map(i => i.nameEn).join('+'));
    expect(spare).toContain('Dragon scimitar+Dragon mace+Dragon dagger');
    const weaponOnly = ways(true).filter(s => s.kit.every(a => a.slot === 'weapon')).map(levels);
    expect(ways(true).map(levels)).toContain('60/60/55');
    // In the worn rune armour, without 488,000 gp of dragon pieces.
    expect(weaponOnly).toContain('62/62/55');
    expect(ways(false).map(levels)).not.toContain('60/60/55');
    // With the potion too: Dragon Slayer I was shown for 48/48/30 and won at 45/44/35 with a strength potion.
    const boosted = ways(true).filter(s => s.label.includes('potion')).map(levels);
    expect(boosted.some(l => new Set(l.split('/')).size > 1), boosted.join()).toBe(true);
  }, 30_000);
  it('brings enough runes for a spell fight at a low Magic level', async () => {
    // Below Magic 9 the Lesser demon of Melzar's Maze takes up to 56 casts, and its 50 runes left a level 4 account without a plan.
    const { stepById } = await import('../../../data');
    const input = fixture(4, 0, ['Staff of air']);
    const setups = encounterSetups(stepById.get('S5-03')!, input.snapshot, input.prices, false);
    expect(setups.length).toBeGreaterThan(0);
    for (const s of setups) expect(Number(s.step.itemsRequired!.find((i) => i.nameEn === 'Mind rune')!.amount)).toBeGreaterThanOrEqual(56);
  });

  it('compares melee when a worn bow has to train first', () => {
    // Perilous Moons got 66 h of Defence and Ranged to 71 while a bow was worn; melee to 60 takes 23 h.
    const setups = handheld(encounterSetups(fight, fixture(1, 5000, ['Shortbow'], [], { ranged: 1, arrows: 500, arrow: 'Bronze arrow' }).snapshot, fixture().prices, false));
    const trains = (skill: string) => setups.some((s) => s.targets.some((t) => t.skill === skill));
    expect([setups.every((s) => s.targets.length > 0), trains('ranged'), trains('strength')]).toEqual([true, true, true]);
  });

  it('takes a staff and its runes for a boss that spells hurt more (Contact!)', async () => {
    const { allSteps } = await import('../../../data');
    const input = fixture(65, 500_000, ['Dragon scimitar', 'Rune platebody', 'Rune platelegs', 'Rune full helm']);
    const setups = encounterSetups(allSteps.find((s) => s.title === 'Contact!')!, input.snapshot, input.prices, false);
    const cast = setups.filter((s) => s.label.includes('Staff of air')), least = (list: EncounterSetup[]) => Math.min(...list.map((s) => Math.max(0, ...s.targets.map((t) => t.level))));
    expect(least(cast)).toBeLessThan(least(handheld(setups)));
    const runes = (s: EncounterSetup) => s.step.itemsRequired!.filter((i) => / rune$/.test(i.nameEn)).map((i) => i.nameEn);
    expect([runes(cast[0]), runes(handheld(setups)[0])]).toEqual([['Fire rune', 'Death rune'], []]);
  });

  it('never plans an owned weapon above the player\'s level as the one to start from', () => {
    // At Attack 20 the plan said to equip a Rune scimitar (Attack 40) from the bag.
    const input = fixture(20, 0, ['Bronze pickaxe'], ['Rune scimitar', 'Rune kiteshield', 'Steel scimitar']);
    const setups = encounterSetups(fight, input.snapshot, input.prices, false);
    expect(setups.length).toBeGreaterThan(0);
    for (const s of setups.filter((x) => !x.targets.length)) expect(s.gear.equipment?.map((p) => p.name)).not.toEqual(expect.arrayContaining(['Rune scimitar']));
  });

  it('keeps the worn weapon when another one is only as fast', async () => {
    const { allSteps } = await import('../../../data');
    // Barbarian Training: a bronze pickaxe and an adamant shortsword replaced each other for 742 turns.
    const training = { ...allSteps.find((s) => s.id === 'S9-154')! };
    for (const [worn, other] of [['Bronze pickaxe', 'Adamant shortsword'], ['Adamant shortsword', 'Bronze pickaxe']]) {
      const input = fixture(75, 50000, [worn], [other, 'Anti-dragon shield']);
      const first = encounterSetups(training, input.snapshot, input.prices, false)[0];
      expect(first.gear.equipment?.find((p) => p.slot === 'weapon')?.name).toBe(worn);
    }
  });

  it('a weapon the app has no data for gives way to a one-handed one too', () => {
    // The Blood Moon Rises had no time while the player wore Hallowfell: the stand-in was a two-handed weapon.
    const mixed: Step = { ...fight, id: 'S99-06', foes: ['Vyrewatch', 'Moss giant'] };
    const input = fixture(90, 50000, [], ['Rune 2h sword', 'Bronze scimitar']);
    input.snapshot.combat!.gear!.equipment = [{ id: 0, name: 'Unknown blade', slot: 'weapon' }];
    const setups = encounterSetups(mixed, input.snapshot, input.prices, false);
    expect(setups.length).toBeGreaterThan(0);
    expect(setups.some((s) => s.gear.equipment?.some((p) => p.name === 'Rune 2h sword'))).toBe(false);
  });

  it("lets a shield join a fight done with its own one-handed weapon, after two-handed training", () => {
    const vampyre: Step = { ...fight, id: 'S99-03', foes: ['Damien Leucurte'] };
    const input = fixture(90, 50000, ['Rune 2h sword'], ['Bronze scimitar', 'Rune kiteshield', 'Ivandis flail']);
    const setups = encounterSetups(vampyre, input.snapshot, input.prices, false);
    expect(setups.some((s) => s.gear.equipment?.some((p) => p.slot === 'shield'))).toBe(true);
  });
});
