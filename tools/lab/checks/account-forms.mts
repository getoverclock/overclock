/**
 * Checks Enter, Register and Password recovery, the forms of a person who is signed out (D317), with and without an
 * error under each field. At 1440 and 390 px in every theme: nothing of the form leaves the padding of its box, the page
 * does not scroll sideways, the title, the fields and the button share their edges, the words of Remember me stand level
 * with their box, links and errors reach 4.5:1, and the two fields that Codeforces hides from people stay hidden.
 * Nothing is sent.
 *
 * pnpm exec tsx tools/lab/checks/account-forms.mts <lab build> [--themes a,b] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { ensureMirror, launchLab, openLabPage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { themes: { type: 'string' }, out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const themes = options.themes?.split(',') ?? PALETTE_THEMES.map(({ id }) => id);
const pages = selectLabPages(['enter', 'register', 'password-recovery']);
const TABS = 3;

/** Writes the error row of Codeforces under each field that a person sees. */
function addErrors(): void {
  for (const field of document.querySelectorAll('#pageContent tr:not(.additional-field) td.field-name + td > input')) {
    const row = document.createElement('tr');
    row.className = 'subscription-row';
    row.innerHTML = `<td>&nbsp;</td><td><div class="shiftUp"><span class="error for__${(field as HTMLInputElement).name}">Invalid handle/email or password, or a longer message that needs two lines</span></div></td>`;
    field.closest('tr')?.after(row);
  }
}

/** Runs in the page: every rule of the look that is broken, in words. */
function readFaults(): string[] {
  const faults: string[] = [];
  const box = document.querySelector('#pageContent div.roundbox:has(table.table-form)');
  const title = document.querySelector('#pageContent h5');
  const column = document.querySelector('#pageContent')?.getBoundingClientRect();
  if (!box || !column) return ['the page has no form'];
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('No canvas');
  const light = (layers: readonly string[]): number => {
    for (const layer of ['#fff', ...layers]) {
      pen.fillStyle = layer;
      pen.fillRect(0, 0, 1, 1);
    }
    return [...pen.getImageData(0, 0, 1, 1).data]
      .slice(0, 3)
      .map((part) => part / 255)
      .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
      .reduce((sum, part, at) => sum + part * (([0.2126, 0.7152, 0.0722] as const)[at] ?? 0), 0);
  };
  const edges = box.getBoundingClientRect();
  const name = (node: Element): string =>
    `${node.tagName.toLowerCase()} "${(node.getAttribute('name') ?? node.textContent).trim().slice(0, 30)}"`;
  const seen = (query: string, root: Element | Document = box): Element[] =>
    [...root.querySelectorAll(query)].filter((node) => node.checkVisibility() && node.getClientRects().length > 0);

  for (const node of seen('input, label, a, span.notice, span.error, div.notice, td.field-name')) {
    const { left, right } = node.getBoundingClientRect();
    if (left < edges.left + 12 || right > edges.right - 12) faults.push(`${name(node)} leaves the padding of the box`);
  }
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth)
    faults.push('the page scrolls sideways');

  const fields = seen('td.field-name + td > input').map((node) => node.getBoundingClientRect());
  const button = seen('input.submit')[0]?.getBoundingClientRect();
  const [field] = fields;
  if (!field || !button) return [...faults, 'a field or the button is missing'];
  if (
    [...fields, button].some(({ left, right }) => Math.abs(left - field.left) > 1 || Math.abs(right - field.right) > 1)
  )
    faults.push('the fields and the button do not share their edges');
  if (title && Math.abs(title.getBoundingClientRect().left - edges.left) > 1)
    faults.push('the title does not start on the edge of the box');
  if (Math.abs(edges.left + edges.right - column.left - column.right) > 2) faults.push('the box is not in the middle');

  const tick = seen('input[type="checkbox"]')[0];
  if (tick?.parentElement) {
    const words = document.createRange();
    words.selectNodeContents(tick.parentElement);
    words.setStartAfter(tick);
    const [a, b] = [tick.getBoundingClientRect(), words.getBoundingClientRect()];
    if (Math.abs(a.top + a.bottom - b.top - b.bottom) > 3) faults.push('Remember me is not level with its box');
  }

  for (const node of [...seen('#pageContent > div > a', document), ...seen('a, span.error')]) {
    const layers: string[] = [];
    for (let at: Element | null = node; at; at = at.parentElement) layers.unshift(getComputedStyle(at).backgroundColor);
    const [a = 0, b = 0] = [light(layers), light([...layers, getComputedStyle(node).color])].sort((x, y) => y - x);
    const contrast = (a + 0.05) / (b + 0.05);
    if (contrast < 4.5) faults.push(`${name(node)} has ${contrast.toFixed(2)}:1`);
  }
  for (const node of seen('tr.additional-field')) faults.push(`a hidden field shows: ${name(node)}`);
  return faults;
}

const faults: string[] = [];
let judged = 0;
await ensureMirror();
if (options.out) mkdirSync(options.out, { recursive: true });
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
const waiting = themes.flatMap((theme) => pages.map((page) => ({ theme, page })));
await Promise.all(
  Array.from({ length: TABS }, async () => {
    for (let item = waiting.shift(); item; item = waiting.shift()) {
      const { theme, page: labPage } = item;
      const { page } = await openLabPage(lab.context, resolvePagePath(labPage, {}), theme, async (tab) => {
        // tsx wraps named functions in a helper that a page does not have.
        await tab.addInitScript('globalThis.__name ??= (work) => work');
      });
      for (const state of ['', ', with errors']) {
        if (state) await page.evaluate(addErrors);
        for (const width of [1440, 390]) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForTimeout(300);
          judged += 1;
          for (const fault of await page.evaluate(readFaults))
            faults.push(`${labPage.id}, ${theme} at ${String(width)} px${state}: ${fault}`);
          if (options.out)
            await page.screenshot({
              path: join(options.out, `${labPage.id}-${theme}-${String(width)}${state ? '-error' : ''}.png`),
            });
        }
      }
      await page.close();
    }
  }),
);
await lab.close();
console.log(`${String(judged)} views, ${String(faults.length)} faults`);
for (const fault of faults) console.log(`- ${fault}`);
process.exitCode = faults.length ? 1 : 0;
