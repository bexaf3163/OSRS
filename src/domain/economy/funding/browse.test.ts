// The Money section's list (2.71): every method of the catalogue judged by the coin card's evaluator and ranked by its rule, with one honest badge per
// method, a search, filters and a sort. The scenarios use the real catalogue, the recorded market and the production snapshot (scenario.ts).

import { describe, expect, it } from 'vitest';
import { badgeOf, browse, BROWSE_TARGET, capitalText, DEFAULT_FILTERS, goalText, moneyList, netText, unlockOf, type BrowseFilters } from './browse';
import { combatLevel } from '../../player/xp';
import { evaluate, type MethodEvaluation } from './evaluate';
import { methodById, METHODS } from './methods';
import { goalBlocker } from './plan';
import { market } from '../../../../tests/funding/market';
import { HISTORICAL, scenario } from '../../../../tests/funding/scenario';
import { fakePrices } from '../../../../tests/funding/helpers';

const byId = (evals: readonly MethodEvaluation[], id: string) => evals.find((e) => e.method.id === id)!;
const only = (f: Partial<BrowseFilters>): BrowseFilters => ({ ...DEFAULT_FILTERS, ...f });
const SKILLED = { ...HISTORICAL.stats, mining: 31, woodcutting: 32, fishing: 24, smithing: 20 };

describe('the Money list is the coin card\'s judgement, not a second one', () => {
  it('a low-level player short of coins: ranked for the shortfall, and the recommendation is the coin card\'s earning method', () => {
    const s = scenario(market(), { bagCoins: 400, bankCoins: 0 });
    expect(s.assessment.state).toBe('SHORT');
    const list = moneyList(s.base, s.assessment);
    expect(list.rankedFor.stepId).toBe('S4-03');
    expect(list.shortfall).toEqual({ stepId: 'S4-03', coins: s.assessment.gap });
    expect(s.assessment.recommendation?.kind).toBe('EARN');
    expect(list.ranking.best?.method.id).toBe(s.assessment.recommendation?.evaluation?.method.id);
    // A free-to-play character sees every free-to-play method and no Members one, not even as locked.
    expect(list.evals).toHaveLength(METHODS.filter((m) => m.access === 'f2p').length);
    expect(list.evals.some((e) => e.method.access === 'members')).toBe(false);
  });

  it('nothing short: ranked for an hour of the best steady method out of the coins in hand, no shortfall offered', () => {
    const s = scenario(market(), { bagCoins: 5000, bankCoins: 20000 });
    expect(s.assessment.state).toBe('COVERED');
    const list = moneyList(s.base, s.assessment);
    // At 10,000 coins the walk decided, and nearby beginner methods beat ones paying several times more an hour.
    const hour = Math.max(...list.ranking.list.map((e) => e.netPerHour?.typical ?? 0));
    expect(list.rankedFor).toEqual({ coins: Math.max(BROWSE_TARGET, Number(hour.toPrecision(2))), stepId: null });
    expect(list.rankedFor.coins).toBeGreaterThan(BROWSE_TARGET);
    expect(list.shortfall).toBeNull();
    expect(list.ranking.best).not.toBeNull();
  });

  it('no coins at all: methods with a cost to start are locked with what they cost; the free ones stay in the list', () => {
    const s = scenario(market(), { bagCoins: 0, bankCoins: 0, stats: SKILLED });
    const list = moneyList(s.base, s.assessment);
    // Collecting iron in Al Kharid pays the toll gate: 20 gp before the first ore.
    const collect = byId(list.evals, 'collect-iron-al-kharid');
    expect(collect.eligible).toBe(false);
    expect(collect.blockers.map((b) => b.kind)).toEqual(['capital']);
    const shown = browse(list.evals, list.ranking, DEFAULT_FILTERS, 'recommended');
    expect(shown.rows.every((r) => r.badge.tone !== 'locked')).toBe(true);
    expect(shown.rows.some((r) => r.evaluation.method.id === 'cows-cowhide')).toBe(true);
    expect(shown.rows.some((r) => r.evaluation.method.id === 'collect-iron-al-kharid')).toBe(false);
    const all = browse(list.evals, list.ranking, only({ availableOnly: false }), 'recommended');
    const row = all.rows.find((r) => r.evaluation.method.id === 'collect-iron-al-kharid')!;
    expect(row.badge).toEqual({ text: 'A first batch costs about 20 gp', tone: 'locked' });
    expect(collect.checks).toContainEqual({ text: 'A first batch costs about 20 gp (you have 0 gp)', status: 'missing' });
  });
});

describe('unknown is never available', () => {
  it('an unread bank: the tool is "not confirmed", and "more coins" cannot start while an open session can', () => {
    const s = scenario(market(), { bagCoins: 400, bankCoins: null, bankSeen: false, stats: SKILLED });
    const list = moneyList(s.base, s.assessment);
    expect(badgeOf(byId(list.evals, 'mine-iron-dwarven'))).toEqual({ text: 'Not confirmed: tool unknown, open the bank', tone: 'unknown' });
    expect(byId(list.evals, 'mine-iron-dwarven').checks).toContainEqual({ text: 'A suitable tool: not known, open the bank', status: 'unknown' });
    expect(s.snap.liquid.complete).toBe(false);
    expect(goalBlocker({ kind: 'amount', coins: 5000 }, s.snap)).toMatch(/Open your bank/);
    expect(goalBlocker({ kind: 'open' }, s.snap)).toBeNull();
  });

  it('a level the game has not sent: "not confirmed" with the skill, and its check says so', () => {
    const s = scenario(market(), { bagCoins: 5000, bankCoins: 0 });
    const coal = byId(moneyList(s.base, s.assessment).evals, 'mine-coal-dwarven');
    expect(badgeOf(coal)).toEqual({ text: 'Not confirmed: mining level unknown', tone: 'unknown' });
    expect(coal.checks).toContainEqual({ text: 'mining 30: your level is not known', status: 'unknown' });
  });

  it('where the player stands is not a requirement: an eligible method with only that unknown can be done now', () => {
    const s = scenario(market(), { bagCoins: 5000, bankCoins: 0 });
    const cows = byId(moneyList(s.base, s.assessment).evals, 'cows-cowhide');
    expect(badgeOf({ ...cows, cautions: ['Where you are is not known, so the walk is not counted'] })).toEqual({ text: 'Can do now', tone: 'ok' });
    expect(badgeOf({ ...cows, cautions: ['Your coins are not known'] }).tone).toBe('unknown');
    expect(badgeOf({ ...cows, eligible: false, blockers: [{ kind: 'level', text: 'Needs mining 15 (you have 10)', fixable: true }] }))
      .toEqual({ text: 'Needs mining 15 (you have 10)', tone: 'locked' });
  });

  it('restricted trading: what a new account cannot sell is locked and says why', () => {
    const s = scenario(market(), { bagCoins: 400, bankCoins: 0, sellOverride: 'active' });
    const cows = byId(moneyList(s.base, s.assessment).evals, 'cows-cowhide');
    expect(cows.eligible).toBe(false);
    expect(badgeOf(cows)).toEqual({ text: 'What it makes cannot be sold yet (new-account limits)', tone: 'locked' });
  });

  it('members-only (owner, 2026-11-15): never listed for a free account, not even as locked; open to a members account', () => {
    const s = scenario(market(), { bagCoins: 5000, bankCoins: 0 });
    const members = { ...methodById('cows-cowhide')!, id: 'members-test', title: 'Members test', access: 'members' as const };
    const list = moneyList(s.base, s.assessment, { methods: [...METHODS, members] });
    expect(list.evals.some((e) => e.method.id === 'members-test')).toBe(false);
    expect(badgeOf(evaluate(members, { ...s.base, cash: 5000, mode: 'earn', target: BROWSE_TARGET }))).toEqual({ text: 'Needs membership', tone: 'locked' });
    const asMember = evaluate(members, { ...s.base, snap: { ...s.snap, members: true }, cash: 5000, mode: 'earn', target: BROWSE_TARGET });
    expect(asMember.blockers.some((b) => b.kind === 'membership')).toBe(false);
    expect(asMember.checks[0]).toEqual({ text: 'Membership', status: 'ok' });
  });
});

describe('prices: a missing estimate is never a zero, earlier prices are still estimates', () => {
  it('no prices at all: "Estimate unavailable" and locked on the missing price', () => {
    const s = scenario(market(), { bagCoins: 5000, bankCoins: 0 });
    const none = fakePrices({}, 'offline');
    const list = moneyList({ ...s.base, prices: none }, null);
    const cows = byId(list.evals, 'cows-cowhide');
    expect(netText(cows)).toBe('Estimate unavailable');
    expect(badgeOf(cows)).toEqual({ text: 'No price for Cowhide', tone: 'locked' });
    expect(list.ranking.best).toBeNull();
  });

  it('earlier (stale) prices still give ranges, not "unavailable"', () => {
    const s = scenario(market({}, 'stale'), { bagCoins: 5000, bankCoins: 0 });
    const cows = byId(moneyList(s.base, s.assessment).evals, 'cows-cowhide');
    expect(netText(cows)).toMatch(/^\d[\d.]*k?–\d[\d.]*k? gp\/h net$|^\d[\d.]*k? gp\/h net$/);
  });

  it('the coins to start are rounded up, and nothing to pay says so', () => {
    expect(capitalText({ upfront: { setup: 0, minimum: 239.001, firstTrip: 239.001, owned: [] } })).toBe('240 gp to start');
    expect(capitalText({ upfront: { setup: 0, minimum: 0, firstTrip: 0, owned: [] } })).toBe('No coins needed');
  });

  it('a row says the least to start with, the same figure as "Coins to start" in its details (live, 2.72.1: 2,030 in the row, 435 below)', () => {
    expect(capitalText({ upfront: { setup: 0, minimum: 435, firstTrip: 2030, owned: [] } })).toBe('435 gp to start');
    const s = scenario(market(), { bagCoins: 1827, bankCoins: 0, stats: SKILLED, items: { 'Bronze pickaxe': [1, 0], 'Bronze axe': [1, 0] } });
    const list = moneyList(s.base, s.assessment);
    let paid = 0;
    for (const e of list.evals) {
      const check = e.checks.find((c) => c.text.startsWith('Coins to start') || c.text.startsWith('No coins needed to start'));
      if (!check) continue;
      const row = capitalText(e);
      if (row === 'No coins needed') expect(check.text, e.method.id).toBe('No coins needed to start');
      else { paid++; expect(check.text, e.method.id).toContain('about ' + row.replace(' gp to start', ' gp')); }
    }
    expect(paid).toBeGreaterThan(0);
  });
});

describe('search, filters and sort', () => {
  const s = scenario(market(), { bagCoins: 5000, bankCoins: 20000, stats: SKILLED, items: { 'Bronze pickaxe': [1, 0], 'Bronze axe': [1, 0] } });
  const list = moneyList(s.base, s.assessment);
  const all = only({ availableOnly: false });

  it('search finds by name, place and summary', () => {
    const coal = browse(list.evals, list.ranking, { ...all, query: 'coal' }, 'recommended').rows.map((r) => r.evaluation.method);
    expect(coal.map((m) => m.id)).toContain('mine-coal-dwarven');
    expect(coal.every((m) => /coal/i.test(`${m.title} ${m.summary} ${m.spot.label}`))).toBe(true);
    expect(browse(list.evals, list.ranking, { ...all, query: 'falador' }, 'recommended').rows.length).toBeGreaterThan(0);
    expect(browse(list.evals, list.ranking, { ...all, query: 'nothing like this' }, 'recommended').rows).toEqual([]);
  });

  it('each filter keeps only what it says, and the hidden count is the rest', () => {
    const total = list.evals.length;
    for (const [f, ok] of [
      [{ category: 'gathering' }, (r: ReturnType<typeof browse>['rows'][number]) => r.category === 'gathering'],
      [{ noCapital: true }, (r: ReturnType<typeof browse>['rows'][number]) => r.capital === 'No coins needed'],
      [{ relaxedOnly: true }, (r: ReturnType<typeof browse>['rows'][number]) => r.evaluation.method.intensity === 'low'],
    ] as const) {
      const out = browse(list.evals, list.ranking, { ...all, ...f }, 'recommended');
      expect(out.rows.length).toBeGreaterThan(0);
      expect(out.rows.every(ok)).toBe(true);
      expect(out.hidden).toBe(total - out.rows.length);
    }
  });

  it('sorts by profit, by coins to start and by effort; the default order is the ranking', () => {
    const profit = browse(list.evals, list.ranking, all, 'profit').rows.map((r) => r.evaluation.netPerHour!.slow);
    expect([...profit].sort((a, b) => b - a)).toEqual(profit);
    const capital = browse(list.evals, list.ranking, all, 'capital').rows.map((r) => r.evaluation.upfront.minimum);
    expect([...capital].sort((a, b) => a - b)).toEqual(capital);
    const rank = { low: 0, moderate: 1, high: 2 };
    const effort = browse(list.evals, list.ranking, all, 'intensity').rows.map((r) => rank[r.evaluation.method.intensity]);
    expect([...effort].sort((a, b) => a - b)).toEqual(effort);
    const def = browse(list.evals, list.ranking, all, 'recommended').rows.map((r) => r.evaluation.method.id);
    expect(def.slice(0, list.ranking.list.length)).toEqual(list.ranking.list.map((e) => e.method.id));
    expect(browse(list.evals, list.ranking, all, 'recommended').recommended).toBe(list.ranking.best);
  });
});

describe('the details: every requirement and how the player meets it', () => {
  it('levels, a tool held, a fare, a quest and the coins to start, in the catalogue\'s words', () => {
    const s = scenario(market(), { bagCoins: 5000, bankCoins: 0, stats: SKILLED, items: { 'Bronze pickaxe': [1, 0] } });
    const evals = moneyList(s.base, s.assessment).evals;
    const iron = byId(evals, 'mine-iron-dwarven');
    expect(iron.checks).toContainEqual({ text: 'mining 15 (you have 31)', status: 'ok' });
    expect(iron.checks.some((c) => c.status === 'ok' && /pickaxe \(you have one\)/.test(c.text))).toBe(true);
    const collect = byId(evals, 'collect-iron-al-kharid');
    expect(collect.checks).toContainEqual({ text: 'The Al Kharid toll gate, both ways: 20 gp a trip', status: 'info' });
    const shields = byId(evals, 'oziach-shields');
    expect(shields.checks.some((c) => /Dragon Slayer I/.test(c.text) && c.status !== 'ok')).toBe(true);
    for (const e of evals) expect(e.checks.some((c) => /coins needed to start|Coins to start|costs|first batch/.test(c.text)), e.method.id).toBe(true);
  });
});

describe('methods a few levels away (every wiki guide is in the catalogue, unlocked by the levels it lists)', () => {
  it('a method only levels hold back names what to train; any other blocker keeps it plainly locked', () => {
    const level = (skill: string, missing: number) => ({ kind: 'level' as const, text: '', fixable: true, levels: { skill, missing } });
    expect(unlockOf({ eligible: false, blockers: [level('attack', 2), level('mining', 3)] })).toEqual({ text: 'Attack +2, Mining +3', missing: 5 });
    expect(unlockOf({ eligible: false, blockers: [level('attack', 2), { kind: 'quest', text: 'Needs X', fixable: true }] })).toBeNull();
    expect(unlockOf({ eligible: true, blockers: [] })).toBeNull();
  });

  it('the combat level gates a combat card, and a Wilderness method is never the default pick', () => {
    const stats = { ...SKILLED, defence: 20 };
    const s = scenario(market(), { bagCoins: 5000, bankCoins: 20000, stats });
    const list = moneyList(s.base, s.assessment);
    expect(byId(list.evals, 'killing-chaos-dwarves').blockers.find((b) => b.kind === 'level')?.levels)
      .toEqual({ skill: 'combat', missing: 60 - combatLevel(stats)! });
    expect(list.ranking.best?.method.risk).not.toBe('high');
    expect(list.ranking.needsAttention.map((e) => e.method.id)).toContain('collecting-chaos-runes');
  });
});

it('names a training step by its skill, never by its code', () => {
  expect(goalText({ kind: 'shortfall', stepId: 'S0-03', coins: 17_330 })).toBe('Cover the 17,330 gp "Defence training" is short');
});
