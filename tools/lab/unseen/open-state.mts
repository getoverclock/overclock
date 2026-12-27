/** Opens a state of `states.mts` on a lab page and reads what stands there, for `shoot.mts` and the checks. */
import type { BrowserContext, Page } from 'playwright';

import { openLabPage } from '../browser';
import type { UnseenState } from './states.mts';

/** As text, because tsx adds a helper to a named function that the page does not have. */
export const MEASURE = (target: string): string => `(() => {
  let boxes; try { boxes = window.jQuery ? jQuery(${JSON.stringify(target)}).get() : [...document.querySelectorAll(${JSON.stringify(target)})]; } catch { boxes = []; }
  boxes = boxes.filter((box) => box.checkVisibility());
  if (!boxes.length) return { missing: true };
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const paint = (colors) => { for (const color of ['white', ...colors]) { pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); } return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const light = (rgb) => rgb.map((p) => p / 255).map((p) => (p <= 0.04045 ? p / 12.92 : ((p + 0.055) / 1.055) ** 2.4)).reduce((sum, p, i) => sum + p * [0.2126, 0.7152, 0.0722][i], 0);
  const low = new Map(), cut = [];
  for (const box of boxes) {
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode()); ) {
      const text = node.data.trim(), el = node.parentElement;
      if (text.length < 1 || !el.checkVisibility({ opacityProperty: true }) || el.closest('.ace_editor, script, style, option')) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      const at = range.getBoundingClientRect(); if (!at.width) continue;
      const ground = []; for (let part = el; part; part = part.parentElement) ground.unshift(getComputedStyle(part).backgroundColor);
      const ink = getComputedStyle(el).color;
      const [a, b] = [light(paint(ground)), light(paint([...ground, ink]))].sort((x, y) => x - y);
      const ratio = (b + 0.05) / (a + 0.05);
      const key = el.tagName.toLowerCase() + (el.classList.length ? '.' + [...el.classList].join('.') : '') + ' on ' + paint(ground).join(',') + ' ink ' + paint([...ground, ink]).join(',');
      if (ratio < 4.5 && !low.has(key)) low.set(key, ratio.toFixed(2) + ' "' + text.slice(0, 40) + '" ' + key);
      if (at.right > innerWidth + 1 || at.left < -1) cut.push('"' + text.slice(0, 40) + '" ' + Math.round(at.left) + ' to ' + Math.round(at.right));
    }
  }
  const frame = boxes[0].getBoundingClientRect();
  const bar = document.querySelector('#header, .oc-topbar')?.getBoundingClientRect();
  const controls = [...document.querySelectorAll('.infobar-close, .diff-notifier-close, #facebox .close, .jGrowl-notification .close, .jGrowl-closer, .drafts-close, #cboxClose, #facebox input[type=button], #facebox input[type=submit], #facebox button')].filter((el) => el.checkVisibility()).map((el) => {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
    const covered = x < 0 || y < 0 || x > innerWidth || y > innerHeight ? 'outside the window' : hit && (el.contains(hit) || hit.contains(el)) ? '' : 'under ' + (hit ? hit.tagName + '.' + hit.className : 'nothing');
    return { el: el.tagName.toLowerCase() + '.' + el.className, size: Math.round(r.width) + 'x' + Math.round(r.height), at: Math.round(r.left) + ',' + Math.round(r.top), covered, tab: el.tabIndex, name: el.getAttribute('aria-label') || el.value || el.textContent.trim() };
  });
  return { frame: [frame.left, frame.top, frame.right, frame.bottom].map(Math.round), barBottom: bar && Math.round(bar.bottom), low: [...low.values()].slice(0, 25), cut: [...new Set(cut)].slice(0, 10), sideways: document.documentElement.scrollWidth - innerWidth, controls };
})()`;

export interface StateMeasure {
  readonly missing?: boolean;
  readonly frame: readonly [number, number, number, number];
  readonly low: readonly string[];
  readonly cut: readonly string[];
  readonly controls: readonly {
    readonly el: string;
    readonly size: string;
    readonly covered: string;
    readonly tab: number;
    readonly name: string;
  }[];
}

export async function openState(
  context: BrowserContext,
  state: UnseenState,
  theme: string,
  width: number,
): Promise<{ page: Page; pageErrors: readonly string[]; fault: string }> {
  const { page, pageErrors } = await openLabPage(context, state.path, theme, async (tab) => {
    await tab.setViewportSize({ width, height: 900 });
    tab.on('dialog', (dialog) => void dialog.accept());
    if (state.served) {
      // The page comes through the extension's service worker otherwise, and the route never sees it.
      const session = await context.newCDPSession(tab);
      await session.send('Network.enable');
      await session.send('Network.setBypassServiceWorker', { bypass: true });
      await tab.route(
        (url) => url.pathname === state.path,
        async (route) => {
          const response = await route.fetch();
          let body = await response.text();
          for (const [from, to] of state.served ?? []) {
            if (!body.includes(from)) throw new Error(`The page has no ${from}`);
            body = body.replace(from, to);
          }
          return route.fulfill({ response, body });
        },
      );
    }
    await tab.route(/\/data\//, (route) => {
      const { pathname } = new URL(route.request().url());
      const answer = state.answers?.[pathname];
      return route.fulfill(
        typeof answer === 'string' && !pathname.includes('judgeProtocol')
          ? { contentType: 'text/plain', body: answer }
          : { contentType: 'application/json', body: JSON.stringify(answer ?? {}) },
      );
    });
  });
  let fault = '';
  try {
    await page.evaluate(`(() => { ${state.run} })()`);
  } catch (error) {
    fault = String(error).slice(0, 200);
  }
  await page.waitForTimeout(1800);
  await page.evaluate(
    `(() => { let el; try { el = jQuery(${JSON.stringify(state.target)}).filter(':visible')[0]; } catch {} if (el && !['fixed'].includes(getComputedStyle(el).position) && !el.closest('#facebox, #jGrowl, .drafts-popup, .ac_results')) { const top = el.getBoundingClientRect().top; if (top > 500 || top < 0) scrollBy(0, top - 160); } })()`,
  );
  await page.waitForTimeout(300);
  return { page, pageErrors, fault };
}
