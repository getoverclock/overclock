/**
 * Measures the text on every photo that fills the head of a country or city page of Ratings (D225): each photo is put
 * into the head of the lab page of India, the text is made invisible, and the color of every text is compared with the
 * worst real pixel behind it. In Dark and Light, on a desktop and a phone width. Exits with an error under 4.5 to 1.
 *
 * In every theme it does the same on a plain white and a plain black photo, the worst photos there can be, and fails
 * when the wash has an edge there. With `--plain` it does only this part.
 *
 * With `--out` it also writes contact sheets of all heads as a person sees them, in the order of the keys.
 *
 * It needs `pnpm lab derive-friends` and `pnpm lab derive-ratings` once.
 *
 * pnpm exec tsx tools/lab/checks/place-picture-contrast.mts <lab build> [--plain] [--out <folder for sheets>]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { PNG } from 'pngjs';

import { contrastRatio, parseColor, type Rgba } from '../../../src/platforms/codeforces/dev/design-audit-rules';
import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { readPlacePictures } from '../../build/place-pictures';
import { launchLab, openLabPage } from '../browser';

const SMALLEST = 4.5;
/** The largest change of slope of the wash, see `sharpestCorner`. A phone has the whole fade in 104 px. */
const CORNER = { desktop: 0.55, phone: 1.8 };
const WITH_PHOTOS = ['overclock-dark', 'overclock-light'];
const SHEET = { columns: 3, rows: 14 };

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, plain: { type: 'boolean', default: false } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });

const pictures = readPlacePictures().filter(({ side }) => !side);
const faults: string[] = [];
const lowest: { ratio: number; where: string }[] = [];
const plainLowest: { ratio: number; where: string }[] = [];
const corners: { corner: number; where: string }[] = [];
let judged = 0;

/** The lowest contrast of a text color with a pixel of a box, in CSS px on a picture of 1 px per CSS px. */
function lowestIn(image: PNG, color: Rgba, box: { x: number; y: number; width: number; height: number }): number {
  let least = Infinity;
  for (let y = Math.floor(box.y); y < Math.ceil(box.y + box.height); y++)
    for (let x = Math.floor(box.x); x < Math.ceil(box.x + box.width); x++) {
      const at = (y * image.width + x) * 4;
      const [r = 0, g = 0, b = 0] = image.data.subarray(at, at + 3);
      least = Math.min(least, contrastRatio(color, [r, g, b, 1]));
    }
  return least;
}

/**
 * The sharpest corner of the wash on a photo of one color: how much its slope changes from one window of pixels to the
 * next, in steps of 0 to 255 per px. An eye sees a corner on a plain sky as an edge, however soft the fade is.
 */
function sharpestCorner(image: PNG, isPhone: boolean): number {
  const step = isPhone ? 8 : 16;
  const [length, across] = isPhone ? [image.height, image.width] : [image.width, image.height];
  const line: number[] = [];
  for (let along = 12; along < length - 12; along++) {
    let sum = 0;
    for (let other = 20; other < across - 20; other++) {
      const at = isPhone ? (along * image.width + other) * 4 : (other * image.width + along) * 4;
      sum += (image.data[at] ?? 0) + (image.data[at + 1] ?? 0) + (image.data[at + 2] ?? 0);
    }
    line.push(sum / (3 * (across - 40)));
  }
  let sharpest = 0;
  for (let at = step; at < line.length - step; at++) {
    const before = ((line[at] ?? 0) - (line[at - step] ?? 0)) / step;
    const after = ((line[at + step] ?? 0) - (line[at] ?? 0)) / step;
    sharpest = Math.max(sharpest, Math.abs(after - before));
  }
  return sharpest;
}

/** Copies a picture into a cell of a sheet at half its size. */
function putHalf(image: PNG, sheet: PNG, left: number, top: number): void {
  for (let y = 0; y < Math.floor(image.height / 2); y++)
    for (let x = 0; x < Math.floor(image.width / 2); x++)
      for (let part = 0; part < 4; part++) {
        const at = (dx: number, dy: number): number =>
          image.data[((y * 2 + dy) * image.width + x * 2 + dx) * 4 + part] ?? 0;
        sheet.data[((top + y) * sheet.width + left + x) * 4 + part] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
      }
}

for (const width of [1440, 360]) {
  const lab = await launchLab({
    build,
    viewport: { width, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    // The page of the world has the list of countries, and after it the head has its longest line.
    const world = await openLabPage(lab.context, '/ratings', 'overclock-dark');
    await world.page.waitForTimeout(500);
    await world.page.close();
    for (const { id: theme } of PALETTE_THEMES) {
      const { page } = await openLabPage(lab.context, '/ratings/country/India', theme);
      const head = page.locator('.oc-place-head--wide');
      const texts = await head.evaluate((element) => {
        const base = element.getBoundingClientRect();
        const walker = document.createTreeWalker(element, 4);
        const found: { text: string; color: string; x: number; y: number; width: number; height: number }[] = [];
        while (walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(walker.currentNode);
          const box = range.getBoundingClientRect();
          const parent = walker.currentNode.parentElement;
          if (box.width === 0 || !parent?.checkVisibility()) continue;
          const { x, y, width: wide, height } = box;
          const { color } = getComputedStyle(parent);
          found.push({
            text: walker.currentNode.textContent ?? '',
            color,
            x: x - base.x,
            y: y - base.y,
            width: wide,
            height,
          });
        }
        return found;
      });
      if (texts.length < 3) throw new Error('the head misses a text: a name, its people and its place are needed');
      const colors = texts.map((text) => ({ ...text, rgba: parseColor(text.color) }));
      const heads: PNG[] = [];
      for (const plain of ['white', 'black']) {
        const hide = await page.addStyleTag({
          content: '.oc-place-head--wide .oc-place-head__main > * { opacity: 0 }',
        });
        const photo = head.locator('.oc-place-picture__photo');
        const address = await photo.evaluate((element, color) => {
          const { style } = element as HTMLElement;
          const before = style.getPropertyValue('--oc-place-photo');
          style.setProperty('--oc-place-photo', `linear-gradient(${color}, ${color})`);
          return before;
        }, plain);
        const bare = PNG.sync.read(await head.screenshot());
        await photo.evaluate((element, before) => {
          (element as HTMLElement).style.setProperty('--oc-place-photo', before);
        }, address);
        await hide.evaluate((style) => {
          (style as HTMLElement).remove();
        });
        judged++;
        const where = `plain ${plain}, ${theme}, ${String(width)} px`;
        const right = (Math.floor(bare.height / 2) * bare.width + bare.width - 20) * 4;
        const top = (12 * bare.width + Math.floor(bare.width / 2)) * 4;
        const shown = bare.data[width < 640 ? top : right] ?? -1;
        if (Math.abs(shown - (plain === 'white' ? 255 : 0)) > 12)
          throw new Error(`${where}: the photo was not painted`);
        const corner = sharpestCorner(bare, width < 640);
        corners.push({ corner, where });
        if (corner > (width < 640 ? CORNER.phone : CORNER.desktop))
          faults.push(`${where}: the wash has an edge, its slope changes by ${corner.toFixed(2)}`);
        for (const { text, rgba, ...box } of colors) {
          if (!rgba) throw new Error(`the color of "${text}" cannot be read`);
          const ratio = lowestIn(bare, rgba, box);
          plainLowest.push({ ratio, where: `${where}, "${text}"` });
          if (ratio < SMALLEST) faults.push(`${where}, "${text}": ${ratio.toFixed(2)} to 1`);
        }
      }
      for (const { key } of WITH_PHOTOS.includes(theme) && !options.plain ? pictures : []) {
        await head.evaluate(async (element, name) => {
          const photo = element.querySelector<HTMLElement>('.oc-place-picture__photo');
          if (!photo) throw new Error('the head has no photo');
          const address = photo.style
            .getPropertyValue('--oc-place-photo')
            .replace(/places\/.+\.avif/u, `places/${name}.avif`);
          const image = new Image();
          image.src = address.slice(5, -2);
          await image.decode();
          photo.style.setProperty('--oc-place-photo', address);
        }, key);
        const hide = await page.addStyleTag({
          content: '.oc-place-head--wide .oc-place-head__main > * { opacity: 0 }',
        });
        const bare = PNG.sync.read(await head.screenshot());
        await hide.evaluate((style) => {
          (style as HTMLElement).remove();
        });
        judged++;
        for (const { text, rgba, ...box } of colors) {
          if (!rgba) throw new Error(`the color of "${text}" cannot be read`);
          const ratio = lowestIn(bare, rgba, box);
          const where = `${key}, ${theme}, ${String(width)} px, "${text}"`;
          lowest.push({ ratio, where });
          if (ratio < SMALLEST) faults.push(`${where}: ${ratio.toFixed(2)} to 1`);
        }
        if (out) heads.push(PNG.sync.read(await head.screenshot()));
      }
      const [size] = heads;
      for (let start = 0; out && size && start < heads.length; start += SHEET.columns * SHEET.rows) {
        const cell = { width: Math.floor(size.width / 2) + 6, height: Math.floor(size.height / 2) + 6 };
        const sheet = new PNG({ width: cell.width * SHEET.columns, height: cell.height * SHEET.rows });
        heads.slice(start, start + SHEET.columns * SHEET.rows).forEach((image, index) => {
          const row = Math.floor(index / SHEET.columns);
          putHalf(image, sheet, (index % SHEET.columns) * cell.width, row * cell.height);
        });
        const name = `${theme.replace('overclock-', '')}-${String(width)}-${String(start / (SHEET.columns * SHEET.rows))}.png`;
        writeFileSync(join(out, name), PNG.sync.write(sheet));
      }
      await page.close();
    }
  } finally {
    await lab.close();
  }
}

lowest.sort((a, b) => a.ratio - b.ratio);
const ok = faults.length === 0 && judged > 0;
const least = lowest.slice(0, 5).map(({ ratio, where }) => `${ratio.toFixed(2)}: ${where}`);
plainLowest.sort((a, b) => a.ratio - b.ratio);
const leastOnPlain = plainLowest.slice(0, 5).map(({ ratio, where }) => `${ratio.toFixed(2)}: ${where}`);
corners.sort((a, b) => b.corner - a.corner);
const sharpest = [false, true].map((isPhone) => {
  const found = corners.find(({ where }) => where.endsWith(' 360 px') === isPhone);
  return found ? `${found.corner.toFixed(2)}: ${found.where}` : '';
});
console.log(JSON.stringify({ ok, judged, least, leastOnPlain, sharpest, faults: faults.slice(0, 40) }, null, 2));
process.exit(ok ? 0 : 1);
