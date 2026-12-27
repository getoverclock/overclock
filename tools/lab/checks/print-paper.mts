/**
 * Prints a statement, all statements of a round, a blog post and the standings as a PDF does, in a dark and a light look.
 * Paper is white with dark text, holds no part of Overclock that a person sees on the screen, and the text has the width
 * of the paper. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/print-paper.mts <lab build> [folder for the PDFs]
 */
import { join } from 'node:path';

import { ensureMirror, launchLab, openLabPage } from '../browser';

const [build, out] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

/** The width of A4 at 96 px per inch, without the margins of the printer. */
const PAPER = { width: 718, height: 1000 };
const PAGES = [
  { path: '/contest/2294/problem/A', text: '.problem-statement' },
  { path: '/contest/2294/problems', text: '.problem-statement' },
  { path: '/blog/entry/159436', text: '.ttypography' },
  { path: '/contest/2294/standings', text: 'table.standings' },
] as const;
const OURS = '.oc, .oc-head, .oc-skip-link, oc-friend-mark, [data-oc-head-slot], body > [class^="oc-"]';

const fails: string[] = [];
await ensureMirror();
const lab = await launchLab({ build, viewport: PAPER, scale: 1, keepProfile: false });
try {
  // tsx names inner functions through this helper, which a page does not have.
  await lab.context.addInitScript('globalThis.__name = (value) => value');
  for (const theme of ['overclock-dark', 'overclock-light']) {
    for (const { path, text } of PAGES) {
      const { page } = await openLabPage(lab.context, path, theme);
      if (out) await page.pdf({ path: join(out, `${theme}${path.replaceAll('/', '-')}.pdf`), format: 'A4' });
      await page.emulateMedia({ media: 'print' });
      await page.waitForTimeout(500);
      const paper = await page.evaluate(
        ({ textSelector, oursSelector }) => {
          const numbers = (color: string): number[] => (color.match(/[\d.]+/g) ?? []).map(Number);
          const light = ([red = 0, green = 0, blue = 0]: number[]): number =>
            (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
          const seen = [...document.body.querySelectorAll<HTMLElement>('*')].filter((node) =>
            node.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
          );
          const name = (node: Element): string => `${node.tagName}.${String(node.getAttribute('class'))}`;
          return {
            background: getComputedStyle(document.body).backgroundColor,
            paleText: seen
              .filter((node) => [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim()))
              .filter((node) => light(numbers(getComputedStyle(node).color)) > 0.5)
              .map(name),
            darkBoxes: seen
              .filter((node) => {
                const color = numbers(getComputedStyle(node).backgroundColor);
                return (color[3] ?? 1) > 0.2 && light(color) < 0.5;
              })
              .map(name),
            ours: seen.filter((node) => node.matches(oursSelector) && node.offsetWidth > 1).map(name),
            textWidth: document.querySelector(textSelector)?.getBoundingClientRect().width ?? 0,
          };
        },
        { textSelector: text, oursSelector: OURS },
      );
      const where = `${theme} ${path}`;
      console.log(
        where,
        JSON.stringify({ ...paper, paleText: paper.paleText.length, darkBoxes: paper.darkBoxes.length }),
      );
      if (paper.background !== 'rgb(255, 255, 255)') fails.push(`${where}: the paper is ${paper.background}`);
      if (paper.paleText.length) fails.push(`${where}: pale text in ${paper.paleText.slice(0, 3).join(', ')}`);
      if (paper.darkBoxes.length) fails.push(`${where}: a dark box behind ${paper.darkBoxes.slice(0, 3).join(', ')}`);
      if (paper.ours.length) fails.push(`${where}: prints ${paper.ours.slice(0, 3).join(', ')}`);
      // All statements of a round stand in two columns.
      const least = path.endsWith('/problems') ? 250 : 500;
      if (paper.textWidth < least) fails.push(`${where}: the text is ${String(Math.round(paper.textWidth))} px wide`);
      await page.close();
    }
  }
} finally {
  await lab.close();
}
console.log(JSON.stringify({ ok: fails.length === 0, build, fails }));
process.exit(fails.length ? 1 : 0);
