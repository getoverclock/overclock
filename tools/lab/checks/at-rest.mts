/**
 * Leaves lab pages alone for 10 seconds and counts what they still do (tools/lab/at-rest.ts). A page must come to
 * rest: a listener that answers its own change drains the battery or hangs the page. The same page without Overclock is
 * the base, so only what Overclock adds counts. Prints the counts of every page and exits with an error when one is over
 * the limits or hangs.
 *
 * It only counts and measures no time, so several pages go at once.
 *
 * pnpm exec tsx tools/lab/checks/at-rest.mts <lab build> [ids of lab pages, every captured page when left out] [--at-once 4]
 */
import { parseArgs } from 'node:util';

import { countAtRest, type RestCounts, whatNeverRests } from '../at-rest';
import { ensureMirror, launchLab, openLabPage, openNativePage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'at-once': { type: 'string', default: '4' } },
});
const [build, ...ids] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

/** One browser for each count, so a page that hangs takes no other one along, and the base has no Overclock in it. */
async function countPage(path: string, extension: boolean): Promise<RestCounts> {
  const lab = await launchLab({
    build: build ?? '',
    extension,
    viewport: { width: 1440, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    return await countAtRest(
      extension
        ? (await openLabPage(lab.context, path, 'overclock-dark')).page
        : await openNativePage(lab.context, path),
    );
  } finally {
    await lab.close();
  }
}

await ensureMirror();
const { vars } = readFixtureIndex();
const restless: string[] = [];
const waiting = [...selectLabPages(ids.length ? ids : undefined)];
async function countWaitingPages(): Promise<void> {
  for (let labPage = waiting.shift(); labPage; labPage = waiting.shift()) {
    const path = resolvePagePath(labPage, vars);
    try {
      const native = await countPage(path, false);
      const counts = await countPage(path, true);
      const over = whatNeverRests(counts, native);
      if (over.length) restless.push(labPage.id);
      console.log(
        JSON.stringify({ page: labPage.id, ok: !over.length, ...counts, native, ...(over.length && { over }) }),
      );
    } catch (error) {
      restless.push(labPage.id);
      console.log(JSON.stringify({ page: labPage.id, ok: false, error: String(error).slice(0, 300) }));
    }
  }
}
await Promise.all(Array.from({ length: Number(values['at-once']) }, countWaitingPages));
console.log(JSON.stringify({ ok: !restless.length, build, restless }));
if (restless.length) process.exitCode = 1;
