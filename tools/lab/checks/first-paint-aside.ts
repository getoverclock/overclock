import type { BrowserContext, Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

/** The pages the check loads without `--pages`: Codeforces sends their aside before their posts. */
export const ASIDE_CHECK_PAGES = ['home', 'blog-entry', 'top'] as const;

/** The aside stands beside the posts in the first window and under them in the second. */
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 360, height: 800 },
] as const;
/** 1 is the machine as it is; at 4 the browser paints between the aside and the posts in nearly every load. */
const CPU_RATES = [1, 4] as const;
const TOLERANCE_PX = 1;

export interface Place {
  readonly left: number;
  readonly top: number;
}

/** The aside, or one box of it: where it stood in the first frame that drew it and where it stands after the load. */
export interface AsidePart {
  readonly name: string;
  readonly first: Place;
  /** Null when the part is gone after the load. */
  readonly last: Place | null;
  /** The bottom of the posts in the first frame of the part, null while the page had none. */
  readonly postsBottom: number | null;
}

export interface AsidePaint {
  readonly windowHeight: number;
  /** The top of the posts after the load. */
  readonly postsTop: number;
  /** Whether the aside stands under the posts after the load. */
  readonly stacked: boolean;
  readonly parts: readonly AsidePart[];
}

/** Lists the parts of the aside that a reader would see move or go. */
export function asidePaintFaults({ windowHeight, postsTop, stacked, parts }: AsidePaint): string[] {
  const faults: string[] = [];
  const at = ({ left, top }: Place): string => `${Math.round(left)},${Math.round(top)}`;
  for (const { name, first, last, postsBottom } of parts) {
    const seenFirst = first.top < windowHeight;
    if (!last) {
      if (seenFirst) faults.push(`${name} stood at ${at(first)} and is gone after the load`);
      continue;
    }
    if (stacked && last.top > postsTop) {
      // The posts grow while they load, so a part under them moves; it must only never stand above them.
      if (first.top < (postsBottom ?? windowHeight)) faults.push(`${name} started at ${at(first)}, above the posts`);
      continue;
    }
    const moved = Math.max(Math.abs(first.left - last.left), Math.abs(first.top - last.top));
    if (moved > TOLERANCE_PX && (seenFirst || last.top < windowHeight)) {
      faults.push(`${name} moved from ${at(first)} to ${at(last)}`);
    }
  }
  return faults;
}

// Runs before the page's own scripts. A string, because tsx wraps named functions in a helper the page does not have.
const RECORD = `(() => {
  if (window !== top) return;
  const parts = new Map();
  const place = (element) => { const box = element.getBoundingClientRect(); return { left: box.left, top: box.top + scrollY }; };
  const drawn = (element) => { const box = element.getBoundingClientRect(); return box.width > 0 && box.height > 0 && element.checkVisibility({ visibilityProperty: true }); };
  window.ocAsidePaint = { parts, place, drawn };
  const watch = () => {
    const aside = document.querySelector('#sidebar');
    if (aside) {
      const posts = document.querySelector('#pageContent');
      const postsBottom = posts ? posts.getBoundingClientRect().bottom + scrollY : null;
      const boxes = [...aside.querySelectorAll(':scope > .sidebox')].filter(drawn);
      for (const element of boxes.length && drawn(aside) ? [aside, ...boxes] : boxes) {
        if (!parts.has(element)) parts.set(element, { first: place(element), postsBottom });
      }
    }
    if (document.readyState !== 'complete') requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
})();`;

const READ = `(() => {
  const { parts, place, drawn } = window.ocAsidePaint;
  const aside = document.querySelector('#sidebar');
  const posts = document.querySelector('#pageContent').getBoundingClientRect();
  const name = (element) => element === aside ? 'the aside'
    : element.dataset.ocAsideBlock || element.querySelector('.caption')?.textContent.trim() || 'a box';
  const boxes = [...parts.keys()].filter((element) => element !== aside && drawn(element));
  return {
    windowHeight: innerHeight,
    postsTop: posts.top + scrollY,
    stacked: boxes.length > 0 && boxes.at(-1).getBoundingClientRect().left < posts.right,
    parts: [...parts].map(([element, { first, postsBottom }]) =>
      ({ name: name(element), first, last: drawn(element) ? place(element) : null, postsBottom })),
  };
})()`;

async function recordAsidePaint(
  context: BrowserContext,
  path: string,
  theme: string,
  viewport: (typeof VIEWPORTS)[number],
  rate: number,
): Promise<AsidePaint> {
  let tab: Page | undefined;
  try {
    const { page } = await openLabPage(context, path, theme, async (blank) => {
      tab = blank;
      await blank.setViewportSize(viewport);
      await blank.addInitScript(RECORD);
      const session = await context.newCDPSession(blank);
      await session.send('Emulation.setCPUThrottlingRate', { rate });
    });
    return (await page.evaluate(READ)) as AsidePaint;
  } finally {
    await tab?.close();
  }
}

export interface AsideCheckOptions {
  readonly build: string;
  readonly theme: string;
  readonly pages?: readonly string[];
  readonly runs: number;
}

/**
 * Fails when the aside, or a box in it, stands somewhere else in its first frame than after the load: beside the posts
 * it keeps its place, under the posts it never starts above them. Loads every page at two widths and two CPU speeds.
 */
export async function firstPaintAsideCheck(options: AsideCheckOptions): Promise<Record<string, unknown>> {
  await ensureMirror();
  const { vars } = readFixtureIndex();
  const results = [];
  const lab = await launchLab({ build: options.build, viewport: VIEWPORTS[0], scale: 1, keepProfile: false });
  try {
    for (const page of selectLabPages(options.pages ?? ASIDE_CHECK_PAGES)) {
      for (const viewport of VIEWPORTS) {
        for (const rate of CPU_RATES) {
          const faults = new Map<string, number>();
          let failed = 0;
          for (let run = 0; run < options.runs; run++) {
            const path = resolvePagePath(page, vars);
            const found = asidePaintFaults(await recordAsidePaint(lab.context, path, options.theme, viewport, rate));
            if (found.length) failed++;
            for (const fault of found) faults.set(fault, (faults.get(fault) ?? 0) + 1);
          }
          results.push({
            page: page.id,
            width: viewport.width,
            cpu: rate,
            loads: options.runs,
            failed,
            faults: [...faults].map(([fault, count]) => `${String(count)}x ${fault}`),
          });
        }
      }
    }
  } finally {
    await lab.close();
  }
  return { ok: results.every((result) => result.failed === 0), theme: options.theme, results };
}
