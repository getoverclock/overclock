import type { Page } from 'playwright';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from './browser';

/** One Overclock layer that opens over the page, and how a person opens it. */
interface Layer {
  readonly name: string;
  readonly path: string;
  readonly selector: string;
  /** The first visible match is clicked, or hovered when the layer opens on hover. */
  readonly trigger: string;
  readonly on?: 'click' | 'hover';
  /** Hovered before the trigger, for a button that shows with the pointer on its row. */
  readonly near?: string;
  /** Skinned looks have no such trigger. */
  readonly classicOnly?: boolean;
  /** Classic has no such trigger. */
  readonly skinnedOnly?: boolean;
}

const TAB_EDITOR = 'li.oc-tab-edit > .oc-tab-edit-btn';

/** Layers that open in Classic. Add a row for every new popover, menu, panel or card. */
export const LAYERS: readonly Layer[] = [
  ...['/', '/problemset', '/ratings', '/contest/2294/standings'].map((path) => ({
    name: `tab editor on ${path}`,
    path,
    selector: '.oc-tabs-pop',
    trigger: TAB_EDITOR,
    classicOnly: true,
  })),
  {
    name: 'Customize panel',
    path: '/',
    selector: '.oc-sheet',
    trigger: `${TAB_EDITOR}[aria-label*="Customize Overclock"], ${TAB_EDITOR}[title*="Customize Overclock"]`,
    classicOnly: true,
  },
  {
    name: 'command palette',
    path: '/problemset',
    selector: 'dialog.oc-palette',
    // Classic shows the first button, the bar of the palette themes the second.
    trigger: '.oc-k-btn, .oc-jump',
  },
  {
    name: 'user hover card',
    path: '/ratings',
    selector: '.oc-hovercard',
    trigger: '#pageContent td a[href^="/profile/"]',
    on: 'hover',
  },
  {
    name: 'problem hover card',
    path: '/contest/2294/status',
    selector: '.oc-hovercard',
    trigger: '#pageContent td a[href*="/problem/"]',
    on: 'hover',
  },
  {
    name: 'problem peek',
    path: '/problemset',
    selector: '.oc-peek-sheet',
    trigger: '.oc-peek-btn',
    near: 'table.problems tr:has(.oc-peek-btn)',
  },
  {
    name: 'failed test panel',
    path: '/contest/2294/status',
    selector: '.oc-sheet',
    trigger: '.oc-show-test',
    near: 'tr:has(.oc-show-test)',
  },
  {
    name: 'language list, custom test',
    path: '/problemset/customtest',
    selector: '.oc-lang-pop',
    trigger: '.oc-lang-trigger',
  },
  {
    name: 'language list, submit page',
    path: '/problemset/submit',
    selector: '.oc-lang-pop',
    trigger: '.oc-lang-trigger',
  },
  {
    name: 'language list, problem page',
    path: '/problemset/problem/4/A',
    selector: '.oc-lang-pop',
    trigger: '.oc-lang-trigger',
  },
  {
    name: 'aside as a sheet, Desk',
    path: '/problemset/problem/4/A#oc-layout=desk',
    selector: '#sidebar[data-oc-sheet-open]',
    trigger: '.oc-sidebar-tools .oc-button',
    skinnedOnly: true,
  },
  {
    name: 'profile Customize popover',
    path: '/profile/tourist',
    selector: '.oc-pi-customize',
    trigger: '[popovertarget="oc-pi-customize"]',
  },
  {
    name: 'profile card picker',
    path: '/profile/tourist',
    selector: '#oc-card-style',
    trigger: '.oc-pc-style',
    skinnedOnly: true,
  },
  {
    name: 'activity look panel',
    path: '/profile/tourist',
    selector: '#oc-activity-style',
    trigger: '.oc-activity-button',
    skinnedOnly: true,
  },
  ...['Group', 'Sort'].map((name) => ({
    name: `friends page, ${name} menu`,
    path: '/friends',
    selector: '.oc-friends-menu:popover-open',
    trigger: `.oc-friends-choice[aria-label^="${name} by"]`,
    skinnedOnly: true,
  })),
  {
    name: 'tooltip',
    path: '/profile/tourist',
    selector: '.oc-tooltip:popover-open',
    trigger: '.oc-pi .oc-button--icon:is([title], [data-tip])',
    on: 'hover',
  },
  { name: 'toast', path: '/problemset', selector: '.oc-toasts > .oc-toast', trigger: '' },
];

export interface LayerResult {
  readonly name: string;
  readonly ok: boolean;
  /** Points of the layer, on a grid of 7 by 9, where the page is drawn over it. */
  readonly covered: number;
  readonly points: number;
  /** The elements drawn over the layer. */
  readonly by: readonly string[];
  /** Controls of the layer that a click would not reach. */
  readonly blocked: readonly string[];
  readonly controls: number;
  readonly error?: string;
}

/**
 * Runs in the page: what lies on top at a grid of points inside the layer, and at the centre of each of its controls.
 * Parts of the layer outside the window, or scrolled out of their list, are left out.
 */
function probeLayer(selector: string): Omit<LayerResult, 'name' | 'ok'> {
  const layer = [...document.querySelectorAll<HTMLElement>(selector)].find((node) => node.getClientRects().length > 0);
  if (!layer) return { covered: 0, points: 0, by: [], blocked: [], controls: 0, error: 'the layer did not open' };
  const box = layer.getBoundingClientRect();
  const by = new Set<string>();
  let covered = 0;
  let points = 0;
  // Hit testing skips a layer that lets the pointer through, such as a tooltip, although it is drawn on top.
  layer.style.setProperty('pointer-events', 'auto', 'important');
  for (let column = 0; column < 7; column++) {
    for (let row = 0; row < 9; row++) {
      const x = box.left + 6 + ((box.width - 12) * column) / 6;
      const y = box.top + 6 + ((box.height - 12) * row) / 8;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      points++;
      const top = document.elementFromPoint(x, y);
      if (top && layer.contains(top)) continue;
      covered++;
      if (top)
        by.add(`${top.localName}${top.id ? `#${top.id}` : ''}${[...top.classList].map((c) => `.${c}`).join('')}`);
    }
  }
  layer.style.removeProperty('pointer-events');
  const blocked: string[] = [];
  let controls = 0;
  for (const control of layer.querySelectorAll<HTMLElement>('button, a[href], input, select, [role="switch"]')) {
    const own = control.getBoundingClientRect();
    if (own.width < 4 || own.height < 4 || control.matches(':disabled')) continue;
    const x = own.left + own.width / 2;
    const y = own.top + own.height / 2;
    if (x < box.left || y < box.top || x > box.right || y > box.bottom || x >= innerWidth || y >= innerHeight) continue;
    const top = document.elementFromPoint(x, y);
    // A control scrolled out of its list lies under another part of the same layer, which is as it should be.
    if (top && layer.contains(top)) {
      controls++;
      continue;
    }
    controls++;
    blocked.push((control.getAttribute('aria-label') ?? control.textContent).trim().slice(0, 40));
  }
  return { covered, points, by: [...by].slice(0, 6), blocked: blocked.slice(0, 12), controls };
}

async function openLayer(page: Page, layer: Layer): Promise<void> {
  if (!layer.trigger) {
    // A toast answers an action that needs a signed-in session, so the lab adds one with the same markup.
    await page.evaluate(() => {
      const toast = document.createElement('div');
      toast.className = 'oc oc-toast';
      toast.innerHTML =
        '<div class="oc-toast__body"><div class="oc-toast__title">A message from the lab</div></div><button class="oc-button">Action</button>';
      let stack = document.querySelector('.oc-toasts');
      if (!stack) {
        stack = document.createElement('div');
        stack.className = 'oc-toasts';
        document.body.append(stack);
      }
      stack.append(toast);
    });
    return;
  }
  if (layer.near) await page.locator(layer.near).first().hover();
  const trigger = page.locator(layer.trigger).filter({ visible: true }).first();
  // A tooltip closes on scroll, and the scroll event comes a frame after the scroll itself.
  await trigger.scrollIntoViewIfNeeded({ timeout: 10_000 });
  await page.waitForTimeout(300);
  if (layer.on === 'hover') await trigger.hover({ timeout: 10_000 });
  else await trigger.click({ timeout: 10_000 });
}

/** Opens every Overclock layer with real input and checks that it lies over the page and that its controls react. */
export async function layersCheck(options: {
  launch: LaunchOptions;
  theme: string;
}): Promise<{ ok: boolean; layers: LayerResult[] }> {
  await ensureMirror();
  const lab = await launchLab({ ...options.launch, userSettings: false });
  const layers: LayerResult[] = [];
  try {
    for (const layer of LAYERS) {
      if (layer.classicOnly && options.theme !== 'classic') continue;
      if (layer.skinnedOnly && options.theme === 'classic') continue;
      const { page } = await openLabPage(lab.context, layer.path, options.theme);
      let result: Omit<LayerResult, 'name' | 'ok'>;
      try {
        await openLayer(page, layer);
        await page.waitForTimeout(1200);
        result = await page.evaluate(probeLayer, layer.selector);
      } catch (error) {
        result = { covered: 0, points: 0, by: [], blocked: [], controls: 0, error: String(error).slice(0, 200) };
      }
      const ok = !result.error && result.points > 0 && result.covered === 0 && result.blocked.length === 0;
      layers.push({ name: layer.name, ok, ...result });
      await page.close();
    }
  } finally {
    await lab.close();
  }
  return { ok: layers.every((layer) => layer.ok), layers };
}
