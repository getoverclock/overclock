/**
 * The line at the bottom (D284): Codeforces' footer takes one line of 24 px and loses nothing. Opens Desk, Bench and
 * normal pages in the windows of a laptop, down to the 1120 px where Desk starts, and at a phone's width. Fails when the
 * line is higher, when a word or a link is gone, cut or covered, when a link is under 24 px high, when two parts share a
 * place, when the text is under 4.5:1, or when the server time of a two-sided layout is not in view. Prints the numbers.
 *
 * pnpm exec tsx tools/lab/checks/footer-line.mts <lab build> [--themes overclock-dark,overclock-light]
 */
import { parseArgs } from 'node:util';

import { ensureMirror, launchLab, openLabPage } from '../browser';

const PAGES = {
  desk: '/problemset/problem/2296/J#oc-layout=desk',
  bench: '/problemset/problem/2296/J#oc-layout=bench',
  column: '/problemset/problem/2296/J#oc-layout=column',
  standings: '/contest/2294/standings',
  contests: '/contests',
  home: '/',
} as const;
const SIZES = [
  [1536, 730],
  [1440, 900],
  [1366, 634],
  [1280, 586],
  [1200, 640],
  [1120, 640],
  [390, 760],
] as const;
const LINE_PX = 24;
/** The line with the room over and under it at the end of a page that scrolls. */
const PAGE_END_PX = 48;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { themes: { type: 'string', default: 'overclock-dark,overclock-light' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: 1536, height: 730 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
await lab.context.addInitScript('globalThis.__name = (f) => f');
const faults: string[] = [];

/** Runs in the page: the footer as a person meets it. */
function readFooter(): { height: number; gap: number; faults: string[]; contrast: number } {
  const found: string[] = [];
  const footer = document.querySelector<HTMLElement>('#footer');
  if (!footer) return { height: 0, gap: 0, faults: ['no footer'], contrast: 0 };
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (color: string): number[] => {
    if (!probe) return [0, 0, 0];
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const light = (color: string): number => {
    const [r = 0, g = 0, b = 0] = rgb(color).map((part) => {
      const share = part / 255;
      return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ground = light(getComputedStyle(document.documentElement).backgroundColor);
  let contrast = 21;
  const boxes: { name: string; box: DOMRect }[] = [];
  const texts = document.createTreeWalker(footer, NodeFilter.SHOW_TEXT);
  for (let text = texts.nextNode(); text; text = texts.nextNode()) {
    const parent = text.parentElement;
    const words = text.textContent?.trim() ?? '';
    if (!parent || !words || parent.closest('script, style')) continue;
    const style = getComputedStyle(parent);
    if (style.fontSize === '0px' || !parent.getClientRects().length) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    const box = range.getBoundingClientRect();
    boxes.push({ name: words.slice(0, 24), box });
    if (box.left < -0.5 || box.right > document.documentElement.clientWidth + 0.5) found.push(`"${words}" is cut`);
    const clip = parent.closest('#footer > div')?.getBoundingClientRect();
    if (clip && box.right > clip.right + 1 && getComputedStyle(parent).display !== 'contents' && clip.width > 0)
      found.push(`"${words}" runs out of its place`);
    const ink = light(style.color);
    contrast = Math.min(contrast, (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05));
  }
  for (const [i, { name, box }] of boxes.entries())
    for (const other of boxes.slice(i + 1)) {
      const wide = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
      const high = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
      if (wide > 0.5 && high > 2) found.push(`"${name}" and "${other.name}" share a place`);
    }
  const links = [...footer.querySelectorAll('a')].filter((link) => link.getClientRects().length);
  for (const link of links) {
    const { x, y, width, height } = link.getBoundingClientRect();
    if (height < 23.5) found.push(`the link ${link.pathname} is ${height.toFixed(1)} px high`);
    const top = document.elementFromPoint(x + width / 2, y + height / 2);
    if (!top || !link.contains(top)) found.push(`the link ${link.pathname} is covered`);
  }
  if (links.length !== 5) found.push(`${String(links.length)} links in place of 5`);
  for (const words of ['Copyright', 'Server time', 'Supported by'])
    if (!boxes.some(({ name }) => name.includes(words)) && !footer.innerText.includes(words))
      found.push(`"${words}" is not drawn`);
  const place = footer.getBoundingClientRect();
  const over = [...document.querySelectorAll('#pageContent > *, #sidebar > *')].map((part) =>
    part.checkVisibility() ? part.getBoundingClientRect().bottom : 0,
  );
  return {
    height: Math.round(place.height),
    gap: Math.round(place.top - Math.max(0, ...over)),
    faults: found,
    contrast: Math.round(contrast * 100) / 100,
  };
}

async function judge(name: keyof typeof PAGES, theme: string): Promise<void> {
  const { page } = await openLabPage(lab.context, PAGES[name], theme);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    const isSplit = (name === 'desk' || name === 'bench') && width >= 1120;
    // Lists that load as they come near the end make the page longer
    for (let i = 0; i < 3 && !isSplit; i++) {
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      await page.waitForTimeout(300);
    }
    const seen = await page.evaluate(readFooter);
    const where = `${name} ${theme} ${String(width)}x${String(height)}`;
    const limit = isSplit ? LINE_PX : PAGE_END_PX;
    if (width >= 1120 && seen.height > limit) faults.push(`${where}: ${String(seen.height)} px, over ${String(limit)}`);
    if (seen.contrast < 4.5) faults.push(`${where}: contrast ${String(seen.contrast)}`);
    if (
      isSplit &&
      !(await page.evaluate(() => {
        const box = document.querySelector('#footer')?.getBoundingClientRect();
        return Boolean(box && box.top > 0 && box.bottom <= innerHeight + 0.5 && scrollY === 0);
      }))
    )
      faults.push(`${where}: the server time is not in view`);
    faults.push(...seen.faults.map((fault) => `${where}: ${fault}`));
    console.log(
      JSON.stringify({
        page: name,
        theme,
        size: `${String(width)}x${String(height)}`,
        ...seen,
        faults: seen.faults.length,
      }),
    );
  }
  await page.close();
}

const jobs = values.themes
  .split(',')
  .flatMap((theme) => (Object.keys(PAGES) as (keyof typeof PAGES)[]).map((name) => () => judge(name, theme)));
const work = async (): Promise<void> => {
  for (let job = jobs.shift(); job; job = jobs.shift())
    await job().catch((error: unknown) => faults.push(String(error).slice(0, 300)));
};
await Promise.all([work(), work(), work()]);
await lab.close();
for (const fault of faults) console.error(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, faults: faults.length }));
if (faults.length) process.exitCode = 1;
