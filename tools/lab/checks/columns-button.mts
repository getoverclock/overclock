/**
 * Checks the Columns button of tables (D234) on every kind of table that remembers its columns: the button is there and
 * moves nothing, its list names every column, a column goes and comes back by the list, a column hidden with
 * Codeforces' own shortcut comes back by the list, the order changes by the keyboard and by a drag in the list, the
 * choice is there after a reload from the first frame with the table in it, and Reset gives the start back pixel for
 * pixel. Exits with an error when any of it fails.
 *
 * pnpm exec tsx tools/lab/checks/columns-button.mts <lab build> [--pages problemset,contest] [--out <dir>]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';
import { PNG } from 'pngjs';

import { ensureMirror, launchLab } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';
import { openSavedLook, saveLook } from './saved-look.mjs';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    pages: {
      type: 'string',
      default:
        'problemset,problemset-tag,favourites,contest,gym-contest,contest-status,submissions,contest-my,contest-standings,ratings,contests,gyms,user-contests',
    },
    out: { type: 'string' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (options.out) mkdirSync(options.out, { recursive: true });

const WIDTHS = [1440, 360];
const BUTTON = '.oc-columns-button';
const PANEL = '.oc-columns:popover-open';
/** Clocks count down between two pictures, and Codeforces shows a tip about its columns once the pointer meets a head. */
const WITHOUT_CLOCKS =
  '.jGrowl, #jGrowl, .button-up, .countdown, [data-until], [data-oc-contest-opens], [data-oc-contest-note] { visibility: hidden !important; }';
/** A channel of a pixel may differ this much: the raster of a page that scrolled is not exact. */
const NOISE = 48;

const faults: string[] = [];
let steps = 0;

interface Shape {
  readonly roles: readonly string[];
  readonly shown: readonly string[];
  readonly top: number;
  readonly edges: boolean;
}

const mark = (page: Page): Promise<void> =>
  page.evaluate((selector) => {
    const near = document.querySelector(selector);
    const frame =
      near?.closest('.datatable') ?? near?.closest('[data-oc-filter-bar]')?.parentElement?.querySelector('.datatable');
    frame?.querySelector('table')?.setAttribute('data-check-table', '');
  }, BUTTON);

const shapeOf = (page: Page): Promise<Shape> =>
  page.evaluate(() => {
    const table = document.querySelector<HTMLTableElement>('table[data-check-table]');
    const heads = [...(table?.rows[0]?.children ?? [])] as HTMLElement[];
    const body = [...(table?.rows ?? [])].slice(1, 12).filter((row) => row.children.length === heads.length);
    return {
      roles: heads.map((head) => head.dataset.ocCol ?? ''),
      shown: heads.filter((head) => head.style.display !== 'none').map((head) => head.dataset.ocCol ?? ''),
      top: (table?.getBoundingClientRect().top ?? 0) + scrollY,
      edges: body.every((row) =>
        [...row.children].every((cell, index) => {
          const head = heads[index]?.getBoundingClientRect();
          const box = cell.getBoundingClientRect();
          return (
            !head ||
            !box.width ||
            !head.width ||
            Math.abs(head.left - box.left) < 1 ||
            Math.abs(head.right - box.right) < 1
          );
        }),
      ),
    };
  });

async function pictureOnce(page: Page): Promise<PNG> {
  return PNG.sync.read(
    await page.locator('table[data-check-table]').screenshot({ animations: 'disabled', style: WITHOUT_CLOCKS }),
  );
}

/** The table at rest. The rows of a contest list are drawn when they come near the window. */
async function pictureOf(page: Page): Promise<PNG> {
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    const start = scrollY;
    for (let top = 0; top < document.documentElement.scrollHeight; top += 600) {
      scrollTo({ top, behavior: 'instant' });
      await new Promise((done) => setTimeout(done, 40));
    }
    scrollTo({ top: start, behavior: 'instant' });
    const table = document.querySelector('table[data-check-table]');
    for (let box = table?.parentElement; box; box = box.parentElement) box.scrollLeft = 0;
  });
  let picture = await pictureOnce(page);
  for (let turn = 0; turn < 4; turn++) {
    const next = await pictureOnce(page);
    if (differs(picture, next) === 0) return next;
    picture = next;
  }
  return picture;
}

function differs(a: PNG, b: PNG): number {
  if (a.width !== b.width || a.height !== b.height) return Infinity;
  let count = 0;
  for (let at = 0; at < a.data.length; at += 4)
    if ([0, 1, 2].some((channel) => Math.abs((a.data[at + channel] ?? 0) - (b.data[at + channel] ?? 0)) > NOISE))
      count++;
  return count;
}

/** Writes down the columns that each table with a row under its heads shows in every frame from the first on. */
function watchColumns(): void {
  const seen = new Map<Element, Set<string>>();
  Object.assign(globalThis, { columnsSeen: seen });
  const look = (): void => {
    for (const table of document.querySelectorAll<HTMLTableElement>('.datatable table')) {
      if (table.rows.length < 2 || !table.getClientRects().length) continue;
      const heads = [...(table.rows[0]?.children ?? [])] as HTMLElement[];
      const shown = heads.filter((head) => head.style.display !== 'none').map((head) => head.dataset.ocCol ?? '');
      seen.set(table, (seen.get(table) ?? new Set()).add(shown.join(' ')));
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

const settled = async (page: Page): Promise<void> => {
  await page.waitForTimeout(350);
};

async function openPanel(page: Page): Promise<void> {
  if (await page.locator(PANEL).count()) return;
  await page.locator(BUTTON).first().click();
  await page.locator(PANEL).waitFor();
  await settled(page);
}

async function judge(context: BrowserContext, id: string, path: string, width: number): Promise<void> {
  const name = `${id} ${String(width)}`;
  const expect = (what: string, isRight: boolean, seen?: unknown): void => {
    steps++;
    if (!isRight) faults.push(`${name}: ${what}${seen === undefined ? '' : `, ${JSON.stringify(seen)}`}`);
  };
  const page = await openSavedLook(context, path);
  if (!(await page.locator(BUTTON).count())) {
    expect('there is no Columns button', false);
    await page.close();
    return;
  }
  // A fresh profile reads the friend list in the background, and then a star comes after the name of each friend.
  const hasFriends = await page
    .waitForFunction(
      () => Number((JSON.parse(localStorage.getItem('oc-friend-list') ?? '{}') as { readAt?: number }).readAt) > 0,
      undefined,
      { timeout: 60_000 },
    )
    .then(() => true)
    .catch(() => false);
  expect('the friend list is read', hasFriends);
  // Such a late star is small and takes no room (D309); from the next page on it has its own room, as after every reload.
  await page.reload();
  await page.locator(BUTTON).first().waitFor();
  await page.waitForTimeout(1500);
  await mark(page);
  await page.evaluate(() => {
    scrollTo(0, 0);
  });
  await page.locator(BUTTON).first().scrollIntoViewIfNeeded();
  const start = await shapeOf(page);
  const picture = await pictureOf(page);
  const hit = await page.locator(BUTTON).first().boundingBox();
  expect(
    'the button is in the window and at least 24 px',
    !!hit && hit.height >= 24 && hit.width >= 24 && hit.x >= 0 && hit.x + hit.width <= width,
    hit,
  );

  await openPanel(page);
  const panel = await page.locator(PANEL).boundingBox();
  expect('the list is in the window', !!panel && panel.x >= 0 && panel.x + panel.width <= width, panel);
  if (options.out) await page.screenshot({ path: join(options.out, `${id}-${String(width)}-list.png`) });
  const listed = await page.locator(`${PANEL} li`).evaluateAll((rows) =>
    rows.map((row) => ({
      role: (row as HTMLElement).dataset.column ?? '',
      name: row.textContent.trim(),
      isFixed: row.querySelector('input')?.disabled ?? false,
      isOn: row.querySelector('input')?.checked ?? false,
    })),
  );
  expect(
    'every column of the list has a name of its own',
    new Set(listed.map((row) => row.name)).size === listed.length,
    listed,
  );
  expect(
    'no name is two words written together',
    listed.every((row) => !/[a-z][A-Z]/.test(row.name)),
    listed,
  );
  expect('one column cannot be hidden', listed.filter((row) => row.isFixed).length === 1, listed);
  expect(
    'all are ticked',
    listed.every((row) => row.isOn),
    listed,
  );
  expect('Reset has nothing to do', await page.locator(`${PANEL} .oc-columns__foot button`).isDisabled());

  const [, second] = listed.filter((row) => !row.isFixed);
  if (!second) {
    await page.close();
    return;
  }
  const row = page.locator(`${PANEL} li[data-column="${second.role}"]`);
  await row.locator('label').click();
  await settled(page);
  const without = await shapeOf(page);
  expect(
    'a click in the list hides a column',
    without.shown.length === start.shown.length - 1 && without.edges,
    without,
  );
  expect('the table stays where it is', Math.abs(without.top - start.top) < 1, [start.top, without.top]);
  expect(
    'the button counts it',
    (await page.locator(BUTTON).first().getAttribute('aria-label')) === 'Columns, 1 hidden',
  );
  expect('the hidden column is in the list', (await row.count()) === 1 && !(await row.locator('input').isChecked()));
  if (options.out) await page.screenshot({ path: join(options.out, `${id}-${String(width)}-hidden.png`) });

  await row.locator('.oc-columns__grip').focus();
  await page.keyboard.press('ArrowUp');
  await settled(page);
  const moved = await shapeOf(page);
  expect('the up key moves a column', moved.roles.join() !== start.roles.join() && moved.edges, moved);
  expect(
    'the grip keeps the focus',
    (await page.evaluate(() => document.activeElement?.closest('li')?.getAttribute('data-column'))) === second.role,
  );

  await page.reload();
  await page.locator(BUTTON).first().waitFor();
  await page.waitForTimeout(1500);
  await mark(page);
  const again = await shapeOf(page);
  expect(
    'the choice is there after a reload',
    again.shown.filter((role) => moved.roles.includes(role)).join() === moved.shown.join() && again.edges,
    again,
  );

  const framesSeen = await page.evaluate(() => {
    const { columnsSeen } = globalThis as unknown as { columnsSeen: Map<Element, Set<string>> };
    const table = document.querySelector('table[data-check-table]');
    return [...((table && columnsSeen.get(table)) ?? [])];
  });
  const ofChoice = framesSeen.map((roles) =>
    roles
      .split(' ')
      .filter((role) => moved.roles.includes(role))
      .join(' '),
  );
  const wanted = moved.shown.join(' ');
  // Our own columns come a frame later, so an early frame can lack one, but none shows another order or a hidden column.
  const isInOrder = (roles: string): boolean =>
    roles === moved.shown.filter((role) => roles.split(' ').includes(role)).join(' ');
  expect('no frame shows the columns in another way', ofChoice.length > 0 && ofChoice.every(isInOrder), [
    wanted,
    ...ofChoice,
  ]);

  await openPanel(page);
  await row.locator('label').click();
  await settled(page);
  expect('a click in the list brings it back', (await shapeOf(page)).shown.includes(second.role));
  await page.keyboard.press('Escape');
  await page
    .locator(PANEL)
    .waitFor({ state: 'detached', timeout: 2000 })
    .catch(() => undefined);
  expect('Escape closes the list', (await page.locator(PANEL).count()) === 0);

  const canClick = await page.evaluate((role) => {
    const head = document.querySelector<HTMLElement>(`table[data-check-table] th[data-oc-col="${role}"]`);
    // On a table that sorts by its heads, the sorting script takes the click before Codeforces' own.
    if (!head || head.matches('.header')) return false;
    head.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true, altKey: true }));
    return true;
  }, second.role);
  if (canClick) {
    await settled(page);
    expect(
      'the shortcut of Codeforces counts too',
      (await page.locator(BUTTON).first().getAttribute('aria-label')) === 'Columns, 1 hidden',
    );
    await openPanel(page);
    await row.locator('label').click();
    await settled(page);
    expect('the list brings that column back', (await shapeOf(page)).shown.includes(second.role));
  }

  await openPanel(page);
  const first = await page.locator(`${PANEL} li .oc-columns__grip`).first().boundingBox();
  const last = await page.locator(`${PANEL} li`).last().boundingBox();
  const before = await shapeOf(page);
  if (first && last) {
    await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(first.x + 12, last.y + last.height, { steps: 8 });
    await page.mouse.up();
    await settled(page);
    const dragged = await shapeOf(page);
    expect('a drag in the list moves a column', dragged.roles.join() !== before.roles.join() && dragged.edges, dragged);
  }
  await page.locator(`${PANEL} .oc-columns__foot button`).click();
  await settled(page);
  await page.locator(BUTTON).first().click();
  await settled(page);
  expect('a second click closes the list', (await page.locator(PANEL).count()) === 0);
  await page.locator(BUTTON).first().scrollIntoViewIfNeeded();
  const { roles } = await shapeOf(page);
  const known = roles.filter((role) => start.roles.includes(role));
  expect('Reset gives the order back', known.join() === start.roles.join(), roles);
  // The debrief adds a column on the second visit of a contest.
  if (roles.length === start.roles.length) {
    const last = await pictureOf(page);
    const difference = differs(picture, last);
    // The edge of a contest icon can be drawn one shade apart in a few pixels; one changed letter is far more.
    expect('Reset gives the picture back', difference <= 4, difference);
    if (options.out && difference) {
      writeFileSync(join(options.out, `${id}-${String(width)}-start.png`), PNG.sync.write(picture));
      writeFileSync(join(options.out, `${id}-${String(width)}-end.png`), PNG.sync.write(last));
    }
  }
  await page.close();
}

await ensureMirror();
const { vars } = readFixtureIndex();
const queue = selectLabPages(options.pages.split(',')).flatMap((page) => WIDTHS.map((width) => ({ page, width })));
const total = queue.length;
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { page, width } = next;
      const lab = await launchLab({
        build,
        viewport: { width, height: 900 },
        scale: 1,
        keepProfile: false,
        userSettings: false,
      });
      try {
        await lab.context.addInitScript('globalThis.__name = (f) => f');
        await lab.context.addInitScript(watchColumns);
        await saveLook(lab.context, { theme: 'overclock-dark' });
        await judge(lab.context, page.id, resolvePagePath(page, vars), width);
      } catch (error) {
        faults.push(`${page.id} ${String(width)}: ${String(error).split('\n')[0] ?? ''}`);
      } finally {
        await lab.close();
      }
    }
  }),
);
console.log(`${String(total)} pages, ${String(steps)} steps, ${String(faults.length)} faults`);
for (const fault of faults) console.log(`  ${fault}`);
if (steps < total * 5) throw new Error('hardly anything was judged');
process.exit(faults.length ? 1 : 0);
