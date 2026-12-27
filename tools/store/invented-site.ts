/**
 * What the store pictures show in place of the work of other people: our own statement and invented names of problems.
 * The text of a problem belongs to its author and is never republished.
 */

/** The lab page that shows our own problem. */
export const LAB_CONTEST = 2294;
export const PROBLEM_NAME = 'First Run';

/**
 * What a picture says in place of a text on the page. Codeforces has no contest with a number from 9000 to 9999, so no
 * id in a picture leads to the work of a real author.
 */
export const SHOWN_INSTEAD: readonly (readonly [real: string, shown: string])[] = [
  ['Codeforces Round', 'Practice Round'],
  [`${String(LAB_CONTEST)}A`, '9999A'],
  ['492B', '9992B'],
  ['1476F', '9976F'],
];

const STATEMENT = `<div><p>Vera reads a word $$$s$$$ of $$$n$$$ small letters, one letter after the other.</p>
<p>She counts how many times the first letter comes in a row at the start, and stops when:</p>
<ul><li>the next letter is a different one, or</li><li>the word is over.</li></ul>
<p>Print the number that she reaches.</p></div>
<div class="input-specification"><div class="section-title">Input</div><p>The first line has the number of words
$$$t$$$ ($$$1 \\le t \\le 500$$$). Each word follows on two lines: its length $$$n$$$ ($$$1 \\le n \\le 100$$$), then
the word $$$s$$$.</p></div>
<div class="output-specification"><div class="section-title">Output</div><p>For each word, print one number on its own
line.</p></div>`;

/** A solution of our own problem. */
export const CODE = `#include <bits/stdc++.h>
using namespace std;

int main() {
    int t, n;
    string s;
    for (cin >> t; t--;) {
        cin >> n >> s;
        int run = 1;
        while (run < n && s[run] == s[0]) run++;
        cout << run << '\\n';
    }
}`;

/** The page of the lab's problem with our statement in place of the author's. */
export function withOwnStatement(html: string): string {
  const page = html
    .replace(
      /(<div class="output-file[^"]*">[\s\S]*?<\/div>[^<]*<\/div>\s*<\/div>)[\s\S]*?(<div class="sample-tests">)/,
      (_, head: string, samples: string) => `${head}${STATEMENT}${samples}`,
    )
    .replace(/<div class="note">[\s\S]*?<\/div>[\s\S]*?<\/div>/, '')
    .replaceAll('Codeforces Round 1139 (Div. 2)', 'Practice Contest');
  if (!page.includes('Vera reads a word')) throw new Error('Our own statement did not go into the page');
  return page;
}

/** Invented names for the real problems that a picture can show. */
const NAMES: Readonly<Record<string, string>> = {
  'Domino String': PROBLEM_NAME,
  Lanterns: 'Paper Lanterns',
  'Vanya and Lanterns': 'Lanterns on the Pier',
};

export function withInventedNames(text: string): string {
  let out = text;
  for (const [real, own] of Object.entries(NAMES))
    for (const [before, after] of [
      ['>', '<'],
      ['"', '"'],
      ['. ', ''],
      [' - ', ''],
    ] as const)
      out = out.replaceAll(`${before}${real}${after}`, `${before}${own}${after}`);
  return out;
}

/** The real names that stand on a line of their own in the text of a finished page. */
export function realNamesIn(text: string): string[] {
  const lines = new Set(text.split('\n').map((line) => line.trim()));
  return Object.keys(NAMES).filter((name) => lines.has(name));
}

/**
 * Four weeks after the days in the saved page of contests. The weekday and the countdown stay true, and a picture that is
 * taken before the launch shows no contest of the past.
 */
const LATER_DAYS = 28;
const CONTEST_DAY = /\b([A-Z][a-z]{2})\/(\d\d)\/(\d{4})(?= \d\d:\d\d)/g;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function withLaterContests(html: string): string {
  return html.replace(CONTEST_DAY, (text, month: string, day: string, year: string) => {
    const at = new Date(Date.UTC(Number(year), MONTHS.indexOf(month), Number(day) + LATER_DAYS));
    if (Number.isNaN(at.getTime()) || !MONTHS.includes(month)) return text;
    return `${MONTHS[at.getUTCMonth()] ?? ''}/${String(at.getUTCDate()).padStart(2, '0')}/${String(at.getUTCFullYear())}`;
  });
}
