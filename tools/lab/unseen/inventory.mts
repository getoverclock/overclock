/**
 * Lists the classes and ids of Codeforces' own style sheets that no saved page shows, and the parts that saved pages
 * hold but hide. Without Overclock, so that only the site decides what shows.
 *
 * pnpm exec tsx tools/lab/unseen/inventory.mts <lab build> <out.json>
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { launchLab } from '../browser';
import { LAB_DIR, labOrigin, readFixtureIndex } from '../paths';

const [build, out] = process.argv.slice(2);
if (!build || !out) throw new Error('Name a lab build and an output file');

interface Name {
  readonly at: string;
  readonly rule: string;
}
const names = new Map<string, Name>();
const cache = join(LAB_DIR, 'cache');
for (const file of readdirSync(cache).filter((name) => name.endsWith('.json'))) {
  const { path, contentType } = JSON.parse(readFileSync(join(cache, file), 'utf8')) as Record<string, string>;
  if (!contentType?.startsWith('text/css') || !path || path.includes('/static/') || path.includes('awesome')) continue;
  const css = readFileSync(join(cache, file.replace('.json', '.body')), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    (comment) => comment.replace(/[^\n]/g, ' '),
  );
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = rule[1] ?? '';
    const line = css.slice(0, rule.index + selector.search(/\S/)).split('\n').length;
    for (const [name] of selector.matchAll(/[.#][A-Za-z_][\w-]*/g))
      if (!names.has(name))
        names.set(name, {
          at: `${path.replace(/.*\/s\/\d+\//, '')}:${String(line)}`,
          rule: rule[0].replace(/\s+/g, ' ').trim().slice(0, 220),
        });
  }
}

const present = new Map<string, Set<string>>();
const visible = new Map<string, Set<string>>();
const hidden = new Map<string, { pages: Set<string>; html: string }>();
const add = (map: Map<string, Set<string>>, key: string, page: string): void => {
  const pages = map.get(key) ?? new Set<string>();
  map.set(key, pages.add(page));
};

const READ = `(() => {
  const present = new Set(), visible = new Set(), hidden = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (['SCRIPT', 'STYLE', 'LINK', 'BR', 'OPTION'].includes(el.tagName)) continue;
    const keys = [...el.classList].map((name) => '.' + name).concat(el.id ? ['#' + el.id] : []);
    const shown = el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    for (const key of keys) { present.add(key); if (shown) visible.add(key); }
    if (!shown && getComputedStyle(el).display === 'none' && el.parentElement.checkVisibility())
      hidden.push([el.tagName.toLowerCase() + keys.map((key) => key.replace(/\\d{3,}/g, 'N')).join(''), el.outerHTML.replace(/\\s+/g, ' ').slice(0, 700)]);
  }
  return { present: [...present], visible: [...visible], hidden };
})()`;

const lab = await launchLab({
  build,
  extension: false,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
});
try {
  const jobs = Object.entries(readFixtureIndex().pages);
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const [name, { path }] = job;
        const page = await lab.context.newPage();
        page.on('dialog', (dialog) => void dialog.dismiss());
        try {
          await page.goto(new URL(path, labOrigin()).href, { waitUntil: 'load', timeout: 40_000 });
          await page.waitForTimeout(700);
          const seen = await page.evaluate<{ present: string[]; visible: string[]; hidden: [string, string][] }>(READ);
          for (const key of seen.present) add(present, key, name);
          for (const key of seen.visible) add(visible, key, name);
          for (const [key, html] of seen.hidden) {
            const entry = hidden.get(key) ?? { pages: new Set<string>(), html };
            entry.pages.add(name);
            hidden.set(key, entry);
          }
        } catch (error) {
          console.error(name, String(error).slice(0, 150));
        }
        await page.close();
      }
    }),
  );
} finally {
  await lab.close();
}
const never = [...names].filter(([name]) => !present.has(name)).map(([name, where]) => ({ name, ...where }));
const only = [...names]
  .filter(([name]) => present.has(name) && !visible.has(name))
  .map(([name, where]) => ({ name, ...where, pages: [...(present.get(name) ?? [])].slice(0, 5) }));
const parts = [...hidden].map(([key, { pages, html }]) => ({ key, pages: [...pages], html }));
writeFileSync(out, JSON.stringify({ named: names.size, never, only, parts }, null, 1));
console.log(
  `${String(names.size)} names in the style sheets, ${String(never.length)} on no saved page, ${String(only.length)} only hidden, ${String(parts.length)} hidden parts`,
);
