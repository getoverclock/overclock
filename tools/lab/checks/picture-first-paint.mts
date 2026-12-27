/**
 * Checks that stored pictures come without a flash, on a processor slowed 6 times. It samples every frame of each load
 * of a light build (`pnpm lab build <name> --pictures download`) whose packs are here. No frame may show an empty place
 * for the photo or the fallback of a picture, and the head and the list under it may not move once they are drawn. It counts frames
 * and not milliseconds, so it holds on a busy machine too.
 *
 * A logo of the package also stands empty for a few frames while Chrome reads its file, so those frames are printed and
 * are no fault. `--bundled` gives the number of a build with its pictures in the package.
 *
 * pnpm exec tsx tools/lab/checks/picture-first-paint.mts <build> [--bundled] [--loads 5] [--cpu 6]
 */
import { parseArgs } from 'node:util';

import { gotoLabPage, launchLab } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { labOrigin, readFixtureIndex } from '../paths';
import { startPicturesServer } from '../pictures-server';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    bundled: { type: 'boolean', default: false },
    loads: { type: 'string', default: '5' },
    cpu: { type: 'string', default: '6' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const PAGES = ['ratings-country', 'ratings-city', 'ratings-organization'];

/** What the pictures of one frame look like, and in how many frames in a row. */
interface Look {
  photo: 'none' | 'empty' | 'fallback' | 'photo';
  /** Logo places in the window that wait, that show the fallback, and that show a logo. */
  logos: { empty: number; fallback: number; logo: number };
  /** Height of the head, and how far under its top the list starts. */
  place: string;
  frames: number;
}

/** Runs before the page's own scripts. A string, because tsx would add helpers that the page does not have. */
const WATCH = `
  globalThis.__looks = [];
  const inWindow = (element) => {
    const { top, bottom, height } = element.getBoundingClientRect();
    return height > 0 && top < innerHeight && bottom > 0;
  };
  const sample = () => {
    const head = document.querySelector('.oc-place-picture__photo');
    const image = head?.querySelector('img');
    const photo = !head || !inWindow(head) ? 'none'
      : head.dataset.ocPicture === 'missing' ? 'fallback'
      : image?.complete && image.naturalWidth || head.style.getPropertyValue('--oc-place-photo') ? 'photo' : 'empty';
    const logos = { empty: 0, fallback: 0, logo: 0 };
    for (const tile of document.querySelectorAll('.oc-place-tile[data-oc-picture], .oc-place-tile--logo')) {
      if (!inWindow(tile)) continue;
      const logo = tile.querySelector('img');
      if (logo?.complete && logo.naturalWidth) logos.logo++;
      else if (tile.dataset.ocPicture === 'missing') logos.fallback++;
      else logos.empty++;
    }
    const top = document.querySelector('.oc-place-head')?.getBoundingClientRect();
    const list = document.querySelector('.ratingsDatatable')?.getBoundingClientRect();
    const place = top?.height && list ? Math.round(top.height) + ' ' + Math.round(list.top - top.top) : '';
    const last = __looks.at(-1);
    const look = { photo, logos, place };
    if (last && JSON.stringify(look) === JSON.stringify({ photo: last.photo, logos: last.logos, place: last.place })) last.frames++;
    else __looks.push({ ...look, frames: 1 });
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);`;

const server = await startPicturesServer();
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  picturesPort: server.port,
});

/** The download as after a press: the alarm of the keeper finds packs that load. */
async function storePacks(): Promise<void> {
  const [worker] = lab.context.serviceWorkers();
  if (!worker) throw new Error('the service worker does not run');
  await worker.evaluate(async () => {
    const { chrome } = globalThis as unknown as {
      chrome: {
        storage: { local: { set(values: object): Promise<void> } };
        alarms: { create(name: string, info: object): Promise<void> };
      };
    };
    const loading = { status: 'loading', received: 0, shown: null };
    await chrome.storage.local.set({ picturePacks: { places: loading, logos: loading } });
    await chrome.alarms.create('oc-picture-packs', { delayInMinutes: 0.01, periodInMinutes: 0.5 });
  });
  for (let wait = 0; ; wait++) {
    const statuses = await worker.evaluate(async () => {
      const { chrome } = globalThis as unknown as {
        chrome: {
          storage: { local: { get(key: string): Promise<Record<string, Record<string, { status: string }>>> } };
        };
      };
      return Object.values((await chrome.storage.local.get('picturePacks')).picturePacks ?? {}).map(
        ({ status }) => status,
      );
    });
    if (statuses.every((status) => status === 'ready')) return;
    if (wait === 600) throw new Error(`the packs are ${statuses.join(' and ')} after 60 s`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

const { vars } = readFixtureIndex();
const faults = new Set<string>();
const report: Record<string, object> = {};
try {
  if (!options.bundled) await storePacks();
  for (const { id, path, label } of selectLabPages(PAGES)) {
    const url = new URL(resolvePagePath({ id, path, label }, vars), labOrigin());
    url.searchParams.set('oc-theme', 'overclock-dark');
    const seen = { frames: 0, emptyPhoto: 0, fallbackPhoto: 0, photo: 0, emptyLogos: 0, fallbackLogos: 0, logos: 0 };
    // The first load tells the page which packs are here, so it is not judged.
    for (let load = 0; load <= Number(options.loads); load++) {
      const page = await lab.context.newPage();
      await page.addInitScript(WATCH);
      const devtools = await lab.context.newCDPSession(page);
      await devtools.send('Emulation.setCPUThrottlingRate', { rate: Number(options.cpu) });
      await gotoLabPage(page, url, 120_000);
      await page.waitForTimeout(3000);
      const looks = (await page.evaluate('__looks')) as Look[];
      await page.close();
      if (load === 0) continue;
      for (const { photo, logos, frames } of looks) {
        seen.frames += frames;
        if (photo === 'empty') seen.emptyPhoto += frames;
        if (photo === 'fallback') seen.fallbackPhoto += frames;
        if (photo === 'photo') seen.photo += frames;
        if (logos.empty > 0) seen.emptyLogos += frames;
        if (logos.fallback > 0) seen.fallbackLogos += frames;
        if (logos.logo > 0) seen.logos += frames;
      }
      const places = [...new Set(looks.map(({ place }) => place).filter(Boolean))];
      if (places.length > 1) faults.add(`${id}: the head or the list moves, ${places.join(' then ')}`);
      const end = looks.at(-1);
      if (!end || end.photo === 'empty' || end.photo === 'fallback') faults.add(`${id}: the photo never came`);
    }
    report[id] = seen;
    if (seen.emptyPhoto > 0) faults.add(`${id}: ${String(seen.emptyPhoto)} frames with an empty photo`);
    if (seen.fallbackPhoto > 0) faults.add(`${id}: ${String(seen.fallbackPhoto)} frames with the flag`);
    if (seen.fallbackLogos > 0) faults.add(`${id}: ${String(seen.fallbackLogos)} frames with a building`);
  }
} finally {
  await lab.close();
  server.close();
}
console.table(report);
console.log(JSON.stringify({ ok: faults.size === 0, build, faults: [...faults] }));
if (faults.size > 0) process.exitCode = 1;
