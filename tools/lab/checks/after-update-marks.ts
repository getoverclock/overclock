import type { Page } from 'playwright';

import { readFixtureIndex } from '../paths';
import { STATES } from '../unseen/states.mts';

/** A page in the state that shows controls marked `data-oc-works-alone`, for after-update.mts. */
export interface MarkCase {
  readonly name: string;
  readonly path: string;
  readonly width?: number;
  readonly height?: number;
  readonly settings?: Record<string, unknown>;
  /** Items of `chrome.storage.local`, set before the page opens. */
  readonly stored?: Record<string, unknown>;
  /** The page as the server sends it, with a change that no saved page has. */
  readonly served?: (html: string) => string;
  /** Answers for the site's requests, by the path. */
  readonly answers?: Readonly<Record<string, unknown>>;
  /** What the person did before the update. */
  readonly before?: (page: Page) => Promise<unknown>;
  /** What the person does after it, before the presses. */
  readonly after?: (page: Page) => Promise<unknown>;
  /** The marks to press after the update, in this order. */
  readonly marks: readonly string[];
}

const EASY = '/problemset/problem/4/A';
const UNSOLVED = '/problemset/problem/2296/J';
const IN_CONTEST = '/contest/2294/problem/A';
const GRID = { contestsLayout: 'grid' };
const HIDE_TAGS = { hideTags: true };
const FAILED = { id: 990000001, key: '2294A', cid: 2294, verdict: 'WRONG_ANSWER', passed: 1 };
const HANDLE = readFixtureIndex().vars.handle ?? '';
const WAITS = {
  live: { subs: { [FAILED.id]: { ...FAILED, verdict: 'TESTING', t: Date.now(), handle: HANDLE } }, owner: null },
};
const TEST = {
  testCount: '2',
  'verdict#2': 'WRONG_ANSWER',
  'input#2': '1\n2\nab\n',
  'answer#2': '2\n',
  'output#2': '1\n',
  'checkerStdoutAndStderr#2': 'wrong answer',
};

const click = (selector: string) => (page: Page) => page.locator(`${selector}:visible`).first().click();
const inZen = async (page: Page): Promise<void> => {
  await page.locator('html[data-oc-zen]').waitFor({ state: 'detached' });
  await page.keyboard.press('z');
  await page.locator('html[data-oc-zen]').waitFor({ state: 'attached' });
  await page.waitForTimeout(800);
};
const openMyMenu = click('[data-oc-works-alone="profile-more-menu"]');
/** The one sample of the page with 20 lines, and two times more as it was: more than the window shows. */
const withMoreSamples = (html: string): string =>
  html.replace(
    /(<div class="sample-test">)((?:[\s\S]*?<\/pre><\/div>){2})/,
    (_, start: string, sample: string) =>
      `${start}${sample.replace(/<pre[^>]*>[\s\S]*?<\/pre>/, `<pre>${Array.from({ length: 20 }, (__, at) => String(at + 1)).join('\n')}\n</pre>`)}${sample}${sample}`,
  );
/** Four more friends in the standings, as copies of one row. */
const withMoreFriends = (html: string): string =>
  html.replace(/<tr participantId="251905210">[\s\S]*?<\/tr>/, (row) =>
    [
      row,
      ...[1, 2, 3, 4].map((at) =>
        row.replaceAll('tfg', `tfg${String(at)}`).replace('251905210', `25190521${String(at)}`),
      ),
    ].join('\n'),
  );

export const MARK_CASES: readonly MarkCase[] = [
  { name: 'cards of contests', path: '/contests', marks: ['all-writers'] },
  { name: 'rating of a country', path: '/ratings/country/India', marks: ['city-of-place'] },
  { name: 'rating of friends', path: '/ratings/friends/true', marks: ['go-to-my-row'] },
  {
    name: 'rating of an organization',
    path: '/ratings/organization/711',
    marks: ['organization-group', 'organization-names'],
  },
  {
    name: 'standings of friends',
    path: '/contest/2294/standings/friends/true',
    served: withMoreFriends,
    marks: ['jump-to-my-row', 'more-friends'],
  },
  { name: 'post search', path: '/', marks: ['post-search'] },
  { name: 'status', path: '/contest/2294/status', marks: ['status-sort-order'] },
  {
    name: 'status without a table',
    path: '/contest/2294/status',
    served: (html) => html.replaceAll('datatable', 'no-table'),
    marks: ['go-to-status-filter'],
  },
  {
    name: 'submission',
    path: '/contest/2294/submission/401175924',
    answers: { '/data/submitSource': TEST },
    before: async (page) => {
      await page.getByRole('button', { name: 'Show tests' }).click();
      await page.locator('.oc-submission-test').first().waitFor();
    },
    marks: ['submission-tests', 'submission-compare'],
  },
  { name: 'problem box', path: UNSOLVED, marks: ['code-box', 'practice-timer', 'tags-of-problem'] },
  {
    name: 'problem with hidden tags',
    path: UNSOLVED,
    settings: HIDE_TAGS,
    marks: ['hidden-tags', 'reveal-tag', 'reveal-all-tags'],
  },
  { name: 'problems with hidden tags', path: '/problemset', settings: HIDE_TAGS, marks: ['tags-of-row'] },
  { name: 'peek', path: '/problemset', before: openPeek, marks: ['peek-tags', 'close-side-sheet'] },
  {
    name: 'peek with hidden tags',
    path: '/problemset',
    settings: HIDE_TAGS,
    before: openPeek,
    marks: ['peek-hidden-tags'],
  },
  {
    name: 'problem desk',
    path: IN_CONTEST,
    height: 760,
    settings: { problemLayout: 'desk' },
    served: withMoreSamples,
    marks: ['samples-below', 'sample-lines', 'copy-test', 'sidebar-sheet'],
  },
  {
    name: 'problem bench',
    path: IN_CONTEST,
    settings: { problemLayout: 'bench' },
    marks: ['test-tab', 'copy-test'],
  },
  {
    name: 'Zen, its bar',
    path: EASY,
    before: async (page) => {
      // The bar has its own button once the person knows the way out.
      await inZen(page);
      await page.keyboard.press('z');
      await inZen(page);
    },
    after: (page) => page.mouse.move(700, 4).then(() => page.waitForTimeout(600)),
    marks: ['zen-exit'],
  },
  { name: 'Zen, its corner button', path: EASY, before: inZen, marks: ['zen-leave'] },
  {
    name: 'grid of contests',
    path: '/contests',
    settings: GRID,
    marks: [
      'grid-close-key',
      'grid-key',
      'grid-kinds',
      'grid-kinds',
      'grid-row-filter',
      'grid-page-filters',
      'grid-upcoming',
      'grid-took-part',
    ],
  },
  { name: 'grid on a phone', path: '/contests', width: 390, settings: GRID, marks: ['grid-row-links'] },
  {
    name: 'groups of friends',
    path: '/friends?people=60',
    settings: { friendsGroup: 'rank' },
    marks: ['friends-group'],
  },
  {
    name: 'own profile',
    path: `/profile/${HANDLE}`,
    settings: { profileSections: { practice: true } },
    marks: ['more-of-panel', 'shuffle-practice'],
  },
  { name: 'email', path: `/profile/${HANDLE}`, before: openMyMenu, marks: ['copy-email'] },
  {
    name: 'photo',
    path: `/profile/${HANDLE}`,
    before: async (page) => {
      await openMyMenu(page);
      await page.getByRole('menuitem', { name: 'Remove photo' }).click();
    },
    marks: ['keep-photo'],
  },
  {
    name: 'note',
    path: EASY,
    before: async (page) => {
      await page.locator('.oc-problem-head__toolbar .oc-button', { hasText: 'Note' }).click();
      await page.locator('.oc-note .cm-content').waitFor();
    },
    marks: ['markdown-editor'],
  },
  {
    name: 'note before its editor loads',
    path: EASY,
    before: async (page) => {
      await page
        .context()
        .serviceWorkers()[0]
        ?.evaluate(() => {
          const { scripting } = (globalThis as unknown as { chrome: { scripting: { executeScript: unknown } } }).chrome;
          scripting.executeScript = () => new Promise(() => undefined);
        });
      await page.locator('.oc-problem-head__toolbar .oc-button', { hasText: 'Note' }).click();
      await page.locator('.oc-note__text').waitFor();
    },
    marks: ['note-text'],
  },
  {
    name: 'long note',
    path: EASY,
    stored: { 'note:4A': { text: Array.from({ length: 40 }, (_, at) => `Line ${String(at)}`).join('\n\n'), t: 1 } },
    marks: ['whole-note'],
  },
  { name: 'palette', path: '/', before: (page) => page.keyboard.press('Control+k'), marks: ['palette-shield'] },
  {
    name: 'test that failed',
    path: '/contest/2294/my',
    answers: { '/data/submitSource': TEST },
    before: async (page) => {
      await click('.oc-show-test')(page);
      await page.locator('dialog.oc-sheet .oc-test-code').first().waitFor();
    },
    marks: ['copy-failed-test', 'close-side-sheet'],
  },
  {
    name: 'solution',
    path: IN_CONTEST,
    answers: { '/data/submitSource': { source: 'int main() { return 0; }' } },
    before: async (page) => {
      await page.locator('.oc-solutions__row', { hasText: 'Mine' }).click();
      await page.locator('.oc-solutions__item').first().click();
      await page.locator('.oc-solview [data-oc-works-alone="copy-solution"]:enabled').waitFor();
    },
    marks: ['copy-solution', 'close-solution'],
  },
  {
    name: 'large picture',
    path: '/',
    before: async (page) => {
      await page.evaluate(STATES.find(({ id }) => id === 'image-popup')?.run ?? '');
      // What still fades in would count as a change of the page by itself.
      await page.waitForTimeout(1000);
    },
    marks: ['close-popup'],
  },
  {
    name: 'My practice',
    path: '/problemset',
    before: (page) =>
      page.evaluate(() => {
        location.hash = '#oc-practice';
      }),
    marks: ['close-practice'],
  },
  {
    name: 'verdict that waits',
    path: '/problemset',
    stored: WAITS,
    marks: ['verdict-reload'],
  },
  {
    name: 'verdict, dismissed',
    path: '/problemset',
    stored: WAITS,
    marks: ['verdict-dismiss'],
  },
  {
    name: 'code that the tab cannot keep',
    path: EASY,
    after: async (page) => {
      await page.locator('.oc-submit .oc-editor__text').first().fill('int main() { return 0; }');
      await page.evaluate(() => {
        let part = 'x'.repeat(1 << 20);
        while (part)
          try {
            sessionStorage.setItem(`full${String(sessionStorage.length)}`, part);
          } catch {
            part = part.slice(0, part.length >> 1);
          }
      });
      await page.locator('.oc-submit [data-oc-works-alone="submit-reload"]').first().click();
    },
    marks: ['submit-answer'],
  },
  {
    name: 'box without a place',
    path: `/submissions/${HANDLE}`,
    served: (html) =>
      html.replace(
        /<div id="sidebar"[^>]*>/,
        '$&<div class="roundbox sidebox"><div class="caption titled">→ A new box</div><p>Words of a new box</p></div>',
      ),
    marks: ['fold-of-aside'],
  },
];

async function openPeek(page: Page): Promise<void> {
  await page.keyboard.press('j');
  await page.keyboard.press('Space');
  await page.locator('.oc-peek-sheet').waitFor();
  await page.waitForTimeout(1000);
}
