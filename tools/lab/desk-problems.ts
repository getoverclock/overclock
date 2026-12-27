import type { Page } from 'playwright';

import { labOrigin } from './paths';

/** One sample as Codeforces prints it: the input and the output, lines split by `\n`. */
type Sample = readonly [input: string, output: string];

const lines = (count: number, line: (at: number) => string): string =>
  Array.from({ length: count }, (_, at) => line(at)).join('\n');

const FEW_LINES: Sample = ['4 2\n1 3 2 4\n2 4 6 8', 'YES\n3 1 2 4'];
const ONE_LINERS: readonly Sample[] = [
  ['47', 'YES'],
  ['16', 'YES'],
  ['78', 'NO'],
  ['1000', 'NO'],
  ['7 4 4', '12'],
  ['999999937', 'NO'],
];

/** Problems with the samples that decide how Desk shares its height. The page is 4/A with its own samples exchanged. */
export const DESK_PROBLEMS = {
  one: ONE_LINERS.slice(0, 1),
  three: ONE_LINERS.slice(0, 3),
  six: ONE_LINERS,
  threeOfFewLines: [FEW_LINES, FEW_LINES, FEW_LINES],
  sixOfFewLines: Array.from({ length: 6 }, () => FEW_LINES),
  manyTests: [[`5\n${lines(10, (at) => (at % 2 ? 'abaaba' : '6'))}`, lines(5, () => 'YES')]],
  longLines: [
    ['10 5\n1000000000 999999999 1000000000 999999999 1000000000 999999999', '1000000007 998244353 1000000007'],
    ['3', '1'],
  ],
  hugeFirst: [[`200\n${lines(200, (at) => String(at * 7919))}`, lines(200, () => 'NO')], ...ONE_LINERS.slice(0, 2)],
  none: [],
} as const satisfies Record<string, readonly Sample[]>;

export type DeskProblem = keyof typeof DESK_PROBLEMS;

export const DESK_PROBLEM_PATH = '/problemset/problem/4/A';

const block = ([input, output]: Sample): string =>
  `<div class="input"><div class="title">Input</div><pre>${input.replaceAll('\n', '<br />')}<br /></pre></div>` +
  `<div class="output"><div class="title">Output</div><pre>${output.replaceAll('\n', '<br />')}<br /></pre></div>`;

/** Answers the problem page with the samples of `problem`; with none, as Codeforces prints an interactive problem. */
export async function routeDeskProblem(page: Page, problem: DeskProblem, path = DESK_PROBLEM_PATH): Promise<void> {
  const samples: readonly Sample[] = DESK_PROBLEMS[problem];
  // The service worker of the site would answer before the route.
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.setBypassServiceWorker', { bypass: true });
  await page.route(
    (url) => url.origin === labOrigin() && url.pathname === path,
    async (route) => {
      const answer = await route.fetch();
      const html = await answer.text();
      const from = html.indexOf('<div class="sample-tests">');
      const to = html.indexOf('<div class="note">', from);
      if (from < 0 || to < 0) throw new Error(`no samples to exchange on ${path}`);
      const drawn = samples.length
        ? `<div class="sample-tests"><div class="section-title">Examples</div><div class="sample-test">${samples.map(block).join('')}</div></div>`
        : '<div><div class="section-title">Interaction</div><p>Print a question, then read the answer.</p></div>';
      await route.fulfill({ response: answer, body: html.slice(0, from) + drawn + html.slice(to) });
    },
  );
}
