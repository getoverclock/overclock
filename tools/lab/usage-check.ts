import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { BrowserContext, Page, Worker } from 'playwright';

import { HANDLE_QUESTION_ON } from '@/telemetry/handle-question';

import { ensureMirror, gotoLabPage, launchLab, type LaunchOptions, openLabPage, openPopup, readAudit } from './browser';
import { browserPool } from './browser-pool';
import { assertOverclockRan } from './build-check';
import { resolvePagePath, selectLabPages } from './pages';
import { labOrigin, readFixtureIndex } from './paths';
import { type UsageCollector, withUsageCollector } from './usage-collector';

const THEMES = ['classic', 'overclock-light', 'overclock-dark'];
const CARD = '.oc-usage-card';
const ANSWERS = `${CARD} .oc-usage-answers button`;
const DAY_MS = 86_400_000;
const NOBODY = { people: [], signedIn: '', pastIds: [], toDelete: [] };
/** Longer than the time after which a notice counts as shown once. */
const SEEN_MS = 5500;

interface Check {
  readonly name: string;
  readonly ok: boolean;
  readonly detail?: unknown;
}

interface WorkerScope {
  chrome: {
    storage: {
      local: {
        get(key: string): Promise<Record<string, Record<string, unknown> | undefined>>;
        set(items: object): Promise<void>;
      };
      sync: { set(items: object): Promise<void> };
    };
    alarms: {
      get(name: string): Promise<{ scheduledTime: number } | undefined>;
      create(name: string, info: { when: number }): Promise<void>;
      clear(name: string): Promise<boolean>;
    };
  };
}

const ALARM = 'telemetry-send';
const POPUP_ALARM = 'telemetry-popup';

const workerOf = async (context: BrowserContext): Promise<Worker> =>
  context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));

const readState = async (context: BrowserContext): Promise<Record<string, unknown>> =>
  (await workerOf(context)).evaluate(async () => {
    const { chrome } = globalThis as unknown as WorkerScope;
    return (await chrome.storage.local.get('telemetry')).telemetry ?? {};
  });

/** Changes stored fields, the lab's way to let days pass. Takes the lock of the extension's own writes. */
const patchState = async (context: BrowserContext, patch: Record<string, unknown>): Promise<void> => {
  await (
    await workerOf(context)
  ).evaluate(async (fields) => {
    const { chrome } = globalThis as unknown as WorkerScope;
    await navigator.locks.request('overclock-storage:telemetry', async () => {
      const stored = (await chrome.storage.local.get('telemetry')).telemetry;
      await chrome.storage.local.set({ telemetry: { ...stored, ...fields } });
    });
  }, patch);
};

/** Makes the profile one of a person who said yes to the counts weeks ago and used Overclock on 5 days. */
const patchToRegularUser = async (context: BrowserContext): Promise<void> => {
  await (
    await workerOf(context)
  ).evaluate(async () => {
    const { chrome } = globalThis as unknown as WorkerScope;
    await chrome.storage.sync.set({ settings: { usageCounts: 'on' } });
  });
  await patchState(context, {
    installDay: '2026-01-01',
    noticeDays: ['2026-01-01'],
    noticeAt: Date.parse('2026-01-01'),
    activeDays: 5,
  });
};

/** Rings the waiting alarm now. False when none waits. */
const ringAlarm = async (context: BrowserContext, alarm = ALARM): Promise<boolean> =>
  (await workerOf(context)).evaluate(async (name) => {
    const { chrome } = globalThis as unknown as WorkerScope;
    if (!(await chrome.alarms.get(name))) return false;
    await chrome.alarms.create(name, { when: Date.now() });
    return true;
  }, alarm);

/** Uses one control and lets the page send its batch, as it does when it goes away. */
async function useControl(page: Page): Promise<void> {
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ControlOrMeta+k');
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForTimeout(500);
}

async function openSettings(page: Page): Promise<void> {
  await page.locator('[data-oc-settings-entry]:visible').first().click();
  await page.locator('.oc-settings-panel').waitFor();
}

/**
 * Makes Overclock's own code fail once: takes a DOM method away in the content script's world and opens the palette.
 * The error then has the stack a real failure has.
 */
async function failOnce(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const worlds: number[] = [];
  session.on('Runtime.executionContextCreated', ({ context }) => {
    if (context.origin.startsWith('chrome-extension://')) worlds.push(context.id);
  });
  await session.send('Runtime.enable');
  const run = async (expression: string): Promise<void> => {
    for (const contextId of worlds) await session.send('Runtime.evaluate', { contextId, expression });
  };
  await run('globalThis.labKept = Element.prototype.replaceChildren; Element.prototype.replaceChildren = undefined');
  await page.keyboard.press('ControlOrMeta+k');
  await page.waitForTimeout(500);
  await run('Element.prototype.replaceChildren = globalThis.labKept');
  await session.detach();
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForTimeout(500);
}

/** What `watchCard` keeps in the page: when the card came, and every layout shift. */
interface LabCard {
  cardAt: number;
  readonly shifts: { readonly at: number; readonly value: number; readonly moved: string }[];
}

/** Keeps the time the card came and every layout shift, for `readCard`. Runs in the page before its own scripts. */
function watchCard(): void {
  const seen: LabCard = { cardAt: 0, shifts: [] };
  Object.assign(window, { labCard: seen });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const { value, sources } = entry as PerformanceEntry & {
        value: number;
        sources: readonly { readonly node: Node | null }[];
      };
      const moved = sources
        .map(({ node }) => (node instanceof Element ? `${node.localName}.${node.className}` : (node?.nodeName ?? '?')))
        .join(', ');
      seen.shifts.push({ at: entry.startTime, value, moved });
    }
  }).observe({ type: 'layout-shift', buffered: true });
  new MutationObserver(() => {
    if (!seen.cardAt && document.querySelector('.oc-usage-card')) seen.cardAt = performance.now();
  }).observe(document, { childList: true, subtree: true });
}

/** tsx wraps named functions in a helper that a page does not have. */
const NAME_HELPER = 'globalThis.__name = (value) => value;';

/** The parts of the page at `path` that Codeforces itself moves while it loads, in a phone window without Overclock. */
async function partsThatMoveNatively(launch: LaunchOptions, path: string): Promise<ReadonlySet<string>> {
  const native = await launchLab({ ...launch, extension: false, viewport: { width: 360, height: 740 } });
  try {
    await native.context.addInitScript(NAME_HELPER);
    await native.context.addInitScript(watchCard);
    const parts = new Set<string>();
    for (let load = 0; load < 5; load++) {
      const page = await native.context.newPage();
      await gotoLabPage(page, new URL(path, labOrigin()));
      await page.waitForTimeout(500);
      const moves = await page.evaluate(() =>
        (window as unknown as { labCard: LabCard }).labCard.shifts.map(({ moved }) => moved),
      );
      for (const part of moves.flatMap((moved) => moved.split(', '))) parts.add(part);
      await page.close();
    }
    return parts;
  } finally {
    await native.close();
  }
}

/** Whether the text of the open card can be read whole, and what the foot of the text looks like if not. */
const readText = (page: Page) =>
  page.evaluate(() => {
    const body = document.querySelector<HTMLElement>('.oc-usage-card__body');
    if (!body) throw new Error('no card');
    const { top, bottom } = body.getBoundingClientRect();
    const lines = [...body.querySelectorAll('.oc-usage-text, .oc-usage-link')].flatMap((part) => {
      const range = document.createRange();
      range.selectNodeContents(part);
      return [...range.getClientRects()];
    });
    return {
      paragraphs: body.querySelectorAll('.oc-usage-text').length,
      lines: lines.length,
      cut: lines.filter((line) => line.top < bottom - 0.5 && line.bottom > bottom + 0.5).length,
      outside: lines.filter((line) => line.bottom > bottom + 0.5 || line.top < top - 0.5).length,
      height: [body.clientHeight, body.scrollHeight],
      fade: getComputedStyle(body).getPropertyValue('--oc-usage-card-fade'),
    };
  });

/** Sizes of the open card, and what the page under it does. */
const readCard = (page: Page) =>
  page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('.oc-usage-card');
    if (!card) throw new Error('no card');
    const box = (node: Element | null) => node?.getBoundingClientRect() ?? new DOMRect();
    const parts = ['.oc-usage-card__title', '.oc-usage-answers', '.oc-usage-card__head button'];
    const shown = parts.map((part) => card.querySelector(part)).filter((node) => node !== null);
    const buttons = [...card.querySelectorAll('.oc-usage-answers button')];
    const { cardAt, shifts } = (window as unknown as { labCard: LabCard }).labCard;
    const pageBoxes = (): string =>
      [...document.querySelectorAll('body *')]
        .filter((node) => !node.closest('.oc-toasts'))
        .map((node) => Object.values(box(node).toJSON() as object).join())
        .join(';');
    const withCard = pageBoxes();
    card.style.display = 'none';
    const without = pageBoxes();
    card.style.removeProperty('display');
    return {
      card: [box(card).left, box(card).top, box(card).width, box(card).height].map(Math.round),
      window: [document.documentElement.clientWidth, innerHeight],
      buttons: buttons.map((button) => {
        const { width, height } = box(button);
        return `${String(Math.round(width * 10) / 10)}x${String(Math.round(height * 10) / 10)} ${button.className}`;
      }),
      close: box(card.querySelector('.oc-usage-card__head button')).height,
      partsInView: shown.every((node) => box(node).top >= box(card).top && box(node).bottom <= innerHeight),
      pageMoved: withCard !== without,
      shiftAfterCard: shifts.filter(({ at }) => at >= cardAt).reduce((sum, { value }) => sum + value, 0),
      moves: shifts
        .filter(({ at }) => at >= cardAt)
        .map(({ at, value, moved }) => ({ after: at - cardAt, value, moved })),
    };
  });

/** The space under the last line may be cut by a few pixels, and the fade is as high as what is cut. */
const isWhole = ({ outside, fade }: Awaited<ReturnType<typeof readText>>): boolean =>
  outside === 0 && Number.parseFloat(fade) <= 4;

/** Findings of the design audit that only the open surface adds. */
async function newFindings(page: Page, before: ReadonlySet<string>): Promise<string[]> {
  return [...(await findings(page))].filter((finding) => !before.has(finding));
}

async function findings(page: Page): Promise<Set<string>> {
  const report = await readAudit(page);
  if (!report) throw new Error('the design audit did not answer');
  return new Set(report.findings.map(({ rule, signature }) => `${rule} ${signature}`));
}

/**
 * Checks the usage counts in a real browser: where the first-run question shows, that nothing is counted before a yes, that
 * one ping leaves on the next active day with the body the person can read, and that "off" ends it. Saves captures of
 * each surface per theme and runs the design audit with the surface open.
 */
export const checkUsageCounts = (options: { build: string; out: string }) =>
  withUsageCollector(browserPool(), (collector) => runChecks(options, collector));

async function runChecks({ build, out }: { build: string; out: string }, { port, received }: UsageCollector) {
  mkdirSync(out, { recursive: true });
  const checks: Check[] = [];
  const check = (name: string, ok: boolean, detail?: unknown): void => {
    checks.push({ name, ok, ...(detail === undefined ? {} : { detail }) });
    // Written after each check, so a run that stops half way still says what held.
    writeFileSync(join(out, 'checks.json'), JSON.stringify(checks, null, 1));
  };
  await ensureMirror();
  const vars = readFixtureIndex().vars;
  const [problemset, problem, submit, contest] = ['problemset', 'problem', 'problemset-submit', 'contest'].map((id) => {
    const [page] = selectLabPages([id]);
    if (!page) throw new Error(`no lab page ${id}`);
    return resolvePagePath(page, vars);
  }) as [string, string, string, string];
  const launch = {
    build,
    viewport: { width: 1440, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
    firstRun: true,
    usagePort: port,
  };

  for (const [timeZone, name] of [
    ['Asia/Kolkata', 'ask-india'],
    ['Europe/Berlin', 'ask-germany'],
  ] as const) {
    const lab = await launchLab({ ...launch, timeZone });
    try {
      for (const theme of THEMES) {
        await patchState(lab.context, { noticeDays: [], noticeAt: 0 });
        const { page } = await openLabPage(lab.context, problemset, theme);
        await page.locator(CARD).waitFor({ timeout: 10_000 });
        await page.screenshot({ path: join(out, `${name}-${theme}.png`) });
        const agree = page.locator(`${CARD} button`, { hasText: 'Share counts' });
        check(`${name} ${theme}: the card asks`, (await agree.count()) === 1);
        const withCard = await findings(page);
        await page.locator(`${CARD} .oc-usage-link`).click();
        await page.locator('.oc-usage-view').waitFor();
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(out, `${name}-view-${theme}.png`) });
        const extra = await newFindings(page, withCard);
        await page.keyboard.press('Escape');
        await page.locator(CARD).evaluate((card) => {
          card.remove();
        });
        const without = await findings(page);
        check(
          `${name} ${theme}: audit adds nothing`,
          extra.length === 0 && [...withCard].every((f) => without.has(f)),
          [...extra, ...[...withCard].filter((finding) => !without.has(finding))],
        );
        await page.close();
      }
    } finally {
      await lab.close();
    }
  }

  const quiet = await launchLab(launch);
  try {
    for (const [label, path] of [
      ['submit page', submit],
      ['contest page', contest],
      ['problem page', problem],
    ] as const) {
      const { page } = await openLabPage(quiet.context, path, 'overclock-dark');
      await page.waitForTimeout(SEEN_MS);
      check(`no notice on a ${label}`, (await page.locator(CARD).count()) === 0);
      await page.screenshot({ path: join(out, `no-notice-${label.replace(' ', '-')}.png`) });
      await useControl(page);
      await page.close();
    }
    const early = (await readState(quiet.context)).days as unknown[] | undefined;
    check('nothing is counted before the notice was shown', (early ?? []).length === 0, early);
    const { page } = await openLabPage(quiet.context, problemset, 'overclock-dark');
    await page.locator(CARD).waitFor({ timeout: 10_000 });
    check('the notice shows on the problem list', (await page.locator(CARD).count()) === 1);
    const noticeDays = async (): Promise<number> =>
      ((await readState(quiet.context)).noticeDays as string[] | undefined)?.length ?? 0;
    await page.waitForTimeout(SEEN_MS);
    check('the notice counts as shown once after 5 seconds', (await noticeDays()) === 1);
    await useControl(page);
    const unanswered = (await readState(quiet.context)).days as unknown[] | undefined;
    check('nothing is counted while the question has no answer', (unanswered ?? []).length === 0, unanswered);
    await page.reload();
    await page.waitForTimeout(3000);
    check('an unanswered question waits a week', (await page.locator(CARD).count()) === 0);
    await patchState(quiet.context, { noticeDays: [], noticeAt: 0 });
    await page.reload();
    await page.locator(CARD).waitFor({ timeout: 10_000 });
    await page.locator(`${CARD} button`, { hasText: 'Share counts' }).click();
    await page.reload();
    await page.waitForTimeout(3000);
    await assertOverclockRan(page);
    check('the notice is gone after the answer', (await page.locator(CARD).count()) === 0);

    await useControl(page);
    await ringAlarm(quiet.context);
    await page.waitForTimeout(2000);
    check('the first 24 hours send nothing, also when the alarm rings', received.length === 0);

    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const state = await readState(quiet.context);
    const counted = (state.days as { counts: Record<string, number> }[])[0]?.counts;
    check('the use was counted', counted?.['palette.open'] === 1, counted);
    await patchState(quiet.context, {
      noticeAt: Date.now() - DAY_MS - 60_000,
      noticeDays: [yesterday],
      days: [{ day: yesterday, counts: counted }],
    });
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('an error of the site');
      });
    });
    await failOnce(page);
    await useControl(page);
    check('the next active day arms the ping', await ringAlarm(quiet.context));
    await page.waitForTimeout(3000);
    check('one ping arrives', received.length === 1);
    const errors = (JSON.parse(received[0]?.body ?? '{"e":[]}') as { e: { at: string[]; m: string }[] }).e;
    check(
      "the ping names Overclock's error by its place, and no error of the site",
      errors.length > 0 && errors.every(({ at }) => at[0]?.startsWith('content-scripts/codeforces.js:')),
      errors,
    );
    const after = await readState(quiet.context);
    const last = after.lastPayload as { body: string } | null;
    check('the view shows the sent body', last?.body === received[0]?.body);
    const { cookie, referer } = received[0]?.headers ?? {};
    check('the ping has no cookie and no referrer', cookie === undefined && referer === undefined);

    await useControl(page);
    check('the same day sends no second ping', !(await ringAlarm(quiet.context)) && received.length === 1);

    await patchState(quiet.context, {
      lastSentDay: yesterday,
      days: [{ day: yesterday, counts: {} }],
      tries: { day: '', count: 0 },
    });
    await page.reload();
    await page.waitForTimeout(3000);
    const armed = await (
      await workerOf(quiet.context)
    ).evaluate(async (name) => !!(await (globalThis as unknown as WorkerScope).chrome.alarms.get(name)), ALARM);
    check('an open page without a use of a control arms the ping', armed);
    for (const theme of THEMES) {
      const settings = await openLabPage(quiet.context, problemset, theme);
      const without = await findings(settings.page);
      await openSettings(settings.page);
      const section = settings.page.locator('.oc-settings__section', { hasText: 'Usage counts' });
      await section.scrollIntoViewIfNeeded();
      await section.getByRole('button', { name: 'Show' }).click();
      await settings.page.locator('.oc-usage-view').waitFor();
      await section.evaluate((node) => {
        node.scrollIntoView({ block: 'end' });
      });
      await settings.page.waitForTimeout(400);
      await settings.page.screenshot({ path: join(out, `settings-${theme}.png`) });
      const extra = (await newFindings(settings.page, without)).filter((finding) => finding.includes('usage'));
      check(`settings ${theme}: audit adds nothing`, extra.length === 0, extra);
      if (theme === THEMES.at(-1)) await section.getByRole('switch').first().click();
      await settings.page.waitForTimeout(500);
      await settings.page.close();
    }
    check('a ping was waiting, and off clears it', armed && !(await ringAlarm(quiet.context)));
    await useControl(page);
    const off = await readState(quiet.context);
    check('off keeps no counts and sends nothing', (off.days as unknown[]).length === 0 && received.length === 1);
  } finally {
    await quiet.close();
  }

  /** While the question about the handle is off, a browser with an earlier yes sends neither the handle nor the number. */
  async function checkEarlierYes(context: BrowserContext): Promise<void> {
    const id = '62bb4ab4-78b5-4aed-be79-ef5352aa6d64';
    const { page } = await openLabPage(context, problemset, 'overclock-dark');
    await page.waitForTimeout(6000);
    check('handle question off: no card for a person who would be asked', (await page.locator(CARD).count()) === 0);
    const yesterday = new Date(Date.now() - DAY_MS).toISOString().slice(0, 10);
    const handle = await page.locator('.lang-chooser a[href^="/profile/"]').first().textContent();
    const person = { handle, answer: 'yes', version: 1, id, delivered: false, cardDays: [] };
    await patchState(context, {
      lastSentDay: '',
      tries: { day: '', count: 0 },
      days: [{ day: yesterday, counts: { 'palette.open': 1 }, by: handle }],
      overTime: { ...NOBODY, people: [person], signedIn: handle },
    });
    const before = received.length;
    await useControl(page);
    await ringAlarm(context);
    await page.waitForTimeout(2000);
    const body = received[before]?.body ?? '';
    check(
      'handle question off: after an earlier yes a ping has no id, cv and h',
      !!handle && body.includes('palette.open') && !/"(id|cv|h)":/.test(body) && !body.includes(handle),
      body,
    );
    await openSettings(page);
    const section = page.locator('.oc-settings__section', { hasText: 'Usage counts' });
    await section.scrollIntoViewIfNeeded();
    const deleteButton = section.getByRole('button', { name: 'Delete my data' });
    await deleteButton.waitFor();
    await page.screenshot({ path: join(out, 'settings-earlier-yes.png') });
    check('handle question off: the settings have one switch', (await section.getByRole('switch').count()) === 1);
    await deleteButton.click();
    await section.getByRole('status').waitFor();
    const deletion = received.at(-1);
    check(
      'handle question off: Delete my data asks the server for the id',
      deletion?.path === '/v1/t2/delete' && deletion.body === JSON.stringify({ id }),
    );
    await page.close();
  }

  const regular = await launchLab(launch);
  try {
    await regular.context.addInitScript(NAME_HELPER);
    await patchToRegularUser(regular.context);
    if (!HANDLE_QUESTION_ON) await checkEarlierYes(regular.context);
    for (const theme of HANDLE_QUESTION_ON ? THEMES : []) {
      await patchState(regular.context, { overTime: NOBODY, days: [], lastPayload: null });
      const onProblem = await openLabPage(regular.context, problem, theme);
      await onProblem.page.waitForTimeout(4000);
      check(`card ${theme}: not on a problem page`, (await onProblem.page.locator(CARD).count()) === 0);
      await onProblem.page.close();
      const { page } = await openLabPage(regular.context, problemset, theme);
      await page.locator(CARD).waitFor({ timeout: 10_000 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, `card-${theme}.png`) });
      const boxes = await page.locator(ANSWERS).evaluateAll((buttons) =>
        buttons.map((button) => {
          const { width, height } = button.getBoundingClientRect();
          return `${String(width)}x${String(height)}`;
        }),
      );
      check(`card ${theme}: two equal buttons`, boxes.length === 2 && boxes[0] === boxes[1], boxes);
      const text = await readText(page);
      check(`card ${theme}: every line of the text is in view, without a fade`, isWhole(text), text);
      const withCard = await findings(page);
      await page.locator(`${CARD} .oc-usage-link`).click();
      await page.locator('.oc-usage-view').waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, `card-view-${theme}.png`) });
      const extra = await newFindings(page, withCard);
      await page.keyboard.press('Escape');
      await page.locator(`${CARD} button`, { hasText: 'Share usage with my handle' }).click();
      await page.waitForTimeout(500);
      const without = await findings(page);
      const added = [...extra, ...[...withCard].filter((finding) => !without.has(finding))];
      check(`card ${theme}: audit adds nothing`, added.length === 0, added);

      // The open pages made today active, so a ping without the yes may have left on a slow machine.
      await patchState(regular.context, { lastSentDay: '', tries: { day: '', count: 0 } });
      const before = received.length;
      await useControl(page);
      await ringAlarm(regular.context);
      await page.waitForTimeout(2000);
      const ping = JSON.parse(received[before]?.body ?? '{}') as { id?: string; cv?: number; h?: string };
      check(`card ${theme}: after the yes a ping has id, cv and h`, !!ping.id && ping.cv === 1 && !!ping.h);

      const pageDays = (await readState(regular.context)).days;
      const popup = await openPopup(regular.context, theme, theme === 'overclock-dark' ? 'dark' : 'light');
      await popup.page.setViewportSize({ width: 360, height: 600 });
      await popup.page.locator('#all-settings').click();
      const usage = popup.page.locator('.oc-settings__section', { hasText: 'Send anonymous usage counts' });
      await usage.waitFor();
      await popup.page.waitForTimeout(1500);
      const scrollTo = (selector: string): Promise<void> =>
        usage
          .locator(selector)
          .first()
          .evaluate((node) => {
            node.scrollIntoView({ block: 'start' });
          });
      await scrollTo('.oc-settings__row');
      await popup.page.screenshot({ path: join(out, `popup-rows-${theme}.png`) });
      await usage.locator('[aria-controls="oc-usage-details"]').click();
      await usage.locator('.oc-usage-view').waitFor();
      await usage.locator('.oc-usage-view__row', { hasText: 'Use of the popup' }).evaluate((node) => {
        node.scrollIntoView({ block: 'start' });
      });
      await popup.page.waitForTimeout(300);
      await popup.page.screenshot({ path: join(out, `popup-view-${theme}.png`) });
      await popup.page.close();
      const split = await readState(regular.context);
      const popupDays = split.popupDays as { counts: Record<string, number>; by?: string }[];
      check(
        `popup ${theme}: its use is stored apart, for nobody, and changes no count of the pages`,
        popupDays[0]?.counts['settings.open'] === 1 &&
          popupDays[0].by === undefined &&
          JSON.stringify(split.days) === JSON.stringify(pageDays),
        { popupDays, days: split.days },
      );

      // Three days pass, and no daily report has just left.
      const threeDaysAgo = new Date(Date.now() - 3 * DAY_MS).toISOString().slice(0, 10);
      await patchState(regular.context, {
        popupDays: [{ day: threeDaysAgo, counts: { 'settings.open': 2 } }, ...popupDays],
        lastPayload: null,
      });
      await (
        await workerOf(regular.context)
      ).evaluate((name) => (globalThis as unknown as WorkerScope).chrome.alarms.clear(name), ALARM);
      const sentBefore = received.length;
      const rang = await ringAlarm(regular.context, POPUP_ALARM);
      await page.waitForTimeout(2000);
      const popupReports = received.slice(sentBefore).map(({ path, body }) => ({ path, body }));
      const sent = JSON.parse(popupReports[0]?.body ?? '{}') as Record<string, unknown>;
      check(
        `popup ${theme}: its report holds only v, kind, ext and c, and today's use waits`,
        rang &&
          popupReports.length === 1 &&
          Object.keys(sent).sort().join() === 'c,ext,kind,v' &&
          sent.kind === 'popup' &&
          JSON.stringify(sent.c) === '{"settings.open":2}' &&
          ((await readState(regular.context)).popupDays as unknown[]).length === 1,
        popupReports,
      );
      await patchState(regular.context, { lastPayload: split.lastPayload });

      await openSettings(page);
      const section = page.locator('.oc-settings__section', { hasText: 'Usage counts' });
      await section.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, `settings-shared-${theme}.png`) });
      const sharedFindings = (await newFindings(page, without)).filter((finding) => finding.includes('usage'));
      check(`settings shared ${theme}: audit adds nothing`, sharedFindings.length === 0, sharedFindings);
      await section.getByRole('button', { name: 'Delete my data' }).click();
      await section.getByRole('status').waitFor();
      await page.screenshot({ path: join(out, `settings-deleted-${theme}.png`) });
      const deletion = received.at(-1);
      check(
        `card ${theme}: Delete my data asks the server for that id`,
        deletion?.path === '/v1/t2/delete' && deletion.body === JSON.stringify({ id: ping.id }),
      );
      const left = await readState(regular.context);
      check(
        `card ${theme}: no trace of the id and no count of the popup is left`,
        !JSON.stringify(left).includes(ping.id ?? '?') && (left.popupDays as unknown[]).length === 0,
      );
      await section.getByRole('switch').nth(1).click();
      await section.locator('.oc-usage-question').waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, `settings-question-${theme}.png`) });
      check(
        `settings ${theme}: the handle switch asks first and stays off`,
        !(await section.getByRole('switch').nth(1).isChecked()),
      );
      await section.locator('.oc-usage-question > .oc-usage-link').click();
      await section.locator('.oc-usage-preview .oc-usage-view').waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, `settings-question-view-${theme}.png`) });
      await page.close();
    }
  } finally {
    await regular.close();
  }

  const alsoMovesWithoutOverclock = await partsThatMoveNatively(launch, problemset);
  const small = await launchLab({ ...launch, viewport: { width: 360, height: 740 } });
  try {
    await small.context.addInitScript(NAME_HELPER);
    await small.context.addInitScript(watchCard);
    for (const name of HANDLE_QUESTION_ON ? (['notice', 'card'] as const) : (['notice'] as const)) {
      if (name === 'card') await patchToRegularUser(small.context);
      for (const theme of THEMES) {
        await patchState(small.context, {
          overTime: NOBODY,
          ...(name === 'notice' && { noticeDays: [], noticeAt: 0 }),
        });
        const { page } = await openLabPage(small.context, problemset, theme);
        await page.locator(CARD).waitFor({ timeout: 10_000 });
        for (const height of [740, 640]) {
          await page.setViewportSize({ width: 360, height });
          await page.waitForTimeout(500);
          await page.screenshot({ path: join(out, `${name}-360x${String(height)}-${theme}.png`) });
          const read = await readCard(page);
          const [left, , width = 0, cardHeight = 0] = read.card;
          const share = name === 'card' ? 0.85 : 0.6;
          check(
            `${name} ${theme} 360x${String(height)}: docked, at most ${String(share * 100)}% high, title and answers in view, answers equal`,
            left === 0 &&
              width === read.window[0] &&
              cardHeight <= share * height + 1 &&
              read.partsInView &&
              new Set(read.buttons).size === 1,
            read,
          );
          check(
            `${name} ${theme} 360x${String(height)}: the page under it does not move`,
            !read.pageMoved &&
              (height === 640 ||
                read.moves.every(
                  ({ moved }) =>
                    theme === 'classic' && moved.split(', ').every((part) => alsoMovesWithoutOverclock.has(part)),
                )),
            read.moves,
          );
          const text = await readText(page);
          check(
            `${name} ${theme} 360x${String(height)}: every line of the text is in view, or the foot fades`,
            name === 'card' ? isWhole(text) : isWhole(text) || text.fade === '40px',
            text,
          );
        }
        if (name === 'card') {
          await page.setViewportSize({ width: 360, height: 420 });
          await page.waitForTimeout(500);
          await page.screenshot({ path: join(out, `card-360x420-${theme}.png`) });
          const start = await readText(page);
          await page.locator('.oc-usage-card__body').evaluate((body) => {
            body.scrollTop = body.scrollHeight;
          });
          await page.waitForTimeout(300);
          const end = await readText(page);
          const { partsInView } = await readCard(page);
          check(
            `card ${theme} 360x420: the text scrolls with a fade at its foot until its end, the answers stay`,
            start.outside > 0 && start.fade === '40px' && Number.parseFloat(end.fade) < 1 && partsInView,
            { start, end },
          );
        }
        const active = (): Promise<string> =>
          page.evaluate(() => {
            const node = document.activeElement;
            return `${node?.closest('.oc-usage-card') ? 'card' : 'page'} ${node?.textContent.trim().slice(0, 30) ?? ''}`;
          });
        await page.keyboard.press('Tab');
        const stops = [await active()];
        for (let i = 0; i < 3; i++) {
          await page.keyboard.press('Tab');
          stops.push(await active());
        }
        check(
          `${name} ${theme}: the card is the next Tab stop, then its link and both answers`,
          stops.every((stop) => stop.startsWith('card')),
          stops,
        );
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
        const cards = await page.locator(CARD).count();
        check(`${name} ${theme}: Escape closes it`, cards === 0);
        await page.close();
      }
    }
  } finally {
    await small.close();
  }

  return {
    ok: checks.every(({ ok }) => ok),
    requests: received.map(({ path, body }) => ({ path, body: body.replace(/"h":"[^"]*"/, '"h":"(handle)"') })),
    checks,
  };
}
