import type { Step } from '../src/types';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { allSteps, stepsFor } from '../src/data';
import { emptyProgress, withStep } from '../src/domain/persistence/progress';
import { ownedText, triggerText } from '../src/domain/quests/triggers';
import { APP_PROTOCOL, backoffMs, BRIDGE_PATHS, checkStatus, clearActiveStep, connectEvents, missingWithPlugin, parseNavTarget, parseQuestInstruction, pluginCompat, syncActiveStep, type BridgeEvent, type BridgeTransport } from '../src/services/runeliteBridge';
import { parseEvent } from '../src/services/bridgeEvents';
import { autoCompletes, toInGameTarget } from '../src/domain/guide/inGameTarget';
import { mapPlaces, stepPlaces } from '../src/domain/travel/stepPlaces';
import { stepOrRetired } from './fixtures/retiredSteps';

const step = (id: string): Step => stepOrRetired(id);
const f2p = stepsFor('f2p');

describe('quest instruction status', () => {
  it('a connected plugin at the login screen exposes no stale character facts', async () => {
    const s = await checkStatus({ request: async () => ({ ok: true, status: 200, data: {
      status: 'ok', inGame: false, player: 'Old Hero', stats: { attack: 70 }, xp: { attack: 100000 }, questsDone: ["Cook's Assistant"],
      equipment: [], inventory: [], coins: 500, bankCoins: 2000, questPoints: 50, totalLevel: 900,
      pos: { x: 3200, y: 3200, plane: 0 }, chronicleCharges: 2, spellbook: 0, accountType: 'normal',
    } }), openEvents: () => () => {} });
    expect(s.online).toBe(true);
    expect(s.inGame).toBe(false);
    for (const key of ['player', 'stats', 'xp', 'questsDone', 'gear', 'questPoints', 'totalLevel', 'pos', 'chronicleCharges', 'spellbook', 'accountType'] as const) expect(s[key], key).toBeNull();
  });
  it('accepts a validated identity only while in game and for the active step', async () => {
    const instruction = { stepId: 'S3-04', stageAt: 60, lineIndex: 0, peeking: false };
    const status = async (extra: Record<string, unknown>) => checkStatus({ request: async () => ({ ok: true, status: 200, data: { status: 'ok', inGame: true, activeStepId: 'S3-04', questInstruction: instruction, ...extra } }), openEvents: () => () => {} });
    expect((await status({})).questInstruction).toEqual(instruction);
    expect((await status({ inGame: false })).questInstruction).toBeNull();
    expect((await status({ activeStepId: 'S2-10' })).questInstruction).toBeNull();
    expect((await status({ questInstruction: undefined })).questInstruction).toBeNull();
    expect(parseQuestInstruction({ ...instruction, lineIndex: -1 })).toBeNull();
    expect(parseQuestInstruction({ ...instruction, peeking: 'false' })).toBeNull();
    expect(parseQuestInstruction({ ...instruction, stageAt: 1.2 })).toBeNull();
  });

  it('the Chronicle’s charges: a whole number from 0 to 1000 while in game, otherwise unknown', async () => {
    const status = async (extra: Record<string, unknown>) => checkStatus({ request: async () => ({ ok: true, status: 200, data: { status: 'ok', inGame: true, ...extra } }), openEvents: () => () => {} });
    expect((await status({ chronicleCharges: 12 })).chronicleCharges).toBe(12);
    expect((await status({ chronicleCharges: 0 })).chronicleCharges).toBe(0);
    expect((await status({})).chronicleCharges).toBeNull();
    for (const bad of [1001, -1, 2.5, '12']) expect((await status({ chronicleCharges: bad })).chronicleCharges).toBeNull();
  });
});

/** A transport stub: remembers the requests, the event stream opens and breaks on command. */
function fakeTransport(online = true) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const streams: { onEvent: (e: BridgeEvent) => void; onOpen: () => void; onError: () => void; closed: boolean }[] = [];
  const t: BridgeTransport = {
    async request(method, path, body) {
      calls.push({ method, path, body });
      return online ? { ok: true, status: 200, data: { status: 'ok', inGame: true } } : { ok: false, status: 0 };
    },
    openEvents(onEvent, onOpen, onError) {
      const s = { onEvent, onOpen, onError, closed: false };
      streams.push(s);
      return () => { s.closed = true; };
    },
  };
  return { t, calls, streams };
}

describe('the step target for the game', () => {
  it('an explicit inGame wins: the quest, the dialogue and the auto-mark go as they are', () => {
    const p = toInGameTarget(step('S1-03'))!;
    expect(p.stepId).toBe('S1-03');
    expect(p.title).toBe("Cook's Assistant");
    expect(p.npcNames).toContain('Cook');
    expect(p.dialogChoices).toEqual(["What's wrong?", 'Can I help?']);
    // The quest is the game's signal; the spare pot of flour that Prince Ali Rescue needs goes on top of it (lib/carryover.ts).
    expect(step('S1-03').inGame!.completionTrigger).toEqual({ type: 'QUEST_COMPLETED', questName: "Cook's Assistant" });
    expect(p.completionTrigger).toEqual({ type: 'QUEST_COMPLETED', questName: "Cook's Assistant", items: [{ names: ['Pot of flour'], count: 1 }] });
  });

  it('without inGame — the arrow to the start and the gathering tiles from the step map', () => {
    const p = toInGameTarget({ ...step('S2-04'), inGame: undefined })!;
    expect(p.worldPoint).toMatchObject({ x: 3257, y: 3272, plane: 0 });
    expect(p.groundTiles).toHaveLength(3);
    expect(p.completionTrigger).toBeUndefined();
  });

  it('inGame without a point — the point and tiles still come from the step map, the highlight and the auto-mark from inGame', () => {
    const p = toInGameTarget(step('S2-04'))!;
    expect(p.worldPoint).toMatchObject({ x: 3257, y: 3272, plane: 0 });
    expect(p.groundTiles).toHaveLength(3);
    expect(p.npcNames).toEqual(['Cow']);
    expect(p.completionTrigger).toEqual({ type: 'SKILL_LEVEL', levels: [{ skill: 'magic', level: 25 }] });
  });

  it('a step without a map and a highlight has nothing to show in the game', () => {
    expect(toInGameTarget(step('S1-01'))).toBeNull();
  });

  it('S1-12: the mining spot is the start and the ore rocks are highlighted', () => {
    const p = toInGameTarget(step('S1-12'))!;
    expect(p.objectNames).toEqual(['Copper rocks', 'Tin rocks', 'Iron rocks']);
  });
});

describe('the auto-mark explanation', () => {
  it('one phrase for any condition', () => {
    expect(triggerText({ type: 'QUEST_COMPLETED', questName: "Cook's Assistant" })).toBe('the quest is counted in the game');
    expect(triggerText({ type: 'SKILL_LEVEL', levels: [{ skill: 'fishing', level: 30 }, { skill: 'cooking', level: 30 }] }))
      .toBe('you reach Fishing 30 and Cooking 30 in the game');
    expect(triggerText({ type: 'SKILL_LEVEL', levels: [{ skill: 'fishing', level: 20 }, { skill: 'cooking', level: 15 }], items: [{ names: ['Shrimps', 'Anchovies'], count: 50 }] }))
      .toBe('you reach Fishing 20 and Cooking 15 in the game, and you will have 50 × Shrimps or Anchovies (bag, equipped and bank together)');
    expect(triggerText({ type: 'ITEM_OWNED', items: [{ names: ['Coins'], count: 20000 }] })).toBe('you will have 20,000 × Coins (bag, equipped and bank together)');
    expect(triggerText({ type: 'QUEST_COMPLETED', questName: 'Monkey Madness I', items: [{ names: ['Dragon scimitar'], count: 1 }] }))
      .toBe('the quest is counted in the game, and you will have Dragon scimitar (bag, equipped and bank together)');
    expect(ownedText({ names: ['Map part'], id: 1535, count: 1 })).toBe('Map part');
  });
});

describe('auto-mark triggers on the route', () => {
  const triggers = allSteps.filter((s) => s.inGame?.completionTrigger).map((s) => ({ s, t: s.inGame!.completionTrigger! }));

  it('a quest is counted by its name from the game', () => {
    const quests = triggers.filter(({ t }) => t.type === 'QUEST_COMPLETED');
    expect(quests.length).toBeGreaterThanOrEqual(30);
    for (const { s, t } of quests) {
      // As the step (a dash is a hyphen, as in RuneLite) or as the wiki article of the step: "Triumph at Oziach" is Dragon Slayer I.
      const article = decodeURIComponent((s.wikiUrl ?? '').replace(/^.*\/w\//, '')).replace(/_/g, ' ');
      // RuneLite drops "Freeing" and "Defeating the" from Recipe for Disaster parts and calls the Goblin generals Wartface & Bentnoze.
      const part = s.title.replace(/^Recipe for Disaster\/(Freeing (the )?|Defeating the )?/, 'Recipe for Disaster - ').replace('Goblin generals', 'Wartface & Bentnoze');
      expect([s.title.replace(/ — /g, ' - '), article, part]).toContain(t.questName);
    }
    const names = quests.map(({ t }) => t.questName);
    expect(new Set(names).size).toBe(names.length);
    // The quest alone completes the step: the Rune platebody is an optional extra.
    expect(step('S5-09').inGame!.completionTrigger).toEqual({ type: 'QUEST_COMPLETED', questName: 'Dragon Slayer I' });
    expect(step('S9-05').inGame!.completionTrigger!.questName).toBe("Recipe for Disaster - Another Cook's Quest");
  });

  it('Dragon Slayer I stages — by their own items, map pieces by ID', () => {
    // Not the Maze key alone: it comes with the third of the Guildmaster's five questions. Quest Helper's askedAllQuestions is bits 11-15 of
    // varp 177 cleared; before the questions they are clear too, so the key must be held as well.
    expect(step('S5-01').inGame!.completionTrigger).toEqual({ type: 'VARBIT_CHANGED', varpId: 177, bitMask: 0xf800, targetValue: 0, items: [{ names: ['Maze key'], count: 1 }] });
    // Each piece by its own item ID, or the joined map (which holds all three).
    expect(step('S5-03').inGame!.completionTrigger!.items).toEqual([{ names: ['Map part'], id: 1535, count: 1 }, { names: ['Crandor map'], count: 1 }]);
    expect(step('S5-04').inGame!.completionTrigger!.items).toEqual([{ names: ['Map part'], id: 1537, count: 1 }, { names: ['Crandor map'], count: 1 }]);
    expect(step('S5-05').inGame!.completionTrigger!.items).toEqual([{ names: ['Map part'], id: 1536, count: 1 }, { names: ['Crandor map'], count: 1 }]);
    for (const id of ['S5-03', 'S5-04', 'S5-05']) expect(step(id).inGame!.completionTrigger!.anyOf, id).toBe(true);
    expect(step('S5-08').inGame!.completionTrigger!.items).toEqual([{ names: ["Elvarg's head"], count: 1 }]);
    // The step does not advise paying Wormbrain 10,000 coins — and we do not highlight it in the game.
    expect(step('S5-05').inGame!.dialogChoices ?? []).toEqual([]);
  });

  it('VARBIT_CHANGED is used only for verified milestones: the Guildmaster questions, the Lady Lumbridge fixed, Ned agreeing to sail, Fairytale II permission, the Radimus notes, A Ruff Situation done, the first farming contract, Knight Waves done', () => {
    const varbits = triggers.filter(({ t }) => t.type === 'VARBIT_CHANGED' && t.bitMask === undefined);
    expect(triggers.filter(({ t }) => t.bitMask !== undefined).map(({ s }) => s.id)).toEqual(['S5-01']);
    expect(varbits.map(({ s }) => s.id)).toEqual(['S5-06', 'S5-07', 'S9-03', 'S9-105', 'S9-126', 'S9-136', 'S9-141', 'S9-158']);
    // RuneLite ZEP_MULTI_GNO (varbit 2870) is 1 once the balloon flies to the Grand Tree.
    expect(varbits[7].t).toEqual({ type: 'VARBIT_CHANGED', varbitId: 2870, targetValue: 1, atLeast: true });
    // RuneLite FARMGUILD_CONTRACT_COUNT (varbit 7964) counts completed farming contracts.
    expect(varbits[5].t).toEqual({ type: 'VARBIT_CHANGED', varbitId: 7964, targetValue: 1, atLeast: true });
    // Quest Helper lists A Ruff Situation without a RuneLite quest: its varbit 15889 reaches 120 when it is done.
    expect(varbits[4].t).toEqual({ type: 'VARBIT_CHANGED', varbitId: 15889, targetValue: 120, atLeast: true });
    // Quest Helper: fullyRepairedHull is varbit 1837 = 1; varp 176 is 7 from goToCrandor on (Ned has agreed); Fairytale II value 40.
    expect(varbits[0].t).toEqual({ type: 'VARBIT_CHANGED', varbitId: 1837, targetValue: 1, atLeast: true });
    expect(varbits[1].t).toEqual({ type: 'VARBIT_CHANGED', varpId: 176, targetValue: 7, atLeast: true });
    expect(varbits[2].t).toMatchObject({ varbitId: 2326, targetValue: 40, atLeast: true });
  });

  it('"Done when" with items — the items are in the condition too', () => {
    // Mining 10 is the whole condition: Doric's ore is bought in S2-01.
    expect(step('S1-12').inGame!.completionTrigger).toEqual({ type: 'SKILL_LEVEL', levels: [{ skill: 'mining', level: 10 }] });
    expect(step('S4-03').inGame!.completionTrigger).toEqual({ type: 'SKILL_LEVEL', levels: [{ skill: 'attack', level: 40 }] });
    expect(step('S4-04').inGame!.completionTrigger!.items).toEqual([{ names: ['Lobster'], count: 20 }]);
    expect(step('S1-13').inGame!.completionTrigger).toEqual({ type: 'ITEM_OWNED', items: [{ names: ['Coins'], count: 12000 }] });
  });

  it('shopping steps are counted when everything in the step list is bought', () => {
    for (const id of ['S2-01', 'S3-07', 'S4-05']) {
      const s = step(id);
      const t = s.inGame!.completionTrigger!;
      expect(t.type).toBe('ITEM_OWNED');
      expect(t.items!.map((i) => i.names[0])).toEqual(s.itemsRequired!.map((i) => i.nameEn));
    }
  });
});

describe('requests to the bridge', () => {
  it('"Show in the game" — POST /active-step with the step target', async () => {
    const { t, calls } = fakeTransport();
    expect(await syncActiveStep(step('S1-06'), t)).toBe(true);
    expect(calls).toEqual([{ method: 'POST', path: '/active-step', body: toInGameTarget(step('S1-06')) }]);
    expect(await clearActiveStep(t)).toBe(true);
    expect(calls[1]).toMatchObject({ method: 'POST', path: '/clear' });
  });

  it('the bridge is off — false, without exceptions', async () => {
    const { t } = fakeTransport(false);
    await expect(syncActiveStep(step('S1-03'), t)).resolves.toBe(false);
  });

  it('a step without a target does not go to the bridge', async () => {
    const { t, calls } = fakeTransport();
    expect(await syncActiveStep(step('S1-01'), t)).toBe(false);
    expect(calls).toEqual([]);
  });

  it('events — only JSON with a type field', () => {
    expect(parseEvent('{"type":"STEP_AUTO_COMPLETED","stepId":"S1-03"}')).toEqual({ type: 'STEP_AUTO_COMPLETED', stepId: 'S1-03' });
    expect(parseEvent('ping')).toBeNull();
    expect(parseEvent('{"stepId":"S1-03"}')).toBeNull();
  });
});

describe('the event stream', () => {
  it('pauses grow up to 30 seconds', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 10].map(backoffMs)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });

  it('a break — a pause and a new attempt, a connection — a pause reset, close stops everything', () => {
    const { t, streams } = fakeTransport();
    const timers: { fn: () => void; ms: number; cancelled?: boolean }[] = [];
    const states: boolean[] = [];
    const events: BridgeEvent[] = [];
    const h = connectEvents((e) => events.push(e), (s) => states.push(s), t,
      (fn, ms) => { const x = { fn, ms }; timers.push(x); return x; },
      (x) => { if (x) (x as { cancelled?: boolean }).cancelled = true; });

    expect(streams).toHaveLength(1);
    streams[0].onError();
    streams[0].onError(); // a repeated error of the same stream — not a second attempt
    expect(states).toEqual([false]);
    expect(timers.map((x) => x.ms)).toEqual([1000]);

    timers[0].fn();
    expect(streams).toHaveLength(2);
    streams[1].onOpen();
    streams[1].onEvent({ type: 'STEP_AUTO_COMPLETED', stepId: 'S1-03' });
    expect(states.at(-1)).toBe(true);
    expect(events).toEqual([{ type: 'STEP_AUTO_COMPLETED', stepId: 'S1-03' }]);

    streams[1].onError();
    expect(timers.at(-1)!.ms).toBe(1000); // after a successful connection the pauses start from a second again

    h.close();
    expect(timers.at(-1)!.cancelled).toBe(true);
    streams[1].onEvent({ type: 'STEP_AUTO_COMPLETED', stepId: 'S1-04' });
    expect(events).toHaveLength(1);
  });
});

describe('auto-mark from the game', () => {
  it('marks the completed step only: no route order picks what the game shows next (the committed Decision does)', () => {
    expect(autoCompletes(f2p, emptyProgress(), 'S1-03', new Set())).toBe(true);
  });

  it('a repeat of the same event does nothing', () => {
    expect(autoCompletes(f2p, emptyProgress(), 'S1-03', new Set(['S1-03']))).toBe(false);
  });

  it('an already marked step is left alone', () => {
    const p = withStep(emptyProgress(), 'S1-03', 'done');
    expect(autoCompletes(f2p, p, 'S1-03', new Set())).toBe(false);
  });

  it('another step is shown in the game — the completed one is still marked', () => {
    expect(autoCompletes(f2p, emptyProgress(), 'S1-04', new Set())).toBe(true);
  });

  it('a Members step in F2P mode and an unknown code are ignored', () => {
    expect(autoCompletes(f2p, emptyProgress(), 'S7-04', new Set())).toBe(false);
    expect(autoCompletes(f2p, emptyProgress(), 'S0-00', new Set())).toBe(false);
  });
});

describe('parsing the event stream in the desktop app', () => {
  const require = createRequire(import.meta.url);
  const { sseParser } = require('../electron/runelite-bridge.cjs') as { sseParser: (on: (d: string) => void) => (chunk: string) => void };

  it('the main process lets all the app addresses through to the plugin, and only them', () => {
    const { PATHS } = require('../electron/runelite-bridge.cjs') as { PATHS: Set<string> };
    expect([...PATHS].sort()).toEqual([...BRIDGE_PATHS].sort());
  });

  it('events in pieces, CRLF, ping comments and multi-line data', () => {
    const out: string[] = [];
    const feed = sseParser((d) => out.push(d));
    feed(': ping\n\ndata: {"type":"STATUS",');
    feed('"inGame":true}\r\n\r\ndata: a\ndata: b\n\n');
    expect(out).toEqual(['{"type":"STATUS","inGame":true}', 'a\nb']);
  });
});

describe('starting RuneLite from the desktop app', () => {
  const require = createRequire(import.meta.url);
  const { findClient, versionOf } = require('../electron/runelite-launcher.cjs') as {
    findClient: (dir: string) => { version: string; jars: string[] } | null;
    versionOf: (name: string) => number[];
  };
  const { mkdtempSync, writeFileSync } = require('node:fs') as typeof import('node:fs');
  const { tmpdir } = require('node:os') as typeof import('node:os');
  const { join, basename } = require('node:path') as typeof import('node:path');

  const repo = (names: string[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'rl-repo-'));
    for (const n of names) writeFileSync(join(dir, n), '');
    return dir;
  };

  it('the version from the file name', () => {
    expect(versionOf('client-1.12.39.jar')).toEqual([1, 12, 39]);
    expect(versionOf('runelite-api-1.12.39-runtime.jar')).toEqual([1, 12, 39]);
    expect(versionOf('lwjgl-opengl-3.3.2-natives-windows.jar')).toEqual([3, 3, 2]);
  });

  it('takes all the libraries, and of two versions of one — the new one', () => {
    const dir = repo(['client-1.12.39.jar', 'client-1.12.40.jar', 'injected-client-1.12.40.jar', 'injected-client-1.12.39.jar',
      'runelite-api-1.12.40-runtime.jar', 'gson-2.8.5.jar', 'lwjgl-3.3.2.jar', 'lwjgl-3.3.2-natives-windows.jar']);
    const c = findClient(dir)!;
    expect(c.version).toBe('1.12.40');
    expect(c.jars.map((j) => basename(j)).sort()).toEqual(['client-1.12.40.jar', 'gson-2.8.5.jar', 'injected-client-1.12.40.jar',
      'lwjgl-3.3.2-natives-windows.jar', 'lwjgl-3.3.2.jar', 'runelite-api-1.12.40-runtime.jar']);
  });

  it('without a client or with a client of another version — we do not start', () => {
    expect(findClient(repo(['gson-2.8.5.jar']))).toBeNull();
    expect(findClient(repo(['client-1.12.40.jar', 'injected-client-1.12.39.jar']))).toBeNull();
    expect(findClient(join(tmpdir(), 'no-such-folder'))).toBeNull();
  });

  it('keeps the Jagex Launcher saving the sign-in and notices a new one', () => {
    const { keepSavingLogin, sessionMark, loginRefused } = require('../electron/runelite-launcher.cjs') as {
      keepSavingLogin: (file: string) => boolean; sessionMark: (file: string) => string | null; loginRefused: (log: string) => boolean;
    };
    const { readFileSync } = require('node:fs') as typeof import('node:fs');
    const dir = mkdtempSync(join(tmpdir(), 'rl-login-'));
    const settings = join(dir, 'settings.json'), credentials = join(dir, 'credentials.properties');
    writeFileSync(settings, JSON.stringify({ debug: false, clientArguments: ['--safe'] }));
    expect(keepSavingLogin(settings)).toBe(true);
    expect(keepSavingLogin(settings)).toBe(true);
    expect(JSON.parse(readFileSync(settings, 'utf8'))).toEqual({ debug: false, clientArguments: ['--safe', '--insecure-write-credentials'] });
    expect(keepSavingLogin(join(dir, 'missing.json'))).toBe(false);
    writeFileSync(credentials, '#Do not share\nJX_SESSION_ID=old\n');
    const old = sessionMark(credentials);
    writeFileSync(credentials, '#Do not share\nJX_SESSION_ID=new\n');
    expect(old).toMatch(/^[0-9a-f]{64}$/);
    expect(sessionMark(credentials)).not.toBe(old);
    expect(loginRefused('ERROR injected-client - Client error: Login authentication error. Response code: 401 Unauthorized')).toBe(true);
    expect(loginRefused('INFO injected-client - read 5 credentials from disk')).toBe(false);
  });
});

describe('the handshake of the app and plugin versions', () => {
  it('the plugin comes with the same version and protocol that the app expects', async () => {
    const { readFileSync } = await import('node:fs');
    const java = readFileSync(new URL('../runelite-bridge/src/main/java/com/osrspath/bridge/BridgeServer.java', import.meta.url), 'utf8');
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
    expect(java.match(/PLUGIN_VERSION = "([^"]+)"/)?.[1]).toBe(pkg.version);
    expect(Number(java.match(/int PROTOCOL = (\d+);/)?.[1])).toBe(APP_PROTOCOL);
  });

  it('compatibility: no field — an old plugin, lower — outdated, higher — newer than the app', () => {
    expect(pluginCompat(null)).toBe('legacy');
    expect(pluginCompat(APP_PROTOCOL - 1)).toBe('older');
    expect(pluginCompat(APP_PROTOCOL)).toBe('ok');
    expect(pluginCompat(APP_PROTOCOL + 1)).toBe('newer');
  });
});

describe('the arrow target chosen in the game (protocol 4)', () => {
  it('NAV_SET and /status: a target is accepted only whole and verified', () => {
    expect(parseNavTarget({ label: 'Ned — a house in Draynor Village', x: 3099, y: 3259, plane: 0, npcNames: ['Ned'], stepId: 'S2-10' }))
      .toEqual({ label: 'Ned — a house in Draynor Village', x: 3099, y: 3259, plane: 0, npcNames: ['Ned'], stepId: 'S2-10' });
    expect(parseNavTarget(null)).toBeNull();
    expect(parseNavTarget({ label: '', x: 1, y: 2, plane: 0 })).toBeNull();
    expect(parseNavTarget({ label: 'X', x: 1.5, y: 2, plane: 0 })).toBeNull();
    expect(parseNavTarget({ label: 'X', x: 1, y: 2, plane: 0, npcNames: [5] })).toEqual({ label: 'X', x: 1, y: 2, plane: 0 });
  });

  it('/status: the target in the game — in the app state; an old plugin has no field', async () => {
    const t = (data: unknown): BridgeTransport => ({ request: async () => ({ ok: true, status: 200, data }), openEvents: () => () => {} });
    const now = await checkStatus(t({ status: 'ok', protocol: 4, pluginVersion: '2.11.0', navTarget: { label: 'Joe', x: 3124, y: 3244, plane: 0 } }));
    expect(now.navTarget).toEqual({ label: 'Joe', x: 3124, y: 3244, plane: 0 });
    expect((await checkStatus(t({ status: 'ok', protocol: 3 }))).navTarget).toBeNull();
  });

  it('an old plugin: the app says what it lacks', () => {
    expect(missingWithPlugin(3)).toEqual([
      'the level, XP and time left of every training method on the game screen',
      'the in-game stages of the longest quests',
      'a single state snapshot and the preparation plan on the game screen (readiness percent, "do not take now", recovery mode)',
      'XP, quests and the character name from the game (account sync, profiles, time to the goal)',
      'the "What you need" list on the game screen (a click on a row gives an arrow and the path there)',
    ]);
    expect(missingWithPlugin(4)).toHaveLength(4);
    expect(missingWithPlugin(5)).toHaveLength(3);
    expect(missingWithPlugin(6)).toHaveLength(2);
    expect(missingWithPlugin(null)).toHaveLength(7);
    expect(missingWithPlugin(APP_PROTOCOL)).toEqual([]);
  });
});

describe('step places: where the quest items and NPCs come from — the same in the app and in the game', () => {
  it('Prince Ali Rescue: the quest NPCs and Ned behind the rope, the step point first', () => {
    const p = stepPlaces(step('S2-10'));
    expect(p[0]).toMatchObject({ npc: 'Chancellor Hassan', x: 3298, y: 3163 });
    expect(p.find((q) => q.npc === 'Ned')).toMatchObject({ x: 3099, y: 3259, items: ['Rope'] });
    expect(p.map((q) => q.npc)).toEqual(['Chancellor Hassan', 'Ned', 'Osman', 'Aggie', 'Lady Keli', 'Leela', 'Joe', 'Prince Ali']);
    expect(mapPlaces(step('S2-10')).map((q) => q.label)).toEqual(p.map((q) => q.label));
  });

  it('an item from the step\'s own NPC — at its point, not a second point nearby; one name — different NPCs by step', () => {
    const horacio = stepPlaces(step('S2-06'));
    expect(horacio[0]).toMatchObject({ npc: 'Duke Horacio', items: ['Air talisman'] });
    expect(horacio.filter((q) => q.npc === 'Duke Horacio')).toHaveLength(1);
    // Cook in Below Ice Mountain is the cook of the Blue Moon Inn pub in Varrock, not the cook of Lumbridge Castle.
    expect(stepPlaces(step('S3-04')).find((q) => q.npc === 'Cook')).toMatchObject({ x: 3230, y: 3400 });
    // Drezel in Priest in Peril is in the cell at the top of the temple, in Nature Spirit — under the temple.
    expect(stepPlaces(step('S8-01')).find((q) => q.npc === 'Drezel')).toMatchObject({ x: 3416, y: 3487, plane: 2 });
  });

  it('"gather in the world" items from 2.11.2 have a place: Goblin mail, bones, Glarial\'s pebble; quest NPCs — from the wiki map', () => {
    const at = (id: string, name: string) => stepPlaces(step(id)).find((q) => q.items?.includes(name));
    expect(at('S2-12', 'Goblin mail')).toMatchObject({ label: 'Goblin Village', plane: 0 });
    expect(at('S3-03', 'Bones')).toMatchObject({ x: 3257, y: 3272, npc: 'Cow' });
    expect(at('S7-01', "Glarial's pebble")).toMatchObject({ npc: 'Golrie', x: 2515, y: 9581 });
    expect(stepPlaces(step('S8-05')).find((q) => q.npc === 'Malcolm')).toMatchObject({ x: 3629, y: 3528 });
  });

  it('a shop from the dictionary has a seller — Shop keeper; the step map keeps the earlier order of points', () => {
    expect(stepPlaces(step('S1-02')).find((q) => q.items?.includes('Tinderbox'))).toMatchObject({ label: 'Lumbridge General Store', npc: 'Shop keeper' });
    expect(mapPlaces(step('S4-04')).map((q) => q.label)).toEqual(['The Grand Exchange']);
  });
});

describe('the "OSRS Path" panel in RuneLite: what is needed and the step points (protocol 3)', () => {
  it('S2-03: items with "where to get", points with NPCs and items, the step point is not duplicated', () => {
    const g = toInGameTarget(step('S2-03'))!.guide!;
    expect(g.items.map((i) => i.name)).toEqual(['Onion', 'Eye of newt', "Rat's tail", 'Burnt meat']);
    expect(g.items.find((i) => i.name === 'Eye of newt')).toMatchObject({ id: 221, count: 1, inStep: true });
    expect(g.items.every((i) => i.where)).toBe(true);
    expect(g.places.map((p) => p.label)).toEqual([
      'Hetty — her house in Rimmington', "Rat — Brian's Archery Supplies", 'Onion — the patch north of Rimmington',
      'Eye of newt — Betty, Port Sarim', 'Giant rat — by the Port Sarim chapel',
    ]);
    expect(g.places[0]).toMatchObject({ npc: 'Hetty', x: 2968, y: 3204 });
    expect(g.places[3]).toMatchObject({ npc: 'Betty', items: ['Eye of newt'] });
  });

  it('every step with items or several points has a panel; the plugin limits are respected', () => {
    for (const s of allSteps) {
      const g = toInGameTarget(s)?.guide;
      if ((s.itemsRequired?.length ?? 0) > 0) expect(g, s.id).toBeTruthy();
      if (!g) continue;
      expect(g.items.length).toBeLessThanOrEqual(64);
      for (const i of g.items) expect((i.where ?? '').length, `${s.id} ${i.name}`).toBeLessThanOrEqual(500);
      for (const p of g.places) expect(p.label.length).toBeLessThanOrEqual(200);
    }
  });

  it('a quick option changes the main point and does not assign the step NPC to it', () => {
    const s = step('S2-05');
    const branch = s.branches!.find((b) => b.id === 'varrock-teleport')!;
    const g = toInGameTarget(s, branch)!.guide!;
    expect(g.places[0]).toMatchObject({ x: branch.replacementTarget!.x, y: branch.replacementTarget!.y });
    expect(g.places[0].npc).toBeUndefined();
  });
});

// Shield of Arrav had no stage data until 2.53: the card stayed on "Talk to Reldo" after Reldo was talked to (seen live). It now follows varp 145, the
// Phoenix Gang's variable, which also counts the shared start; the Black Arm Gang's lines are led by places and items. Its walkthrough must still
// arrive whole, both gangs (it once was five paragraphs, two over the 500-character limit and silently dropped).
describe('Shield of Arrav sends its stage table and its whole walkthrough', () => {
  it('stages on varp 145; every walkthrough line fits and both gangs are in it', () => {
    const s = allSteps.find((x) => x.id === 'S3-05')!;
    const g = toInGameTarget(s)!.guide!;
    expect(g.stage).toMatchObject({ kind: 'varp', id: 145 });
    expect(g.stage!.stages.map((st) => st.at)).toEqual([0, 1, 2, 3, 4, 8, 9]);
    const sent = g.steps!;
    expect(sent).toEqual(s.quickSteps);
    expect(Math.max(...sent.map((q) => q.length))).toBeLessThanOrEqual(200);
    for (const who of ['Reldo', 'Baraek', 'Straven', 'Jonny the Beard', 'Charlie the Tramp', 'Katrine', 'Weaponsmaster', 'Haig Halen', 'King Roald']) {
      expect(sent.join('\n'), who).toContain(who);
    }
  });
  it('no step loses a quick-path line to the size limit', () => {
    for (const s of allSteps) {
      for (const q of s.quickSteps ?? []) expect(q.length, `${s.id}: ${q.slice(0, 60)}`).toBeLessThanOrEqual(500);
    }
  });
});
