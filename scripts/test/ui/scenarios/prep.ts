// Preparation and departure: scenarios of the browser suite (npm run test:ui -- --only prep).
import { readFileSync } from 'node:fs';
import type { Browser } from 'playwright';
import { PICKAXES } from '../../../../src/domain/items/toolTiers.ts';
import { BASE, progressBefore, open, settle, expect, noOverflow, reveal, waitFor, text } from '../harness.ts';

async function stockScenarios(browser: Browser) {
  const catalog = JSON.parse(readFileSync(new URL('../../../../src/data/generated/f2p-items.json', import.meta.url), 'utf8')) as { nameEn: string; id: number }[];
  const findLocalItem = (name: string) => catalog.find(item => item.nameEn === name);
  const styles = JSON.parse(readFileSync(new URL('../../../../src/data/generated/styleGear.json', import.meta.url), 'utf8')).ranged as Record<string, { names: string[] }[]>;
  const RANGED_WATCH = [...new Set([...Object.values(styles).flatMap(options => options.flatMap(option => option.names)), 'Longbow', 'Oak longbow', 'Willow longbow', 'Maple longbow'])];
  const stats = { ranged: 1, attack: 40, strength: 40, defence: 1, hitpoints: 30 };
  const equipped = ['Shortbow', 'Leather cowl', 'Leather body', 'Leather chaps', 'Leather vambraces', 'Leather boots'];
  const equipment = equipped.map((name, i) => ({ name, id: findLocalItem(name)?.id ?? 50000 + i, count: 1, slot: ['weapon', 'head', 'body', 'legs', 'hands', 'feet'][i] }));
  // Salmon: the plan trains on giant frogs from Ranged 1 (their bones pay for the arrows), and they hit back. The bank reports every
  // food the kit accepts instead, or the salmon stays unconfirmed and no optional stock is offered.
  const foods = (JSON.parse(readFileSync(new URL('../../../../src/data/generated/threats.json', import.meta.url), 'utf8')).foods as { name: string }[]).map(f => f.name);
  const marketQuotes = Object.fromEntries([...RANGED_WATCH, 'Salmon'].flatMap(name => {
    const id = findLocalItem(name)?.id;
    return id === undefined ? [] : [[name, { id, price: name.endsWith('arrow') ? 1 : 100, limit: name.endsWith('arrow') ? 10000 : 100 }]];
  }));
  for (const cash of [20000, 120]) {
    const gear = { equipment, inventory: [], coins: cash, bankCoins: 0 };
    const items = [...RANGED_WATCH, ...foods].map(name => ({ name, carried: 0, noted: 0, bank: 0 }));
    const { page, errors } = await open(browser, 1280, {
      market: true, marketQuotes, progress: progressBefore('S5-01', { gameMode: 'f2p', levels: stats }),
      localStorage: { 'osrs-put:skill-track': JSON.stringify({ skill: 'ranged', mode: 'f2p', target: 40 }) },
      status: { inGame: true, protocol: 8, player: 'Stock fixture', activeStepId: 'S5-01', stats, ...gear },
      events: [{ type: 'STATS', stats }, { type: 'GEAR', gear }, { type: 'OWNED', bankSeen: true, items }],
    }, '#/shopping');
    await settle(page);
    const stock = page.getByRole('region', { name: 'Optional bank stock' });
    if (cash > 1000) {
      await stock.waitFor();
      expect((await stock.innerText()).includes('Oak shortbow'), 'stock: next bow is offered on the existing shopping trip');
      expect((await stock.innerText()).includes('Willow shortbow'), 'stock: second useful bow is included instead of stopping at a model-rate review');
      const snapshot = await page.evaluate(() => (window as any).__posts.filter((p: any) => p.path === '/prep-plan').at(-1)?.body?.shopping);
      expect(snapshot?.items?.some((i: any) => i.name === 'Oak shortbow'), 'stock: the same optional purchase reaches the in-game exchange list');
      expect(await page.getByRole('region', { name: 'Checkout', exact: true }).getByText('Shortfall', { exact: true }).count() === 0, 'stock: optional purchases do not create a funding shortfall');
      await page.screenshot({ path: 'audit-temp/stock-shopping.png' });
    } else expect(await stock.count() === 0, 'stock: a small budget retains the current kit without optional purchases');
    expect(await noOverflow(page) && errors.length === 0, `stock (${cash}gp): Ledger fits without runtime errors`);
    await page.goto(`${BASE}#/gear`);
    await page.getByRole('region', { name: 'Activity kit' }).waitFor();
    expect((await page.getByRole('region', { name: 'Activity kit' }).innerText()).includes('Ranged'), 'context: Gear uses the followed Ranged plan while the route is active');
    expect(await page.locator('.gear-reco').count() === 0 && !/Cow|attacks with crush/.test(await text(page, '.gear-page .page-head')), 'context: a ranged kit has no unrelated melee comparison');
    expect((await text(page, '.gear-now')).includes('Leather vambraces'), 'context: non-melee equipment includes gloves, not just the six melee slots');
    await page.screenshot({ path: `audit-temp/context-gear-${cash}.png` });
    await page.context().close();
  }
}

async function cleanupScenarios(browser: Browser) {
  const { page, errors } = await open(browser, 1280, {
    progress: progressBefore('S5-01', { gameMode: 'f2p' }),
    status: { stats: { ranged: 12, attack: 40, strength: 44, defence: 44, hitpoints: 40 } },
    events: [{ type: 'STATS', stats: { ranged: 12, attack: 40, strength: 44, defence: 44, hitpoints: 40 } }],
    localStorage: {
      'osrs-put:theme': 'dark', 'osrs-put:look': 'classic', 'osrs-put:solid': '1',
      'osrs-put:text-scale': '1.5', 'osrs-put-settings-tab': 'look',
      'osrs-put:features': JSON.stringify({ compact: true, inspector: true, profitTraining: true, autoPrep: false, keepDefenceOne: true }),
    },
  }, '#/settings');
  expect(await page.getByRole('tab', { name: 'RuneLite', exact: true }).getAttribute('aria-selected') === 'true', 'cleanup: retired saved Appearance tab falls back to RuneLite');
  expect(await page.getByRole('tab', { name: 'Appearance', exact: true }).count() === 0 && await page.getByRole('slider').count() === 0, 'cleanup: Appearance and font sliders are absent');
  expect(await page.getByRole('button', { name: /compact|full workspace|inspector/i }).count() === 0, 'cleanup: legacy saved modes cannot restore retired controls');
  expect(await page.evaluate(() => !document.documentElement.dataset.theme && !document.documentElement.dataset.look && !document.documentElement.style.getPropertyValue('--text-scale')), 'cleanup: retired saved appearance does not change the document');
  // 2.93: Training preferences live on Skills, the helper switches are retired (always on), the version and updates sit at the rail's foot.
  expect(await page.getByRole('tab', { name: 'Training', exact: true }).count() === 0 && await page.getByRole('tab', { name: 'App', exact: true }).count() === 0
    && await page.locator('.settings-advanced').filter({ hasText: 'More helpers' }).count() === 0, 'cleanup: Settings keeps only RuneLite and Progress');
  const version = page.getByRole('group', { name: 'App version' });
  await version.getByRole('button', { name: 'Check', exact: true }).click();
  expect(await page.evaluate(() => Number((window as unknown as { __updateChecks?: number }).__updateChecks)) === 1 && await page.getByRole('button', { name: 'Copy the report', exact: true }).count() === 0, 'cleanup: updates remain functional from the rail and retired Copy Report is absent');
  // The XP/Balanced/Money switch is gone (2.135.0, always Balanced) and its saved value is cleared; the Defence-at-1 preference is retired (2.122).
  await page.goto(`${BASE}#/skills/RA/ranged`);
  await settle(page);
  await page.locator('.training').first().waitFor();
  expect(await page.getByRole('group', { name: 'Training priority' }).count() === 0, 'cleanup: the training priority switch is gone');
  expect(await page.evaluate(() => localStorage.getItem('osrs-put:features')) === null, 'cleanup: the retired training switch is cleared from storage');
  expect(await page.getByRole('checkbox', { name: /Keep Defence/ }).count() === 0, 'cleanup: the retired Defence preference is gone from Skills');
  await page.screenshot({ path: 'audit-temp/cleanup-training-settings.png' });
  await page.goto(`${BASE}#/goals`);
  await settle(page);
  expect(await page.locator('.goals-table').count() === 0 && await page.getByRole('region', { name: 'Quest details' }).count() === 1, 'cleanup: old goals links open the Journal');
  await page.goto(`${BASE}#/skills/RA/ranged`);
  await page.locator('.training').first().waitFor();
  expect(await page.locator('.skill-roadmap').count() === 0 && await page.locator('.training').count() === 1, 'cleanup: Ranged has one personalized plan, not a competing static roadmap');
  await page.screenshot({ path: 'audit-temp/cleanup-ranged-plan.png' });

  let failTiles = true;
  const requested: string[] = [];
  const png = readFileSync(new URL('../../../../public/skill-icons/ranged.png', import.meta.url));
  await page.route(/maps\.runescape\.wiki/, (route) => {
    const url = route.request().url();
    requested.push(url);
    if (process.env.UI_REAL_MAP === '1' && !failTiles) return route.continue();
    if (url.includes('/data/dataloader.json')) return route.fulfill({ json: { baseMaps: [{ mapId: 0, cacheVersion: '2019-10-31_1', bounds: [[1000, 1000], [4300, 13000]] }] } });
    return route.fulfill({ status: failTiles ? 404 : 200, contentType: 'image/png', body: failTiles ? '' : png });
  });
  await page.goto(`${BASE}#/step/S5-01`);
  await page.getByRole('tab', { name: 'Route & game', exact: true }).click();
  await page.getByRole('button', { name: 'Retry map', exact: true }).waitFor();
  expect(await page.locator('.map-preview').count() === 1, 'cleanup: Route has one map preview');
  expect(!(await text(page, '.map-preview')).includes('no connection'), 'cleanup: a missing tile is not labelled an internet failure');
  failTiles = false;
  await page.getByRole('button', { name: 'Retry map', exact: true }).click();
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll<HTMLImageElement>('.map-preview .map-tiles img')];
    return images.length > 0 && images.every((i) => i.complete && i.naturalWidth > 0);
  });
  expect(requested.some((u) => /\/osrs\/tiles\/0_2019-10-31_1\//.test(u) && u.includes('?retry=1')), 'cleanup: retry loads the documented atlas schema');
  await page.getByRole('button', { name: /World map/i }).first().click();
  await page.locator('dialog.map-modal[open]').waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('dialog.map-modal .leaflet-tile')].some((i) => i.complete && i.naturalWidth > 0));
  expect(await page.locator('dialog.map-modal[open]').count() === 1, 'cleanup: full map still loads after preview recovery');
  if (process.env.UI_REAL_MAP === '1') await page.screenshot({ path: 'audit-temp/cleanup-real-wiki-map.png' });
  await page.keyboard.press('Escape');
  expect(await noOverflow(page) && !errors.length, 'cleanup: surviving navigation has no overflow or runtime errors');
  await page.context().close();
}

async function marketPreparationScenarios(browser: Browser) {
  for (const width of [1280]) for (const unavailable of [false, true]) {
    const { page, errors } = await open(browser, width, {
      market: true, marketUnavailable: unavailable,
      progress: progressBefore('S3-01', { gameMode: 'f2p' }),
      localStorage: { 'osrs-put:active-step': 'S3-01' },
      status: { protocol: 8, activeStepId: 'S3-01', coins: 10000, bankCoins: 0 },
      events: [{ type: 'OWNED', bankSeen: true, items: [{ name: 'Clay', carried: 0, noted: 0, bank: 0 }] }],
    }, '#/step/S3-01');
    // The quest's items are on the Preparation ribbon. The quote is checked on Doric's 6 Clay.
    await reveal(page, '.quest-supply-list');
    const supplies = page.locator('.quest-supply-list');
    const quote = unavailable ? /^Price unavailable$/ : /^GE estimate: ≈ ([\d,]+) gp \((\d+) each\)$/;
    await supplies.locator('li', { hasText: 'Clay' }).getByText(quote).waitFor({ timeout: 6000 });
    const clay = await supplies.locator('li', { hasText: 'Clay' }).getByText(quote).allInnerTexts();
    const parts = clay[0]?.match(quote);
    expect(clay.length === 1 && (unavailable || Number(parts![1].replace(/,/g, '')) === 6 * Number(parts![2])),
      'market preparation (' + width + ', unavailable=' + unavailable + '): one supporting estimate, multiplied from the current quote');
    await settle(page);
    const price = await page.evaluate(() => {
      const w = window as unknown as { __posts: { path: string; body?: { plan?: { lines: { name: string; price?: string }[] } } }[] };
      return w.__posts.filter(p => p.path === '/prep-plan').at(-1)?.body?.plan?.lines.find(l => l.name === 'Clay')?.price;
    });
    expect(unavailable ? price === 'Price unavailable' : price === clay[0],
      'market preparation (' + width + ', unavailable=' + unavailable + '): the game receives the same estimate or honest absence');
    expect(!(await page.locator('main').innerText()).includes('26 Sep 2026'), 'market preparation (' + width + '): no historical route price date');
    expect(await noOverflow(page) && !errors.length, 'market preparation (' + width + '): no overflow or console errors');
    await page.context().close();
  }
}

async function toolProofScenarios(browser: Browser) {
  for (const width of [1280]) {
    const rows = PICKAXES.map(name => ({ name, carried: 0, noted: 0, bank: 0, exactCarried: 0, exactNoted: 0, exactBank: 0 }));
    const { page, errors } = await open(browser, width, {
      progress: progressBefore('S2-07', { gameMode: 'f2p' }),
      localStorage: { 'osrs-put:active-step': 'S2-07' },
      status: { protocol: 8, stats: { mining: 6 }, activeStepId: 'S2-07' },
      events: [{ type: 'STATS', stats: { mining: 6 } }, { type: 'OWNED', bankSeen: true, items: [rows[0]] }],
    }, '#/step/S2-07');
    const line = () => page.evaluate(() => {
      const posts = (window as unknown as { __posts: { path: string; body?: { plan?: { lines: { name: string; where: string; action?: string }[] } } }[] }).__posts;
      return posts.filter(p => p.path === '/prep-plan').at(-1)?.body?.plan?.lines.find(l => l.name === 'Bronze pickaxe');
    });
    await settle(page);
    const unreported = await line();
    if (!unreported) console.log('tool proof: missing snapshot line', await page.evaluate(() => (window as unknown as { __posts: unknown[] }).__posts.slice(-8)));
    expect(unreported?.where === 'UNKNOWN' && !/^(Buy|Withdraw) /i.test(unreported.action ?? ''), `tool proof (${width}): an absent bronze tier cannot invent a purchase while another usable tier is unread`);
    const banked = [rows[0], { ...rows[1], bank: 1, exactBank: 1 }];
    await page.evaluate(items => (window as unknown as { __emit: (e: unknown) => void }).__emit({ type: 'OWNED', bankSeen: true, items }), banked);
    await settle(page);
    expect((await line())?.where === 'BANK', `tool proof (${width}): confirmed banked stock can cover the goal without checking every other tier`);
    await page.evaluate(items => (window as unknown as { __emit: (e: unknown) => void }).__emit({ type: 'OWNED', bankSeen: true, items }), rows);
    await settle(page);
    expect((await line())?.where === 'MISSING', `tool proof (${width}): checking every eligible tier establishes a genuine shortage`);
    const held = rows.map(r => r.name === 'Iron pickaxe' ? { ...r, carried: 1, exactCarried: 1 } : r);
    await page.evaluate(items => (window as unknown as { __emit: (e: unknown) => void }).__emit({ type: 'OWNED', bankSeen: true, items }), held);
    await settle(page);
    expect((await line())?.where === 'INVENTORY', `tool proof (${width}): the owned usable tier clears the preparation action`);
    expect(await noOverflow(page) && !errors.length, `tool proof (${width}): no overflow or console errors`);
    await page.context().close();
  }
}

async function rangedPreparationScenarios(browser: Browser) {
  for (const width of [1280]) {
    const stats = { ranged: 1, defence: 1, hitpoints: 30 };
    const weapon = { id: 841, name: 'Shortbow', slot: 'weapon', count: 1 };
    const arrow = { id: 882, name: 'Bronze arrow', slot: 'ammo', count: 1 };
    const clothes = ['Leather cowl', 'Leather body', 'Leather chaps', 'Leather vambraces', 'Leather boots'].map((name, i) => ({ id: 50000 + i, name, slot: ['head', 'body', 'legs', 'hands', 'feet'][i], count: 1 }));
    const gear = { equipment: [weapon, arrow], inventory: [], coins: 1000, bankCoins: 0 };
    const names = ['Maple shortbow', 'Maple longbow', 'Willow shortbow', 'Willow longbow', 'Oak shortbow', 'Oak longbow', 'Shortbow', 'Longbow', 'Adamant arrow', 'Mithril arrow', 'Steel arrow', 'Iron arrow', 'Bronze arrow', 'Salmon', 'Tuna', 'Lobster', 'Swordfish', ...clothes.map(c => c.name), 'Coif', 'Studded body', 'Studded chaps', "Green d'hide body", "Green d'hide chaps", "Green d'hide vambraces", 'Amulet of power', 'Amulet of accuracy'];
    const items = names.map(name => ({ name, carried: name === 'Shortbow' ? 1 : name === 'Bronze arrow' ? 100 : 0, noted: 0, bank: name === 'Salmon' ? 10 : clothes.some(c => c.name === name) ? 1 : 0 }));
    const { page, errors } = await open(browser, width, {
      market: true, progress: progressBefore('S5-01', { gameMode: 'f2p', levels: stats }),
      localStorage: { 'osrs-put:active-step': 'S5-01' },
      status: { protocol: 8, inGame: true, player: 'Ranged Preparation', activeStepId: 'S5-01', stats, ...gear },
      events: [{ type: 'STATS', stats }, { type: 'GEAR', gear }, { type: 'OWNED', bankSeen: true, items }],
    }, '#/skills/RA/ranged');
    const snapshot = () => page.evaluate(() => (window as unknown as { __posts: { path: string; body: any }[] }).__posts.filter(p => p.path === '/prep-plan').at(-1)?.body);
    // The Train button starts the engine session for Ranged; the quest route waits on Dragon Slayer I.
    await page.getByRole('tab', { name: 'Train', exact: true }).click();
    await page.locator('.training-follow').click();
    await waitFor(page, '.tracked-skill', 5000);
    await settle(page);
    const initial = await snapshot();
    expect(/Train ranged to 5 at /.test(JSON.stringify(initial?.step?.guide?.steps)), `ranged (${width}): the actual game guide stops at the first bow milestone, not40`);
    // Seagulls cost a few arrows an hour, under the plus-or-zero rule's break-even share of the coin rate (owner, 2026-11-23), and cannot hit back.
    expect(initial?.step?.npcNames?.includes('Seagull') && initial.step.worldPoint?.label?.includes('Port Sarim'), `ranged (${width}): a beginner trains on the Wiki's seagulls, which cannot hit back, not ogresses`);
    expect(initial?.step?.checklist?.some((r: any) => r.name === 'Bronze arrow' && r.count === 100 && r.equip) && initial.plan?.lines?.find((r: any) => r.name === 'Bronze arrow')?.where !== 'EQUIPPED', `ranged (${width}): one worn arrow cannot satisfy the starter stack`);
    expect(clothes.every(c => initial?.step?.checklist?.some((r: any) => r.name === c.name && r.equip) && initial.plan?.lines?.find((r: any) => r.name === c.name)?.where === 'BANK'), `ranged (${width}): the whole owned ranged outfit is prepared from the bank`);
    const equipped = { ...gear, equipment: [weapon, { ...arrow, count: 100 }, ...clothes] };
    await page.evaluate(g => { const w = window as unknown as { __status: Record<string, unknown>; __emit: (e: unknown) => void }; w.__status = { ...w.__status, ...g }; w.__emit({ type: 'GEAR', gear: g }); }, equipped);
    await settle(page);
    const ready = await snapshot();
    expect(ready?.plan?.lines?.find((r: any) => r.name === 'Bronze arrow')?.where === 'EQUIPPED', `ranged (${width}): a GEAR-only quantity update reaches the canonical preparation snapshot`);
    expect(clothes.every(c => ready?.plan?.lines?.find((r: any) => r.name === c.name)?.where === 'EQUIPPED'), `ranged (${width}): actual equipped outfit clears its preparation lines`);
    // Known HP/Defence are needed for personalized recovery; prices and owned food make the frog kit practical, and its big
  // bones beat the monks from Ranged 20 (acceptance S05: no fixed bracket).
    for (const [level, npc] of [[20, 'Giant frog'], [26, 'Giant frog'], [30, 'Giant frog']] as const) {
      await page.evaluate(s => { const w = window as unknown as { __status: Record<string, unknown>; __emit: (e: unknown) => void }; w.__status = { ...w.__status, stats: s }; w.__emit({ type: 'STATS', stats: s }); }, { ranged: level, defence: 1, hitpoints: 30 });
      await settle(page);
      const current = await snapshot();
      expect(JSON.stringify(current?.step?.npcNames) === JSON.stringify([npc]) && !current?.step?.worldPoint?.label?.includes('Corsair'), `ranged (${width}, level${level}): method, scenery and destination advance together`);
      expect(current?.step?.checklist?.some((r: any) => r.name === (level >= 30 ? 'Maple shortbow' : 'Willow shortbow') && r.equip), `ranged (${width}, level${level}): the current bow unlock is actual preparation`);
      // Training food is only a suggestion (owner report 2026-11-08: the HUD asked for "Salmon or similar 0/10" on Ranged training).
      if (level === 26) expect(!current?.step?.checklist?.some((r: any) => r.name === 'Salmon') && !current?.plan?.lines?.some((r: any) => r.name === 'Salmon'), `ranged (${width}): the later combat method does not require the guide's food`);
    }
    // The desktop shows the session's method on the skill's Train tab.
    await page.evaluate(() => { location.hash = '#/skills/RA/ranged'; });
    await page.getByRole('tab', { name: 'Train', exact: true }).click();
    await reveal(page, '.training:visible');
    expect((await text(page, '.training:visible')).includes('Giant frogs'), `ranged (${width}): the visible desktop advice matches the game target`);
    await page.screenshot({ path: `audit-temp/ranged-kit-${width}.png` });
    expect(await noOverflow(page) && !errors.length, `ranged (${width}): no overflow or runtime errors`);
    await page.evaluate(() => { location.hash = '#/skills'; });
    await page.locator('.skill-tile a[href$="/ranged"]').click();
    expect(await page.locator('.skill-detail details').count() === 0, `ranged (${width}): the Train view gains no disclosure stack`);
    await page.getByRole('tab', { name: 'Plan', exact: true }).click();
    const goalText = await text(page, '.training-analysis');
    expect(goalText.includes('Conditional goal supplies (estimate)') && goalText.includes('Salmon') && goalText.includes('arrow'), `ranged (${width}): Plan exposes the complete staged ammunition and food estimate`);
    expect(goalText.includes('assumes safe arrow recovery') && goalText.includes('Future funding and product sales are not assumed'), `ranged (${width}): pickup and funding assumptions stay explicit`);
    expect(await noOverflow(page) && !errors.length, `ranged (${width}): goal estimates fit the accepted Ledger`);
    await page.screenshot({ path: `audit-temp/ranged-goal-plan-${width}.png` });
    await page.evaluate(() => { (window as any).__trainingMain = document.getElementById('main'); });
    await page.getByRole('tab', { name: 'Train', exact: true }).click();
    await page.locator('.training-follow').click();
    await waitFor(page, '.tracked-skill', 5000);
    await settle(page);
    const followed = await snapshot();
    expect(followed?.step?.stepId === 'S0-04' && !followed.skillPath && followed.step.checklist?.some((r: any) => r.name === 'Maple shortbow'), `ranged (${width}): the real Train button starts a prepared engine session, not a temporary location arrow`);
    expect(followed?.plan?.stepId === 'S0-04' && !followed.step.completionTrigger, `ranged (${width}): the followed skill has canonical preparation without writing synthetic quest completion`);
    expect(await page.evaluate(() => (window as any).__trainingMain === document.getElementById('main')), `ranged (${width}): starting training preserves the app tree and existing UI state`);
    expect((await page.locator('.step-view').count()) === 0 && await noOverflow(page) && !errors.length, `ranged (${width}): the active skill replaces the quest workspace without a second guide or overflow`);
    await page.screenshot({ path: `audit-temp/ranged-guided-session-${width}.png` });
    await page.getByRole('button', { name: 'Back to the quest route', exact: true }).click();
    await settle(page);
    expect((await snapshot())?.step?.stepId === 'S5-01', `ranged (${width}): stopping restores the retained quest route`);
    expect(await page.evaluate(() => (window as any).__trainingMain === document.getElementById('main')), `ranged (${width}): stopping training preserves the app tree`);
    await page.context().close();
    const restarted = await open(browser, width, {
      market: true, progress: progressBefore('S5-01', { gameMode: 'f2p', levels: stats }),
      localStorage: { 'osrs-put:active-step': 'S5-01', 'osrs-put:skill-track': JSON.stringify({ skill: 'ranged', mode: 'fast', freeOnly: true }) },
      status: { protocol: 8, inGame: true, player: 'Ranged Preparation', activeStepId: 'S5-01', stats, ...gear },
      events: [{ type: 'STATS', stats }, { type: 'GEAR', gear }, { type: 'OWNED', bankSeen: true, items }],
    }, '#/skills/RA/ranged');
    // The Train button starts the engine session for Ranged; the quest route waits on Dragon Slayer I.
    await restarted.page.getByRole('tab', { name: 'Train', exact: true }).click();
    await restarted.page.locator('.training-follow').click();
    await waitFor(restarted.page, '.tracked-skill', 5000);
    await settle(restarted.page);
    const last = () => restarted.page.evaluate(() => (window as unknown as { __posts: { path: string; body: any }[] }).__posts.filter(p => p.path === '/prep-plan').at(-1)?.body);
    expect((await last())?.step?.stepId === 'S0-04' && !(await last())?.skillPath && /to 5/.test((await last())?.step?.goal), `ranged (${width}): an old saved Wiki-follow setting opens the current engine leg on Train, never seagulls to40`);
    await restarted.page.evaluate(() => {
      const w = window as unknown as { __status: Record<string, unknown>; __emit: (e: unknown) => void };
      const stats = { ranged: 20, defence: 1, hitpoints: 30 };
      w.__status = { ...w.__status, stats }; w.__emit({ type: 'STATS', stats });
    });
    await settle(restarted.page);
    const advanced = await last();
    expect(advanced?.step?.stepId === 'S0-04' && !advanced.step.npcNames?.includes('Seagull') && advanced.step.checklist?.some((i: any) => i.name === 'Willow shortbow'), `ranged (${width}): the followed session advances its trainer and required bow on a real-level event without another click`);
    expect(await noOverflow(restarted.page) && !restarted.errors.length, `ranged (${width}): restored session has no overflow or runtime errors`);
    await restarted.page.evaluate(() => {
      const w = window as unknown as { __status: Record<string, unknown>; __emit: (e: unknown) => void };
      const stats = { ranged: 40, defence: 1, hitpoints: 30 };
      w.__status = { ...w.__status, stats }; w.__emit({ type: 'STATS', stats });
    });
    await settle(restarted.page);
    // While F2P quests remain, a reached goal hands back to the quest route by itself: no second click.
    expect((await last())?.step?.stepId === 'S5-01' && !(await restarted.page.locator('.tracked-skill').count()),
      `ranged (${width}): the actual level 40 event returns to the quest route without a click`);
    await restarted.page.context().close();
    const poorStats = { ...stats, ranged: 20, attack: 30, strength: 21, mining: 18, woodcutting: 15 };
    const poorGear = { ...gear, coins: 0, bankCoins: 0 };
    const poor = await open(browser, width, {
      market: true, progress: progressBefore('S5-01', { gameMode: 'f2p', levels: poorStats, sellRestrictions: 'lifted' }),
      marketQuotes: { 'Willow shortbow': { id: 849, price: 100 } },
      localStorage: { 'osrs-put:active-step': 'S5-01', 'osrs-put:skill-track': JSON.stringify({ skill: 'ranged', mode: 'fast', freeOnly: true }) },
      status: { protocol: 8, inGame: true, player: 'Range Fund', activeStepId: 'S5-01', stats: poorStats, questPoints: 40, totalLevel: 200, pos: { x: 3093, y: 3495, plane: 0 }, ...poorGear },
      events: [{ type: 'STATS', stats: poorStats }, { type: 'GEAR', gear: poorGear }, { type: 'OWNED', bankSeen: true, items }],
    }, '#/');
    await waitFor(poor.page, '.funding-card.is-running', 12000).catch(async error => {
      await poor.page.screenshot({ path: `audit-temp/ranged-funding-failure-${width}.png` });
      throw new Error(`${String(error)}\n${await poor.page.locator('.tracked-skill').innerText()}`);
    });
    const poorSnapshot = () => poor.page.evaluate(() => (window as unknown as { __posts: { path: string; body: any }[] }).__posts.filter(p => p.path === '/prep-plan').at(-1)?.body);
    await settle(poor.page);
    expect(Boolean((await poorSnapshot())?.funding?.action) && (await poorSnapshot())?.step?.stepId === 'S0-04', `ranged (${width}): a confirmed kit shortfall automatically starts the existing earning guide for the same skill session`);
    await poor.page.locator('.funding-card.is-running').getByRole('button', { name: 'Cancel', exact: true }).click();
    await settle(poor.page);
    expect(await poor.page.locator('.funding-card.is-running').count() === 0, `ranged (${width}): cancelling the earning detour does not immediately restart it`);
    await poor.page.evaluate(g => {
      const w = window as unknown as { __status: Record<string, unknown>; __emit: (e: unknown) => void };
      w.__status = { ...w.__status, ...g }; w.__emit({ type: 'GEAR', gear: g });
    }, { ...poorGear, coins: 100000 });
    await settle(poor.page);
    expect(!(await poorSnapshot())?.funding && (await poorSnapshot())?.plan?.stepId === 'S0-04', `ranged (${width}): available funds return to the same preparation flow`);
    expect(await noOverflow(poor.page) && !poor.errors.length, `ranged (${width}): funding handover has no overflow or runtime errors`);
    await poor.page.context().close();
  }
}

async function nonCombatPreparationScenarios(browser: Browser) {
  const stats = { mining: 1, smithing: 1, attack: 1, strength: 1, defence: 1, hitpoints: 10 };
  const gear = { equipment: [], inventory: [{ id: 1265, name: 'Bronze pickaxe', count: 1 }], coins: 0, bankCoins: 0 };
  const items = PICKAXES.map(name => ({ name, carried: name === 'Bronze pickaxe' ? 1 : 0, noted: 0, bank: name === 'Mithril pickaxe' ? 1 : 0 }));
  const mock = {
    market: true, progress: progressBefore('S2-07', { gameMode: 'f2p', levels: stats }),
    localStorage: { 'osrs-put:active-step': 'S2-07' },
    status: { protocol: 8, inGame: true, player: 'Preparation Target', activeStepId: 'S2-07', questsDone: [], stats, ...gear },
    events: [{ type: 'STATS', stats }, { type: 'GEAR', gear }, { type: 'OWNED', bankSeen: true, items }],
  };
  {
    const { page, errors } = await open(browser, 1280, mock, '#/skills/MI/mining?goal=10');
    await page.locator('.training-follow').waitFor();
    expect((await text(page, 'h1')).includes('Goal 10'), 'Preparation: Mining10 opens directly instead of the default45 checkpoint');
    await page.locator('.training-follow').click();
    await page.locator('.tracked-skill').waitFor();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('osrs-put:planning-intent') ?? '{}').intent?.training?.target === 10);
    await page.evaluate(() => { location.hash = '#/skills/MI/mining?goal=15'; });
    await page.locator('h1').filter({ hasText: 'Goal 15' }).waitFor();
    await page.locator('.training-follow').click();
    await page.locator('.tracked-skill').waitFor();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('osrs-put:planning-intent') ?? '{}').intent?.training?.target === 15);
    expect(true, 'Preparation: following a new target updates an already followed skill');
    await page.getByRole('button', { name: 'Back to the quest route', exact: true }).click();
    await page.waitForFunction(() => (window as any).__posts.filter((post: any) => post.path === '/prep-plan').at(-1)?.body?.step?.stepId === 'S2-07');
    await page.evaluate(next => {
      const w = window as any; w.__status = { ...w.__status, stats: next }; w.__emit({ type: 'STATS', stats: next });
      location.hash = '#/skills/MI/mining?goal=25';
    }, { ...stats, mining: 21 });
    await page.locator('.training-follow').waitFor();
    await page.locator('.training-follow').click();
    await page.locator('.tracked-skill').waitFor();
    await page.waitForFunction(() => (window as any).__posts.filter((post: any) => post.path === '/prep-plan').at(-1)?.body?.step?.guide?.items?.some((item: any) => item.name === 'Mithril pickaxe'));
    expect((await text(page, '.tracked-skill')).includes('Mithril pickaxe'), 'Preparation: the owned usable pickaxe is named even with Attack1');
    expect(await noOverflow(page) && !errors.length, 'Preparation: exact goals and owned tools fit the accepted Ledger');
    await page.screenshot({ path: 'audit-temp/peaceful-preparation-1280.png' });
    await page.context().close();
  }
  {
    const { page, errors } = await open(browser, 1280, mock, '#/skills/SM/smithing?goal=29');
    await page.getByRole('button', { name: 'Open quest guide', exact: true }).waitFor();
    expect((await text(page, '.training')).includes("The Knight's Sword"), 'Smithing: the 29 goal offers its actual XP quest rather than a bronze grind');
    await page.getByRole('button', { name: 'Open quest guide', exact: true }).click();
    await page.waitForFunction(() => location.hash === '#/step/S2-07' && (window as any).__posts.filter((post: any) => post.path === '/prep-plan').at(-1)?.body?.step?.stepId === 'S2-07');
    const progress = await page.evaluate(() => JSON.parse(localStorage.getItem('osrs-put:progress') ?? '{}'));
    expect(!progress.steps?.['S2-07'] && progress.levels?.smithing === 1, 'Smithing: opening the real quest guide awards neither XP nor quest completion');
    expect(await page.locator('.tracked-skill').count() === 0 && !errors.length, 'Smithing: the existing quest route starts without a parallel training engine');
    await page.context().close();
  }
}

async function magicPreparationScenarios(browser: Browser) {
  const width = 1280, stats = { magic: 3, defence: 10, hitpoints: 24, smithing: 15 };
  const clothes = ['Blue wizard hat', 'Blue wizard robe', 'Amulet of magic'];
  const names = (JSON.parse(readFileSync(new URL('../../../../src/data/generated/gear.json', import.meta.url), 'utf8')) as { items: { name: string }[] }).items.map(item => item.name);
  const items = [...new Set([...names, 'Air rune', 'Mind rune', 'Water rune', 'Earth rune', 'Fire rune', 'Nature rune', 'Trout', 'Salmon', 'Tuna', 'Lobster', 'Swordfish'])].map(name => ({
    name, carried: ['Air rune', 'Mind rune'].includes(name) ? 1000 : name === 'Trout' ? 5 : name === 'Staff of fire' ? 1 : 0,
    noted: 0, bank: clothes.includes(name) ? 1 : 0,
  }));
  const gear = { equipment: [{ id: 1387, name: 'Staff of fire', slot: 'weapon', count: 1 }], inventory: [
    { id: 556, name: 'Air rune', count: 1000 }, { id: 558, name: 'Mind rune', count: 1000 }, { id: 333, name: 'Trout', count: 5 },
  ], coins: 0, bankCoins: 0 };
  const { page, errors } = await open(browser, width, {
    market: true, progress: progressBefore('S5-01', { gameMode: 'f2p', levels: stats }),
    localStorage: { 'osrs-put:active-step': 'S5-01' },
    status: { protocol: 8, inGame: true, player: 'Magic Prep', activeStepId: 'S5-01', stats, ...gear },
    events: [{ type: 'STATS', stats }, { type: 'GEAR', gear }, { type: 'OWNED', bankSeen: true, items }],
  }, '#/skills/MA/magic');
  await page.getByRole('tab', { name: 'Calculator', exact: true }).click();
  await page.getByLabel('Goal', { exact: true }).fill('6');
  await page.getByRole('button', { name: 'Follow to level 6', exact: true }).click();
  await page.locator('.tracked-skill').waitFor();
  const snapshot = () => page.evaluate(() => (window as any).__posts.filter((post: any) => post.path === '/prep-plan').at(-1)?.body);
  await page.waitForFunction(() => (window as any).__posts.filter((post: any) => post.path === '/prep-plan').at(-1)?.body?.step?.stepId === 'S0-06');
  const first = await snapshot();
  expect(/to 5/.test(first.step.goal), 'Magic: the first action ends at the next real spell milestone');
  expect(first.step.checklist.some((item: any) => item.name === 'Mind rune') && first.step.checklist.some((item: any) => item.name === 'Air rune'), 'Magic: the followed session carries the actual casting ingredients');
  expect(clothes.every(name => first.step.watchItems.includes(name)), 'Magic: bank scanning requests the verified robe, hat and amulet options');
  expect(!first.step.completionTrigger && !first.skillPath, 'Magic: the canonical prepared step replaces the old Wiki path without synthetic completion');
  await page.evaluate(next => {
    const w = window as any; w.__status = { ...w.__status, stats: next }; w.__emit({ type: 'STATS', stats: next });
  }, { ...stats, magic: 5 });
  await page.waitForFunction(() => /to 6/.test((window as any).__posts.filter((post: any) => post.path === '/prep-plan').at(-1)?.body?.step?.goal ?? ''));
  expect((await snapshot()).step.stepId === 'S0-06', 'Magic: the real level update advances the same session to its next leg');
  expect(await noOverflow(page) && !errors.length, 'Magic: the staged guide fits the accepted Ledger without runtime errors');
  await page.screenshot({ path: 'audit-temp/magic-guided-session-1280.png' });
  await page.getByRole('button', { name: 'Back to the quest route', exact: true }).click();
  await page.waitForFunction(() => (window as any).__posts.filter((post: any) => post.path === '/prep-plan').at(-1)?.body?.step?.stepId === 'S5-01');
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('osrs-put:progress') ?? '{}'))).steps?.['S5-01'] !== 'done', 'Magic: stopping restores the quest without awarding the uncompleted Magic55 goal');
  await page.context().close();
}

// The auto queue of the preparation: it sets the arrow to the bank for a Knife by itself, remembers the trip, survives a reload;
// the player cleared the arrow — the queue is paused, "Continue" brings it back.
async function autoQueue(browser: Browser) {
  const width = 1100;
  const { page, errors } = await open(browser, width, {
    progress: progressBefore('S9-01'),
    status: { stats: { crafting: 40, woodcutting: 40 } },
    // The game follows S9-01, so the prep machine runs under it whatever the Decision ranks first.
    localStorage: { 'osrs-put:active-step': 'S9-01' },
    events: [{ type: 'STATS', stats: { crafting: 40, woodcutting: 40 } }, { type: 'OWNED', bankSeen: true, items: [{ name: 'Knife', carried: 0, noted: 0, bank: 1 }] }],
  }, '#/step/S9-01');
  type Post = { path: string; body: Record<string, unknown> };
  const posts = () => page.evaluate(() => (window as unknown as { __posts: Post[] }).__posts);
  // The link with the game and the bank do not arrive at once — we wait until the queue starts a trip.
  await page.waitForFunction(() => (window as unknown as { __posts: Post[] }).__posts.some((p) => p.path === '/nav-target'), null, { timeout: 10000 }).catch(() => undefined);
  await settle(page);
  const nav = (await posts()).filter((p) => p.path === '/nav-target').pop()?.body;
  expect(nav?.itemName === 'Knife' && nav?.stepId === 'S9-01', 'auto queue: the arrow leads to the bank for a Knife by itself');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('osrs-put:prep') ?? '{}') as { stack?: { sourceStepId: string; detourId: string }[] });
  expect(saved.stack?.length === 1 && saved.stack[0].detourId === 'bank', 'auto queue: the trip started by itself and was remembered');
  expect((await text(page, '.prep-route')).includes('Preparation underway'), 'auto queue: the preparation block says "Preparation underway"');
  const navCount = (await posts()).filter((p) => p.path === '/nav-target').length;
  await settle(page);
  expect((await posts()).filter((p) => p.path === '/nav-target').length === navCount, 'auto queue: the arrow is not jerked in circles');
  await page.reload();
  await settle(page);
  expect((await text(page, '.prep-route')).includes('Preparation underway'), 'auto queue: after a reload the trip is still going');
  expect(!errors.length, `auto queue: no console errors ${errors.join('; ')}`);
  await page.context().close();
}

// "One trip": the bank is open, the items of the step and the nearest ones are missing — what to take now, meanwhile and later; the unknown — separately.
async function oneTrip(browser: Browser) {
  const width = 1100;
  const route = JSON.parse(readFileSync(new URL('../../../../src/data/authored/steps.json', import.meta.url), 'utf8')) as { id: string; itemsRequired?: { nameEn: string; amount: string | number; inStep?: boolean }[] }[];
  const at = route.findIndex((x) => x.id === 'S2-10');
  const names = route.slice(at, at + 4).flatMap((x) => (x.itemsRequired ?? []).filter((i) => !i.inStep).map((i) => i.nameEn));
  const { page, errors } = await open(browser, width, {
    progress: progressBefore('S2-10'),
    status: { protocol: 5, pluginVersion: '2.13.0', pos: { x: 3222, y: 3218, plane: 0 }, stats: {}, coins: 100, bankCoins: 0, equipment: [], inventory: [] },
    events: [{ type: 'OWNED', bankSeen: true, items: [...new Set(names)].map((n) => ({ name: n, carried: 0, noted: 0, bank: 0 })) }],
  }, '#/step/S2-10');
  // The preparation of the next steps lives in the Preparation view of the workspace.
  await waitFor(page, '.one-trip', 5000);
  const trip = await text(page, '.one-trip');
  expect(trip.includes('The trip') && trip.includes('Open the shopping list'), 'the trip: the steps ahead and a link to shopping');
  expect(/ready \d+%/.test(trip) && trip.includes('critical'), 'the trip: the readiness in percent and the number of critical ones');
  const list = await text(page, '.quest-supply-list');
  expect(list.includes('Missing') && /Buy|Take|Obtain|Earn|Free/.test(list), 'the step list: for each thing its state and what to do with it');
  expect(await page.locator('#step-view-panel .readiness-verdict').count() === 1 && !trip.includes('Needed now'), 'Preparation: one verdict and one item list');
  if (process.env.UI_SHOTS) await page.locator('.one-trip').screenshot({ path: `${process.env.UI_SHOTS}/prep-plan-${width}.png` }).catch(() => {});
  if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/step-prep-${width}.png` }).catch(() => {});
  expect(await noOverflow(page), 'one trip: no horizontal scrolling');
  expect(!errors.length, `one trip: no console errors ${errors.join('; ')}`);
  await page.context().close();
}

// The quest is handed in — the "Departure check" does not demand items that are no longer there.
async function departureCheck(browser: Browser) {
  const width = 1100;
  const { page, errors } = await open(browser, width, {
    progress: progressBefore('S2-10'),
    status: { protocol: 5, questsDone: ['Prince Ali Rescue'], pluginVersion: '2.13.0', pos: { x: 3222, y: 3218, plane: 0 }, stats: {}, coins: 0, equipment: [], inventory: [] },
  }, '#/step/S2-10');
  await settle(page);
  const t = await text(page, '.preflight-verdict');
  expect(t.includes('The step is done') && !/Not ready|missing/i.test(t), `a handed-in quest: the departure check does not complain about an empty bag (${t.slice(0, 80)})`);
  expect(!errors.length, `a handed-in quest: no console errors ${errors.join('; ')}`);
  await page.context().close();
}

async function inventoryCleanup(browser: Browser) {
  // Inventory cleanup: the bag is checked against the open steps, "Always keep" moves a line to the kept list and survives a reload.
  for (const width of [1440]) {
    const { page, errors } = await open(browser, width, {
      progress: progressBefore('S2-10', { gameMode: 'f2p' }),
      status: {
        protocol: 8, inGame: true, player: 'Cleanup Test', questPoints: 4, totalLevel: 41, coins: 100, bankCoins: 0,
        equipment: [], inventory: [{ id: 1759, name: 'Ball of wool', count: 23 }, { id: 1760, name: 'Ball of wool', count: 7, noted: true }, { id: 315, name: 'Shrimps', count: 4 }, { id: 995, name: 'Coins', count: 100 }],
      },
    }, '#/shopping');
    await settle(page);
    // Cleanup is folded away on the shopping page and mounted when opened.
    await page.locator('.shop-cleanup > summary').click();
    await settle(page);
    const card = await text(page, '.cleanup-card');
    expect(/Inventory cleanup/.test(card) && /Ball of wool/.test(card), `inventory cleanup (${width} px): the section lists the bag`);
    expect(/Keep 3 for Prince Ali Rescue/.test(card), `inventory cleanup (${width} px): the quantity kept for the route is named`);
    expect(!/Shrimps ×4[^]*Sell/.test(card.split('Staying in the bag')[0] ?? ''), `inventory cleanup (${width} px): food is never offered for sale`);
    expect(/sells, drops and destroys nothing/.test(card), `inventory cleanup (${width} px): it says it is advice only`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    expect(!overflow, `inventory cleanup (${width} px): no horizontal scroll`);
    if (process.env.UI_SHOTS) await page.locator('.cleanup-card').screenshot({ path: `${process.env.UI_SHOTS}/cleanup-${width}.png` }).catch(() => {});
    // The same advice goes to the game in the snapshot: the surplus wool with its ids, for this character; food and coins never.
    const lastCleanup = async () => {
      const posts = await page.evaluate(() => (window as unknown as { __posts: { path: string; body: any }[] }).__posts);
      const snaps = posts.filter((p) => p.path === '/prep-plan');
      return snaps.length ? (snaps[snaps.length - 1].body.cleanup ?? null) : undefined;
    };
    const sentHint = await lastCleanup();
    expect(sentHint?.player === 'Cleanup Test' && sentHint.lines.some((l: any) => l.id === 1760 && l.qty === 7 && l.noted)
      && !sentHint.lines.some((l: any) => l.id === 315 || l.id === 995), `inventory cleanup (${width} px): the game gets the same lines in the snapshot`);
    await page.getByRole('button', { name: 'Always keep' }).first().click();
    await settle(page);
    expect((await lastCleanup()) === null, `inventory cleanup (${width} px): "Always keep" takes the lines out of the game too`);
    expect(/You marked it/.test(await page.evaluate(() => document.querySelector('.cleanup-keeps')?.textContent ?? '')) && /Stop always keeping/.test(await page.evaluate(() => document.querySelector('.cleanup-keeps')?.textContent ?? '')), `inventory cleanup (${width} px): Always keep moves the line to the kept list`);
    expect(errors.length === 0, `inventory cleanup (${width} px): no console errors ${errors.join('; ')}`);
    await page.context().close();
  }
}

export const scenarios = {
  'stock': stockScenarios,
  'cleanup': cleanupScenarios,
  'market-preparation': marketPreparationScenarios,
  'tool-proof': toolProofScenarios,
  'ranged-preparation': rangedPreparationScenarios,
  'peaceful-preparation': nonCombatPreparationScenarios,
  'magic-preparation': magicPreparationScenarios,
  'auto-queue': autoQueue,
  'one-trip': oneTrip,
  'departure-check': departureCheck,
  'inventory-cleanup': inventoryCleanup,
};
