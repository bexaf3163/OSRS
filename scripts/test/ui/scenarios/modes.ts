// Both game modes on every page (owner 2026-11-14: the launcher's F2P/Members switch changes every tab): a free account's
// pages name no Members quest; a Members account's route shows them.
import { readFileSync } from 'node:fs';
import type { Browser } from 'playwright';
import { progressBefore, questStatesBefore, noOverflow, open, settle, expect } from '../harness.ts';

const ROUTES = ['#/', '#/quests', '#/goals', '#/skills', '#/shopping', '#/gear', '#/journal', '#/money', '#/reference', '#/settings'];

async function gameModes(browser: Browser) {
  console.log('Game modes on every page');
  const members = (JSON.parse(readFileSync(new URL('../../../../src/data/authored/steps.json', import.meta.url), 'utf8')) as { title: string; membersOnly?: boolean }[])
    .filter((s) => s.membersOnly).map((s) => s.title);
  const pages = async (gameMode: 'f2p' | 'members') => {
    const { page } = await open(browser, 1280, { progress: progressBefore('S2-10', { gameMode }) }, '#/');
    const text: Record<string, string> = {};
    for (const route of ROUTES) {
      await page.evaluate((h) => { location.hash = h; }, route);
      await settle(page);
      text[route] = await page.evaluate(() => document.body.innerText);
    }
    await page.context().close();
    return text;
  };
  const free = await pages('f2p');
  const leaks = Object.entries(free).flatMap(([route, text]) => members.filter((title) => text.includes(title)).map((title) => `${route} ${title}`));
  expect(!leaks.length, `F2P pages name no Members quest${leaks.length ? `: ${leaks.join('; ')}` : ''}`);
  const paid = await pages('members');
  const shown = members.filter((title) => Object.values(paid).some((text) => text.includes(title)));
  expect(shown.length > 0, `Members pages show the Members quests (${shown.length} of ${members.length} named)`);
}

export const scenarios = { 'game-modes': gameModes, membership };

async function membership(browser: Browser) {
  const stats = { attack: 40, strength: 44, defence: 44, hitpoints: 43, ranged: 40, prayer: 8, magic: 25, mining: 18 };
  const gear = (member: boolean) => ({ equipment: [], inventory: [], coins: 5000, bankCoins: 0, member });
  const states = questStatesBefore('S5-01');
  const { page, errors } = await open(browser, 1440, { market: true, progress: progressBefore('S5-01', { gameMode: 'f2p' }), localStorage: { 'osrs-put:active-step': 'S5-01' },
    status: { protocol: 9, inGame: true, player: 'Fixture', accountType: 'normal', activeStepId: 'S5-01', gear: gear(true), stats, questStates: states, questPoints: 32, pos: { x: 3222, y: 3218, plane: 0 } },
    events: [{ type: 'STATS', stats }, { type: 'GEAR', gear: gear(true) }, { type: 'OWNED', bankSeen: true, items: [] }] }, '#/path');
  await settle(page);
  const notice = page.getByRole('status', { name: 'Membership' });
  expect((await notice.innerText()).includes('Your character is a member'), 'membership: a member with the free plan is told');
  await notice.getByRole('button', { name: 'Switch to Members' }).click();
  await settle(page);
  expect(await notice.count() === 0, 'membership: the notice leaves once the plan fits');
  await page.evaluate(g => {
    const w = window as unknown as { __status: object; __emit: (e: object) => void };
    w.__status = { ...w.__status, gear: g };
    w.__emit({ type: 'GEAR', gear: g });
  }, gear(false));
  await settle(page);
  expect((await notice.innerText()).includes('Your membership is over'), 'membership: its end is told');
  const warned = await page.evaluate(() => (window as unknown as { __posts: { path: string; body?: { plan?: { recovery?: { title: string } } } }[] }).__posts.filter(p => p.path === '/prep-plan').pop()?.body?.plan?.recovery?.title);
  expect(warned === 'Your membership is over', `membership: the card in the game warns too (${warned})`);
  await notice.getByRole('button', { name: 'Keep this plan' }).click();
  expect(await notice.count() === 0, 'membership: the player can keep the plan');
  expect(!errors.length && await noOverflow(page), 'membership: no console errors or horizontal overflow');
  await page.context().close();
}
