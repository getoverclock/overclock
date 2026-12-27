/**
 * Import of a backup file in a real browser (D303). A file with other settings asks first and names what it would
 * replace; Escape and Enter keep everything, and only "Use the file's" takes it. A file of version 1 and one of version
 * 3 bring their records. A broken or strange file writes nothing. A Codeforces tab that is open meanwhile keeps a
 * setting that the person changes there during the question, and follows the imported ones without a reload. The timer
 * and the code of another account in the file show to that account only. Exits with an error for each fault.
 *
 * pnpm exec tsx tools/lab/checks/import-settings.mts <lab build> [folder for pictures]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { Page } from 'playwright';

import { launchLab, openLabPage } from '../browser';
import { NEW_ACCOUNTS, openAsNewAccount } from '../new-account';
import { labOrigin, readFixtureIndex } from '../paths';

const [build, pictures] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (pictures) mkdirSync(pictures, { recursive: true });

const faults: string[] = [];
const judge = (isRight: boolean, words: string): void => {
  if (isRight) return;
  faults.push(words);
  console.log(`FAULT ${words}`);
};
type Items = Record<string, unknown>;
interface Area {
  get(key: string | null): Promise<Items>;
  set(items: Items): Promise<void>;
  clear(): Promise<void>;
}
interface WorkerScope {
  chrome: { storage: Record<'local' | 'sync', Area> };
}

const MINE = { theme: 'overclock-dark', hideTags: true, maxRating: 2100, soundVolume: 0.3 };
const OWN_NOTE = { 'note:1A': { text: 'mine, and newer', t: 1_790_000_000_000 } };
const file = (settings: Items, data: Items, extensionVersion: string): string =>
  JSON.stringify({ format: 'overclock-backup', version: 1, extensionVersion, settings, data });
const NOTES = {
  'note:1A': { text: 'of the file, and older', t: 5 },
  'note:4A': { text: 'of the file', t: 5 },
};
const VERSIONS = [
  {
    name: 'version 1',
    // Old names: the theme is Lamplight today, and "hide rating" is one of three ways to show it.
    settings: { theme: 'serika-dark', hideRating: true, hideTags: false },
    draft: 'draft:4A',
    extensionVersion: '1.0.0',
    expected: { theme: 'lamplight', ratingDisplay: 'hidden', hideTags: false },
  },
  {
    name: 'version 3',
    settings: { ...MINE, theme: 'overclock-light', hideTags: false, rankUpMoment: false },
    draft: 'draft:4A@oc_ada.b',
    extensionVersion: '1.0.2',
    expected: { theme: 'overclock-light', rankUpMoment: false, hideTags: false },
  },
] as const;
const good = file({ theme: 'classic' }, NOTES, '1.0.0');
const deep = `${'['.repeat(60)}${']'.repeat(60)}`;
const BAD: Readonly<Record<string, string>> = {
  'no JSON': 'not a backup',
  'cut off': good.slice(0, -20),
  'another format': good.replace('overclock-backup', 'other-backup'),
  'a newer format': good.replace('"version":1', '"version":99'),
  'nested too deeply': good.replace('"data":{', `"data":{"note:9Z":${deep},`),
  'a list instead of a file': '[1,2]',
  empty: '',
  'wrong types everywhere': file(
    { theme: 7, hideTags: 'yes', maxRating: 'all', soundVolume: null, navTabs: 3, unknown: 1 },
    { 'note:1A': 5, 'note:../x': { text: 'x', t: 1 }, 'cache:x': { v: 1 }, 'draft:4A': [] },
    '1.0.0',
  ),
  'some wrong types': file({ hideTags: MINE.hideTags }, { ...OWN_NOTE, 'note:4A': 5, 'draft:4A': [] }, '1.0.0'),
};
/** What the page says about a file that is a backup but holds entries that cannot be read. */
const SAID: Readonly<Record<string, string>> = {
  'wrong types everywhere': 'This file holds nothing that Overclock can read. Nothing was imported.',
  'some wrong types': 'Nothing new. 2 entries were skipped, because Overclock cannot read them.',
};

const lab = await launchLab({
  build,
  viewport: { width: 1000, height: 800 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
try {
  const worker = lab.context.serviceWorkers()[0] ?? (await lab.context.waitForEvent('serviceworker'));
  const read = (area: 'local' | 'sync', key: string | null = null): Promise<Items> =>
    worker.evaluate(([where, name]) => (globalThis as unknown as WorkerScope).chrome.storage[where].get(name), [
      area,
      key,
    ] as const);
  const settings = async (): Promise<Items> => (await read('sync', 'settings')).settings as Items;
  /** What a person made; the rest of the storage is bookkeeping. */
  const records = async (): Promise<string> =>
    JSON.stringify(Object.entries(await read('local')).filter(([key]) => /^(note|draft|timer|kept):/.test(key)));
  const change = (items: Items): Promise<void> =>
    worker.evaluate(async (next) => {
      const { sync } = (globalThis as unknown as WorkerScope).chrome.storage;
      const { settings: stored } = await sync.get('settings');
      await sync.set({ settings: { ...(stored as Items), ...next } });
    }, items);
  const reset = (): Promise<void> =>
    worker.evaluate(
      async ([mine, note]) => {
        const { sync, local } = (globalThis as unknown as WorkerScope).chrome.storage;
        await local.clear();
        await sync.clear();
        await sync.set({ settings: mine });
        await local.set(note);
      },
      [MINE, OWN_NOTE] as const,
    );
  const pick = async (text: string): Promise<Page> => {
    const page = await lab.context.newPage();
    await page.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html?data`);
    const picker = page.locator('input[type=file][accept*=json]');
    await picker.waitFor({ state: 'attached' });
    await picker.setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    return page;
  };
  const question = (page: Page) => page.getByRole('alertdialog', { name: 'Replace your settings?' });
  const words = (page: Page): Promise<string> =>
    page.locator('.oc-settings__row--data:has([data-backup]) small').innerText();

  for (const { name, settings: given, draft, extensionVersion, expected } of VERSIONS)
    for (const answer of ['Escape', 'Enter', "Use the file's"]) {
      await reset();
      // Not `openLabPage`, whose address holds the theme of the tab.
      const tab = await lab.context.newPage();
      await tab.goto(`${labOrigin()}/problemset`);
      await tab.waitForFunction((id) => document.documentElement.dataset.ocTheme === id, MINE.theme);
      const data = { ...NOTES, 'timer:4A': { spent: 60_000, since: null }, [draft]: { code: 'int main', t: 2 } };
      const page = await pick(file(given, data, extensionVersion));
      const where = `${name}, ${answer}`;
      await question(page).waitFor({ timeout: 10_000 });
      const said = await question(page).innerText();
      judge(/Theme: .+ becomes .+\./.test(said), `${where}: the question does not name the theme: ${said}`);
      judge(!(await records()).includes('of the file'), `${where}: something was written before the answer`);
      if (pictures && answer === 'Escape')
        await page.screenshot({ path: join(pictures, `question-${name.replace(' ', '-')}.png`) });
      // The person changes something else in the open tab before the answer.
      await change({ psHideSolved: true });
      if (answer === "Use the file's") await question(page).getByRole('button', { name: answer }).click();
      else await page.keyboard.press(answer);
      await question(page).waitFor({ state: 'detached' });
      const isSaid = await page
        .waitForFunction(
          () =>
            /settings (stay|are now)/.test(
              document.querySelector('.oc-settings__row--data:has([data-backup]) small')?.textContent ?? '',
            ),
          null,
          { timeout: 5000 },
        )
        .then(
          () => true,
          () => false,
        );
      judge(isSaid, `${where}: the page does not say what became of the settings: ${await words(page)}`);
      const now = await settings();
      const isTaken = answer === "Use the file's";
      for (const [key, value] of Object.entries(isTaken ? expected : MINE))
        judge(now[key] === value, `${where}: ${key} is ${String(now[key])} and not ${String(value)}`);
      judge(now.maxRating === MINE.maxRating, `${where}: a setting that the file does not change is another one`);
      judge(now.psHideSolved === true, `${where}: the change in the other tab is lost`);
      const local = await read('local');
      judge(isDeepStrictEqual(local['note:1A'], OWN_NOTE['note:1A']), `${where}: a newer own note was replaced`);
      judge(
        'note:4A' in local && Object.keys(local).some((key) => key.startsWith('draft:4A')),
        `${where}: the note or the draft of the file is missing`,
      );
      judge(
        Object.keys(local).some((key) => key.startsWith('timer:4A')),
        `${where}: the timer of the file is missing`,
      );
      const theme = isTaken ? expected.theme : MINE.theme;
      const follows = await tab
        .waitForFunction((id) => document.documentElement.dataset.ocTheme === id, theme, { timeout: 5000 })
        .then(
          () => true,
          () => false,
        );
      judge(follows, `${where}: the open tab does not show ${theme}`);
      console.log(`${where}: ${await words(page)}`);
      await page.close();
      await tab.close();
    }

  // The person of the saved pages made the file, and somebody else is signed in when it is imported.
  const PROBLEM = '/problemset/problem/2296/J';
  const CODE = 'int codeOfAnotherAccount;';
  const owner = readFixtureIndex().vars.handle?.toLowerCase();
  if (!owner) throw new Error('the fixture index has no own handle');
  const other = NEW_ACCOUNTS.newbie.handle.toLowerCase();
  await reset();
  const { page: behind } = await openAsNewAccount(lab.context, NEW_ACCOUNTS.newbie, '/problemset', MINE.theme);
  const importer = await pick(
    file(
      {},
      {
        [`timer:2296J:${owner}`]: { spent: 47 * 60_000, since: null, done: false, solvedIn: 0 },
        [`draft:2296J@${owner}`]: { code: CODE, t: 5 },
      },
      '1.0.2',
    ),
  );
  await importer.waitForFunction(() =>
    /1 timer/.test(document.querySelector('.oc-settings__row--data:has([data-backup]) small')?.textContent ?? ''),
  );
  await importer.close();
  await behind.close();
  const seen = async (page: Page): Promise<{ code: string; time: string }> => {
    const box = page.locator('.oc-submit--problem textarea').first();
    await box.waitFor({ state: 'attached', timeout: 15_000 });
    await page.locator('.oc-timer').first().waitFor({ timeout: 15_000 });
    // The box reads its code after it is drawn.
    await page.waitForTimeout(1500);
    return { code: await box.inputValue(), time: await page.locator('.oc-timer').first().innerText() };
  };
  const { page: ofOther } = await openAsNewAccount(lab.context, NEW_ACCOUNTS.newbie, PROBLEM, MINE.theme);
  const toOther = await seen(ofOther);
  judge(toOther.code !== CODE, 'another account: sees the code of the person who made the file');
  judge(!/4[78]:/.test(toOther.time), `another account: gets the time of the person: ${toOther.time}`);
  await ofOther.close();
  const keys = Object.keys(await read('local'));
  judge(!keys.includes(`draft:2296J@${other}`), 'another account: the code was stored for it');
  for (const key of [`timer:2296J:${owner}`, `draft:2296J@${owner}`])
    judge(keys.includes(key), `another account: ${key} is gone`);
  const { page: ofOwner } = await openLabPage(lab.context, PROBLEM, MINE.theme);
  const toOwner = await seen(ofOwner);
  judge(toOwner.code === CODE, `the person of the file: does not get the code back: ${toOwner.code}`);
  judge(/47:/.test(toOwner.time), `the person of the file: does not get the time back: ${toOwner.time}`);
  await ofOwner.close();
  console.log(`another account: ${JSON.stringify(toOther)}, the person of the file: ${JSON.stringify(toOwner)}`);

  for (const [name, text] of Object.entries(BAD)) {
    await reset();
    const before = [await records(), JSON.stringify(await settings())];
    const page = await pick(text);
    const first = await words(page);
    await page
      .waitForFunction(
        (old) =>
          document.querySelector<HTMLElement>('.oc-settings__row--data:has([data-backup]) small')?.innerText !== old,
        first,
        { timeout: 3000 },
      )
      .catch(() => undefined);
    judge((await question(page).count()) === 0, `${name}: asks about settings`);
    const after = [await records(), JSON.stringify(await settings())];
    judge(after.join() === before.join(), `${name}: changed ${after.join()}`);
    const said = await words(page);
    judge(!SAID[name] || said === SAID[name], `${name}: says "${said}"`);
    console.log(`${name}: ${said}`);
    await page.close();
  }
} finally {
  await lab.close();
}
if (faults.length) {
  console.log(`${String(faults.length)} faults`);
  process.exitCode = 1;
}
