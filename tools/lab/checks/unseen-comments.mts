/**
 * Checks the states of comments, standings, questions, the submit page, verdicts, labels, talks and old statements that
 * no saved page shows (D258), made with the states of `tools/lab/unseen`. In every built-in theme, at 1440 and 390 px:
 * the form of a comment is whole (language over editor over buttons, the editor as wide as the form), a table written in
 * a comment keeps its rows, the marks of opened solutions and of a hidden question are there and differ, the words of
 * Codeforces about the source and the language are seen and touch nothing, and all of their text reaches 4.5:1.
 * The comment editor is off here, because it stands over that form; `comment-editor.mts` checks it.
 * Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/unseen-comments.mts <lab build> [--themes a,b]
 */
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { launchLab, openLabPage } from '../browser';
import { STATES } from '../unseen/states.mts';

const WIDTHS = [1440, 390] as const;
const TABS = 5;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { themes: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const themes = options.themes?.split(',') ?? PALETTE_THEMES.map((theme) => theme.id);

/** As text, because tsx adds a helper to a named function that the page does not have. */
const TOOLS = `
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const paint = (colors) => { for (const color of ['white', ...colors]) { pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); } return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const light = (rgb) => rgb.map((p) => p / 255).map((p) => (p <= 0.04045 ? p / 12.92 : ((p + 0.055) / 1.055) ** 2.4)).reduce((sum, p, i) => sum + p * [0.2126, 0.7152, 0.0722][i], 0);
  const groundOf = (el) => { const list = []; for (let part = el; part; part = part.parentElement) list.unshift(getComputedStyle(part).backgroundColor); return list; };
  const box = (el) => el.getBoundingClientRect();
  const one = (selector) => { const el = [...document.querySelectorAll(selector)].find((item) => item.checkVisibility()); if (!el) faults.push('nothing visible at ' + selector); return el; };
  const rule = (holds, words) => { judged += 1; if (!holds) faults.push(words); };
  const readable = (el, name) => {
    if (!el) return;
    const ground = groundOf(el), a = light(paint(ground)), b = light(paint([...ground, getComputedStyle(el).color]));
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    rule(ratio >= 4.5, name + ' has ' + ratio.toFixed(2) + ':1');
  };
  const apart = (a, b) => Math.hypot(...a.map((part, at) => part - b[at]));
`;

const COMMENT_FORM = `
  const form = one('.commentReplyForm'), field = one('.commentReplyForm textarea'), language = one('.commentReplyForm input[name=locale] + span'), post = one('.commentReplyForm input[type=submit]');
  if (form && field && language && post) {
    rule(box(field).width >= box(form).width * 0.85, 'the editor is ' + Math.round(box(field).width) + ' px wide in a form of ' + Math.round(box(form).width));
    rule(box(language).bottom <= box(field).top, 'the language is not over the editor');
    rule(box(post).top >= box(field).bottom, 'the buttons are not under the editor');
    rule(box(form).right <= innerWidth && box(field).right <= box(form).right + 1, 'the form leaves its place');
    for (const button of form.querySelectorAll('input[type=submit], input[type=button]')) readable(button, button.value);
    readable(language, 'the language');
    readable(field, 'the text of the editor');
    for (const menu of form.querySelectorAll('.markItUpDropMenu > ul')) {
      menu.style.display = 'block';
      for (const link of menu.querySelectorAll('a')) readable(link, 'the menu entry ' + link.textContent);
      menu.style.display = '';
    }
  }
  rule(document.documentElement.scrollWidth <= innerWidth, 'the page scrolls sideways');
`;

interface Case {
  readonly state: string;
  /** Runs before the rules, after the state. */
  readonly also?: string;
  readonly rules: string;
}
const CASES: readonly Case[] = [
  {
    state: 'comment-reply',
    rules: `${COMMENT_FORM}
      const error = one('.commentReplyForm .error__content .error');
      if (error && field) { readable(error, 'the error'); rule(box(error).top >= box(field).bottom, 'the error is not under the editor'); }`,
  },
  {
    state: 'comment-new',
    also: `$('.comment-content .ttypography:visible').first().append('<table id="written"><tbody><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></tbody></table>');`,
    rules: `${COMMENT_FORM}
      const [a, b, c] = [...document.querySelectorAll('#written td')].map(box);
      rule(a.top === b.top && c.top >= a.bottom && c.left === a.left, 'a table written in a comment loses its rows');`,
  },
  {
    state: 'standings-cells',
    rules: `
      const cells = [...document.querySelectorAll('.standings td[problemId]')].slice(7, 11);
      const grounds = cells.map((cell) => paint(groundOf(cell))), lines = cells.map((cell) => { const style = getComputedStyle(cell); return style.backgroundImage.slice(0, 6) + style.boxShadow.replace(/^.*?\\)/, ''); });
      for (let at = 1; at < 4; at += 1) rule(apart(grounds[0], grounds[at]) >= 10, 'marked cell ' + at + ' is ' + grounds[at] + ' beside a plain one of ' + grounds[0]);
      rule(new Set(lines).size === 4, 'two of the marks have one line: ' + lines.join(' / '));
      for (const cell of cells) for (const text of cell.querySelectorAll('span')) readable(text, 'a marked cell');`,
  },
  {
    state: 'verdicts',
    rules: `
      const failed = one('.status-verdict-cell > .verdict-failed');
      if (failed) { readable(failed, 'a failed judgement'); rule(getComputedStyle(failed, '::before').content === '""', 'a failed judgement has no dot'); }`,
  },
  {
    state: 'question-answers',
    rules: `
      const hidden = one('.problem-questions-table tr.highlighted-row > td:last-child'), plain = one('.problem-questions-table tr.problem-question:not(.highlighted-row) > td:last-child');
      if (hidden && plain) { rule(apart(paint(groundOf(hidden)), paint(groundOf(plain))) >= 6, 'a hidden question has no mark'); readable(hidden, 'a hidden question'); }`,
  },
  {
    state: 'submit-locked',
    rules: `
      const error = one('.error.for__submittedProblemIndex'), card = one('.oc-editor-card');
      if (error && card) { readable(error, 'the lock'); rule(box(card).top - box(error).bottom >= 8, 'the lock is ' + Math.round(box(card).top - box(error).bottom) + ' px over the card'); }`,
  },
  {
    state: 'submit-errors',
    rules: `
      const error = one('.oc-submit-error');
      if (error) { readable(error, 'the error of the source'); rule(error.textContent.includes('exactly the same code'), 'the card shows other words: ' + error.textContent); }`,
  },
  {
    state: 'pypy-notice',
    also: `$('.programTypeNotice').text(''); const list = document.querySelector('.oc-lang-select'); list.value = '31'; list.dispatchEvent(new Event('change', { bubbles: true }));`,
    rules: `
      const note = one('.programTypeNotice');
      if (note) { rule(note.textContent.includes('PyPy'), 'no note about PyPy after Python is picked in the card'); readable(note, 'the note about PyPy'); }`,
  },
  {
    state: 'text-labels',
    rules: `for (const label of document.querySelectorAll('.text-label')) if (label.checkVisibility()) readable(label, label.className);`,
  },
  {
    state: 'talks',
    rules: `const note = one('.user-talk-scam-caution'); readable(note, 'the warning'); if (note) rule(getComputedStyle(note).borderTopColor !== 'rgb(255, 0, 0)', 'the warning has the native red frame');`,
  },
  {
    state: 'polygon-tex',
    rules: `
      const cell = one('.tex-tabular td'), text = one('.epigraph-text'), line = one('.epigraph-source');
      if (cell) rule(parseFloat(getComputedStyle(cell).borderLeftWidth) >= 1, 'a cell of an old table has no line');
      if (text && line) { rule(box(line).width <= Math.max(box(text).width, box(line).width / 2) + 1, 'the line of the epigraph is wider than its words'); readable(text, 'the epigraph'); readable(line, 'its source'); }`,
  },
];

const faults: string[] = [];
let judged = 0;
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
const worker = lab.context.serviceWorkers()[0] ?? (await lab.context.waitForEvent('serviceworker'));
await worker.evaluate(
  `chrome.storage.sync.get('settings').then((stored) => chrome.storage.sync.set({ settings: { ...stored.settings, commentEditor: false } }))`,
);

async function openState(item: Case, theme: string): Promise<Page> {
  const state = STATES.find(({ id }) => id === item.state);
  if (!state) throw new Error(`No state ${item.state}`);
  const { page } = await openLabPage(lab.context, state.path, theme, async (tab) => {
    tab.on('dialog', (dialog) => void dialog.accept());
    const session = await lab.context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    if (state.served)
      await tab.route(
        (url) => url.pathname === state.path,
        async (route) => {
          const response = await route.fetch();
          let body = await response.text();
          for (const [from, to] of state.served ?? []) body = body.replace(from, to);
          return route.fulfill({ response, body });
        },
      );
    await tab.route(/\/data\//, (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(state.answers?.[new URL(route.request().url()).pathname] ?? {}),
      }),
    );
  });
  await page.evaluate(`(() => { ${state.run} })()`);
  await page.waitForTimeout(1600);
  if (item.also) await page.evaluate(`(() => { ${item.also} })()`);
  return page;
}

try {
  const jobs = themes.flatMap((theme) => CASES.map((item) => ({ theme, item })));
  await Promise.all(
    Array.from({ length: TABS }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const page = await openState(job.item, job.theme);
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForTimeout(400);
          const seen = await page.evaluate<{ faults: string[]; judged: number }>(
            `(() => { const faults = []; let judged = 0; ${TOOLS} ${job.item.rules} return { faults: [...new Set(faults)], judged }; })()`,
          );
          judged += seen.judged;
          for (const fault of seen.faults)
            faults.push(`${job.theme}, ${job.item.state}, ${String(width)} px: ${fault}`);
        }
        await page.close();
      }
    }),
  );
} finally {
  await lab.close();
}
console.log(`${String(themes.length)} themes, ${String(judged)} rules judged, ${String(faults.length)} faults`);
for (const fault of faults) console.log(`  ${fault}`);
if (faults.length) process.exitCode = 1;
