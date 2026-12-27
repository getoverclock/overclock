/**
 * Draws the pictures of the store page (docs/store/README.md) from the parts of the product that `shoot.mts` took: five
 * screenshots in front of one long scene that gets brighter, the small promo tile and the marquee.
 *
 *   pnpm exec tsx tools/store/compose.mts <folder of shoot.mts> <folder of the scene> [--out <folder>] [part of a name ...]
 *
 * The scene is a render that stays with the raw files of the owner: `world-6400x800.png` (the five screenshots side by
 * side), `world-tile.png` and `world-marquee.png`.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

import { PNG } from 'pngjs';

import { launchOfflineChromium } from '../lab/browser';
import { REPO_DIR } from '../lab/paths';
import { LOGO_FILE, PACK, type PackPicture, type Panel, STORE_DIR } from './pack';

const { values, positionals } = parseArgs({
  options: { out: { type: 'string', default: STORE_DIR } },
  allowPositionals: true,
});
const [shots, scene, ...only] = positionals;
if (!shots || !scene) throw new Error('Usage: compose.mts <folder of shoot.mts> <folder of the scene>');

const dataUrl = (file: string, type: string): string => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const picture = (folder: string, name: string): string => dataUrl(join(folder, `${name}.png`), 'image/png');
const GEIST = dataUrl(join(REPO_DIR, 'public/fonts/geist-var.woff2'), 'font/woff2');
const LOGO = `<img src="${dataUrl(LOGO_FILE, 'image/svg+xml')}">`;

const STYLE = `
@font-face { font-family: Geist; src: url(${GEIST}) format('woff2'); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
html, body { height: 100%; }
body { position: relative; overflow: hidden; background: #010803; color: #fff; font-family: Geist; -webkit-font-smoothing: antialiased; }
body > * { position: absolute; }
h1 { font-size: 108px; font-weight: 650; letter-spacing: -0.045em; line-height: 1; text-shadow: 0 2px 30px #0006; }
.scene { inset: -48px; }
.shade { inset: 0; background: linear-gradient(180deg, #010803d0 0, #010803a0 250px, #01080300 420px); }
.glow { inset: 0; mix-blend-mode: screen; background: linear-gradient(180deg, #0a5f2a 0, #0d7a2c 30%, #2f9d14 52%, #3fae0a 100%); }
.panel { border-radius: 20px; background-color: #0f0e0c; background-repeat: no-repeat; box-shadow: 0 0 0 1px #ffffff24, 0 24px 60px #000a, 0 6px 16px #0007; }
.below { border-radius: 20px 20px 0 0; }
.lit { box-shadow: 0 0 0 1.5px #b6f52a, 0 0 46px #7fe00066, 0 24px 60px #000b; }
.label { font-size: 23px; font-weight: 620; letter-spacing: -0.02em; white-space: nowrap; }
.corner { right: 64px; top: 62px; display: flex; flex-direction: column; align-items: flex-end; gap: 10px; }
.corner b { display: flex; align-items: center; gap: 10px; font-size: 27px; font-weight: 620; letter-spacing: -0.03em; }
.corner img { width: 40px; }
.corner span { width: 170px; color: #ffffffc8; font-size: 19px; font-weight: 500; letter-spacing: -0.01em; line-height: 1.25; text-align: right; }
`;

/** `shoot.mts` takes three pixels for each pixel of the page. */
const PIXELS = 3;

function panel({ shot, x, y, width, height, scale, isCutBelow, isLit, label }: Panel): string {
  const url = picture(shots ?? '', shot);
  const size = (PNG.sync.read(readFileSync(join(shots ?? '', `${shot}.png`))).width / PIXELS) * scale;
  const name = `panel${isCutBelow ? ' below' : ''}${isLit ? ' lit' : ''}`;
  const above = label
    ? `<div class="label" style="left:${String(x + 4)}px;top:${String(y - 42)}px">${label}</div>`
    : '';
  return `${above}<div class="${name}" style="left:${String(x)}px;top:${String(y)}px;width:${String(width * scale)}px;height:${String(height * scale)}px;background-image:url(${url});background-size:${String(size)}px auto"></div>`;
}

function body(one: PackPicture, index: number): string {
  if (one.kind === 'tile')
    return `<div style="inset:0;background:url(${picture(scene ?? '', 'world-tile')}) center/cover"></div>
      <div style="inset:0;background:radial-gradient(circle at 50% 50%,#010803e0 0,#010803b0 40%,#01080300 75%)"></div>
      <div style="left:110px;top:30px">${LOGO.replace('<img', '<img width="220"')}</div>`;
  if (one.kind === 'marquee')
    return `<div style="inset:0;background:url(${picture(scene ?? '', 'world-marquee')}) center/cover"></div>
      <div style="inset:0;background:linear-gradient(90deg,#010803e8 0,#010803a0 42%,#01080300 75%)"></div>
      <div style="left:64px;top:52px">${LOGO.replace('<img', '<img width="150"')}</div>
      <h1 style="left:72px;top:226px;font-size:124px">Turn it up.</h1>
      <p style="left:78px;top:374px;color:#ffffffd0;font-size:36px;font-weight:500;letter-spacing:-0.02em">Practice tools for Codeforces</p>
      ${one.panels.map(panel).join('')}`;
  // Sharp only behind the first picture. Behind the others it is out of focus, so nothing competes with the product.
  return `<div class="scene" style="background:url(${picture(scene ?? '', 'world-6400x800')}) ${String(48 - one.width * index)}px 48px / 6400px 800px;filter:blur(${index === 0 ? '1.5' : '16'}px)"></div>
    <div class="shade" style="opacity:${String(1 - one.light * 0.75)}"></div><div class="glow" style="opacity:${String(one.light)}"></div>
    <h1 style="left:60px;top:46px">${one.headline.join('<br>')}</h1>
    <div class="corner"><b>${LOGO}Overclock</b><span>${one.note}</span></div>
    ${one.panels.map(panel).join('')}`;
}

/** The same picture without an alpha channel, which the store refuses. */
const opaque = (png: Buffer): Buffer => PNG.sync.write(PNG.sync.read(png), { colorType: 2 });

const browser = await launchOfflineChromium({ args: ['--force-color-profile=srgb'] });
try {
  for (const [index, one] of PACK.entries()) {
    if (only.length > 0 && !only.some((part) => one.file.includes(part))) continue;
    const page = await browser.newPage({ viewport: { width: one.width, height: one.height } });
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${STYLE}</style>${body(one, index)}`);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const file = join(values.out, one.file);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, opaque(await page.screenshot()));
    await page.close();
    console.log(file);
  }
} finally {
  await browser.close();
}
