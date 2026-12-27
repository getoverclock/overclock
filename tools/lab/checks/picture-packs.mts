/**
 * Checks the picture packs in a real browser with a server on this machine: `pnpm lab build
 * <name> --pictures download`. One run goes through the life of a download: the offer, a press with a second tab open,
 * a slow server, a pause, a cut connection, a changed file, a full disk, a server that is down, an ended service worker, the next
 * page without a request, a page that allows no pictures of other places, removal, and pictures that the browser deleted.
 *
 * With `--bundled` the build has its pictures in the package: the same pages then show them, with no offer, and the
 * server hears nothing.
 *
 * pnpm exec tsx tools/lab/checks/picture-packs.mts <lab build> [--bundled] [--out <folder for pictures>]
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { launchLab, openLabPage } from '../browser';
import { startPicturesServer } from '../pictures-server';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { bundled: { type: 'boolean', default: false }, out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });

const COUNTRY = '/ratings/country/India';
const OFFER = '.oc-picture-offer__card';
const PRESS = `${OFFER} [data-oc-packs-press]`;
const PHOTO = '.oc-place-picture__photo';
const isCountryPage = ({ pathname }: URL): boolean => pathname === COUNTRY;
const WAIT = { timeout: 30_000 };

const server = await startPicturesServer();
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 620 },
  scale: 1,
  keepProfile: false,
  picturesPort: server.port,
});
const steps: string[] = [];
const step = (name: string): void => {
  steps.push(name);
  console.error(`picture-packs: ${name}`);
};

interface Chrome {
  storage: { local: { get(key: string): Promise<Record<string, unknown>> } };
  runtime: { sendMessage(message: unknown): Promise<unknown> };
}

interface ShiftEntry {
  readonly sources: { readonly node: Node | null; readonly previousRect: DOMRect; readonly currentRect: DOMRect }[];
}

const open = async (path = COUNTRY, theme = 'overclock-dark'): Promise<Page> => {
  const { page, pageErrors } = await openLabPage(lab.context, path, theme);
  assert.deepEqual(pageErrors, [], `errors on ${path}`);
  return page;
};
/** The photo of the package is a background, a stored one an image. */
const photoOf = (page: Page): Promise<string> =>
  page
    .locator(PHOTO)
    .evaluate(
      (photo) =>
        (photo as HTMLElement).style.getPropertyValue('--oc-place-photo') || (photo.querySelector('img')?.src ?? ''),
    );
const hasPhoto = (page: Page): Promise<unknown> =>
  page.waitForFunction(
    (selector) => (document.querySelector<HTMLImageElement>(`${selector} img`)?.naturalWidth ?? 0) > 0,
    PHOTO,
    WAIT,
  );
const says = (page: Page, text: string | RegExp): Promise<void> =>
  page.locator(`${OFFER} small`).filter({ hasText: text }).waitFor(WAIT);
const shoot = async (page: Page, name: string): Promise<void> => {
  if (out) await page.screenshot({ path: join(out, `${name}.png`), clip: { x: 60, y: 70, width: 840, height: 330 } });
};
const worker = () => {
  const [found] = lab.context.serviceWorkers();
  assert.ok(found, 'the service worker runs');
  return found;
};
const states = () =>
  worker().evaluate(async () => {
    const { chrome } = globalThis as unknown as { chrome: Chrome };
    return (await chrome.storage.local.get('picturePacks')).picturePacks as
      Record<string, { status: string; shown: string | null }> | undefined;
  });
const cacheNames = (): Promise<string[]> => worker().evaluate(() => caches.keys());
const parts = (): string[] => server.requests.map(({ path }) => path).filter((path) => path.endsWith('.bin'));

/** Presses Remove in a page of the extension, as the rows in Customize Overclock and in the popup do. */
async function removeAll(): Promise<void> {
  const page = await lab.context.newPage();
  await page.goto(`chrome-extension://${new URL(worker().url()).host}/popup.html`);
  await page.getByText('All settings').click();
  const remove = page.locator('.oc-picture-packs button').filter({ hasText: 'Remove', visible: true });
  await remove.first().waitFor(WAIT);
  for (let left = await remove.count(); left > 0; left--) {
    await remove.first().click();
    await page.waitForFunction(
      (now) =>
        [...document.querySelectorAll<HTMLElement>('.oc-picture-packs button')].filter(
          (button) => button.textContent === 'Remove' && button.checkVisibility(),
        ).length < now,
      left,
      WAIT,
    );
  }
  await page.close();
}

try {
  if (options.bundled) {
    const page = await open();
    assert.match(await photoOf(page), /^url\("chrome-extension:.*\/places\/in\.avif"\)$/u);
    assert.equal(await page.locator('[data-oc-picture], .oc-picture-offer').count(), 0);
    assert.ok((await page.locator('img[src*="/institutions/logos/"]').count()) > 0, 'logos of the package');
    assert.deepEqual(server.requests, [], 'no request');
    assert.deepEqual(await cacheNames(), [], 'nothing is stored');
    assert.equal(await states(), undefined);
    console.log(JSON.stringify({ ok: true, build, requests: 0 }));
  } else {
    step('the offer comes, and nothing is asked before a press');
    const first = await open();
    await first.locator(OFFER).waitFor(WAIT);
    await says(first, /MB, once/u);
    assert.equal(await photoOf(first), '');
    assert.equal(
      await first.locator('.oc-place-picture').isDisabled(),
      true,
      'no credit for a photo that is not there',
    );
    assert.equal(server.requests.length, 0);
    await shoot(first, 'offer-dark');

    step('a script of the page cannot press the button');
    await first.locator(PRESS).evaluate((button) => {
      (button as HTMLElement).click();
    });
    await first.waitForTimeout(500);
    assert.equal(server.requests.length, 0);

    step('slow: the progress shows in both tabs, a second press starts nothing, and a pause stops the server');
    server.faults.speed = 700_000;
    const second = await open();
    await second.evaluate(() => {
      const scope = globalThis as unknown as { moved: string[] };
      scope.moved = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          for (const { node, previousRect: from, currentRect: to } of (entry as unknown as ShiftEntry).sources) {
            const box = node instanceof Element ? node : node?.parentElement;
            scope.moved.push(
              `${box?.className ?? 'gone'} ${[from, to].map(({ x, y, width, height }) => [x, y, width, height].map(Math.round).join(' ')).join(' to ')}`,
            );
          }
        }
      }).observe({ type: 'layout-shift' });
    });
    await first.locator(PRESS).click();
    await says(second, /[1-9.]+ of [\d.]+ MB/u);
    await shoot(second, 'progress-dark');
    await second.locator(PRESS).click();
    await says(first, /^Paused at/u);
    await shoot(first, 'paused-dark');

    const atPause = server.requests.length;
    await first.waitForTimeout(1500);
    assert.equal(server.requests.length, atPause, 'nothing is asked while it is paused');

    step('an ended service worker goes on by itself');
    await Promise.all([first.locator(PRESS).click(), second.waitForTimeout(100)]);
    await says(first, /[1-9.]+ of [\d.]+ MB/u);
    await first.waitForTimeout(2500);
    const session = await lab.context
      .browser()
      ?.newBrowserCDPSession()
      .catch(() => undefined);
    const inspector = session ?? (await lab.context.newCDPSession(first));
    const { targetInfos } = await inspector.send('Target.getTargets');
    const target = targetInfos.find(({ type }) => type === 'service_worker');
    if (target) {
      await inspector.send('Target.closeTarget', { targetId: target.targetId });
      const ended = server.requests.length;
      await first.waitForTimeout(500);
      server.faults.speed = 0;
      for (let wait = 0; server.requests.length === ended && wait < 450; wait++) await first.waitForTimeout(100);
      assert.ok(server.requests.length > ended, 'the alarm goes on with the download');
      step('  (the worker was ended by the inspector)');
    }
    server.faults.speed = 0;
    await Promise.all([hasPhoto(first), hasPhoto(second)]);
    await first.locator(OFFER).waitFor({ ...WAIT, state: 'hidden' });
    await first.waitForFunction(
      () => document.querySelectorAll('.oc-place-tile--logo img[src^="data:"]').length > 3,
      null,
      WAIT,
    );
    for (let wait = 0; (await states())?.logos?.status !== 'ready' && wait < 100; wait++)
      await first.waitForTimeout(100);
    assert.deepEqual(
      Object.values((await states()) ?? {}).map(({ status }) => status),
      ['ready', 'ready'],
    );
    assert.equal(await first.locator('.oc-place-picture').isDisabled(), false);
    await shoot(first, 'photo-dark');
    for (const { headers } of server.requests)
      for (const name of ['cookie', 'referer', 'authorization']) assert.equal(headers[name], undefined, name);
    const sent = [...new Set(server.requests.map(({ path }) => path.replace(/[\da-f]{16}/u, '*')))].sort();
    assert.deepEqual(sent, [
      '/logos/*/manifest.json',
      '/logos/parts/*.bin',
      '/places/*/manifest.json',
      '/places/parts/*.bin',
    ]);
    assert.deepEqual(
      await second.evaluate(() => (globalThis as unknown as { moved: string[] }).moved),
      [],
      'the open page did not move when the pictures came',
    );
    await second.close();

    step('the next page shows them without a request, also with the server away');
    server.faults.down = true;
    const before = server.requests.length;
    const next = await open();
    await hasPhoto(next);
    assert.equal(server.requests.length, before);
    assert.equal(await next.locator('.oc-picture-offer__card').filter({ visible: true }).count(), 0);
    await next.close();

    step('a page that allows no pictures but its own still shows them');
    await lab.context.route(isCountryPage, async (route) => {
      const response = await route.fetch();
      const headers = {
        ...response.headers(),
        'content-security-policy': "img-src 'self'",
      };
      await route.fulfill({ response, headers });
    });
    const strict = await open();
    await hasPhoto(strict);
    await shoot(strict, 'strict-page-dark');
    await lab.context.unroute(isCountryPage);
    await strict.close();

    step('removal takes everything away');
    await removeAll();
    for (let wait = 0; (await cacheNames()).length > 0 && wait < 50; wait++) await first.waitForTimeout(100);
    assert.deepEqual(await cacheNames(), []);
    assert.equal(Object.keys((await states()) ?? {}).length, 0);

    step('a server that is down, then a changed file: said, and nothing of it is kept');
    const third = await open('/ratings/country/India', 'overclock-light');
    await shoot(third, 'offer-light');
    await third.locator(PRESS).click();
    await says(third, /server did not answer/u);
    server.faults.down = false;
    server.faults.changes = true;
    await third.locator(PRESS).click();
    await says(third, /failed its check/u);
    await shoot(third, 'refused-light');
    const kept = await worker().evaluate(async () => {
      let count = 0;
      for (const name of await caches.keys())
        for (const { url } of await (await caches.open(name)).keys()) if (!url.endsWith('manifest.json')) count++;
      return count;
    });
    assert.equal(kept, 0, 'no picture of a changed part is stored');
    server.faults.changes = false;

    step('a full disk: said, and Continue goes on');
    await worker().evaluate(() => {
      const scope = globalThis as unknown as { put?: Cache['put'] };
      scope.put = Cache.prototype.put;
      Cache.prototype.put = () => Promise.reject(new DOMException('no room', 'QuotaExceededError'));
    });
    await third.locator(PRESS).click();
    await says(third, /no room left/u);
    await shoot(third, 'full-light');
    await worker().evaluate(() => {
      const { put } = globalThis as unknown as { put: Cache['put'] };
      Cache.prototype.put = put;
    });

    step('a connection that is cut keeps the parts it has, and goes on after a press');
    server.requests.length = 0;
    server.faults.speed = 4_000_000;
    await third.locator(PRESS).click();
    for (let wait = 0; parts().length < 3 && wait < 200; wait++) await third.waitForTimeout(50);
    server.faults.cuts = 3;
    await says(third, /connection was lost/u);
    await shoot(third, 'lost-light');
    server.faults.speed = 0;
    await third.locator(PRESS).click();
    await hasPhoto(third);
    for (let wait = 0; (await states())?.logos?.status !== 'ready' && wait < 100; wait++)
      await third.waitForTimeout(100);
    const places = parts().filter((path) => path.startsWith('/places/'));
    const twice = places.length - new Set(places).size;
    assert.ok(twice <= 4, `only the cut part came again, ${String(twice)} repeats`);
    await third.close();

    step('pictures that the browser deleted: the fallback and the offer come back');
    await worker().evaluate(async () => {
      for (const name of await caches.keys()) await caches.delete(name);
    });
    const gone = await open('/ratings/country/India', 'overclock-light');
    await says(gone, /browser deleted/u);
    await gone.close();

    step('the cross closes the offer for good');
    const closing = await open();
    await closing.locator('.oc-picture-offer__close').click();
    await closing.locator(OFFER).waitFor({ ...WAIT, state: 'hidden' });
    await shoot(closing, 'closed-dark');
    await closing.reload();
    await closing.locator(PHOTO).waitFor(WAIT);
    await closing.waitForTimeout(500);
    assert.equal(await closing.locator(OFFER).filter({ visible: true }).count(), 0);
    console.log(JSON.stringify({ ok: true, build, steps: steps.length }));
  }
} finally {
  await lab.close();
  server.close();
}
