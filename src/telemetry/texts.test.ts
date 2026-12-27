import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS } from '@/settings/settings';

import { COUNTERS } from './counters';
import { HANDLE_QUESTION_ON } from './handle-question';
import { agreed, NO_OVER_TIME } from './over-time';
import { buildPing } from './ping';
import { addCounts, readState } from './state';
import {
  ASK,
  COUNTS_ROW,
  DAILY_REPORT,
  DELETE_ROW,
  handleCard,
  handleRowHint,
  HIDDEN_NOTE,
  lastReportText,
  leavesText,
  NEXT_REPORT,
  NOTICE,
  POPUP_NOTE,
  POPUP_REPORT,
  PREVIEW_INTRO,
  PREVIEW_REPORT,
  SHARE_WITH_HANDLE,
  shortNamesText,
  VIEW_ROW,
  WELCOME,
} from './texts';

const read = (path: string): string => readFileSync(path, 'utf8');
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

const POLICY_HTML = read('docs/store/privacy-policy.html');
/** The text of a piece of the policy, one line per block. */
const plain = (html: string): string =>
  html
    .replace(/<style>.*?<\/style>|<!--.*?-->/gs, '')
    .split(/<\/?(?:p|li|h2|td|th|tr|div|ul|table)\b[^>]*>/)
    .map((block) => oneLine(block.replace(/<[^>]+>/g, '')))
    .filter(Boolean)
    .join('\n');
const POLICY = plain(POLICY_HTML);
const USAGE_SECTIONS = plain(
  /<h2>Anonymous usage counts<\/h2>(.*?)<h2>What Overclock never does/s.exec(POLICY_HTML)?.[1] ?? '',
);
const LISTING_FILE = read('docs/store/listing.md');
const LISTING = /^> (Privacy: .*)$/m.exec(LISTING_FILE)?.[1] ?? '';

const sentences = (text: string): string[] =>
  text.split('\n').flatMap((line) => line.split(/(?<=[.?:]”?"?)\s+(?=[A-Z“"])/).map((part) => part.trim()));

/** The rows of the table under the heading `title` of `docs/privacy.md`, without its head. */
function table(title: string): string[][] {
  const section = read('docs/privacy.md').split(`\n## ${title}\n`)[1]?.split('\n## ')[0] ?? '';
  return section
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .slice(2)
    .map((line) =>
      line
        .slice(1, -1)
        .split(' | ')
        .map((cell) => cell.trim()),
    );
}

const noTime = new Date(2027, 1, 3, 12).getTime();
const DAY_MS = 86_400_000;
const card = handleCard('tourist');
/** Only on screen while the question about the handle is on. The docs hold these words exactly then. */
const HANDLE_TEXTS = [
  ...[card.title, card.link, ...card.text, ...PREVIEW_INTRO, PREVIEW_REPORT, POPUP_NOTE, SHARE_WITH_HANDLE],
  ...[
    { handle: 'tourist', sharing: ['tourist', 'jiangly'], countsOn: true },
    { handle: 'tourist', sharing: [], countsOn: true },
    { handle: '', sharing: ['tourist'], countsOn: true },
    { handle: '', sharing: [], countsOn: true },
    { handle: '', sharing: [], countsOn: false },
  ].map(handleRowHint),
];
const SHOWN = [
  ...[NOTICE, ASK].flatMap(({ title, text, link }) => [title, ...text, link]),
  ...(HANDLE_QUESTION_ON ? HANDLE_TEXTS : []),
  ...[HIDDEN_NOTE, POPUP_REPORT],
  ...[COUNTS_ROW, VIEW_ROW].flatMap(({ label, hint }) => [label, hint]),
  ...[DELETE_ROW.label, DELETE_ROW.hint, DELETE_ROW.deleted, DELETE_ROW.waiting],
  ...Object.values(NEXT_REPORT),
  ...[...WELCOME.headings, WELCOME.goOn, WELCOME.reportTitle, WELCOME.example],
  ...Object.values(WELCOME.states).flatMap(({ title, text }) => [title, text]),
  leavesText(noTime, noTime),
  leavesText(noTime + DAY_MS, noTime),
  lastReportText(noTime, true, noTime),
  lastReportText(noTime, false, noTime),
];
const ABOUT_USAGE = /usage counts|share usage|sharing usage|shared usage|Overclock's (own )?server|See what Overclock/i;

const claimed = table('Sentences about usage data').map(([sentence = '', code = '', proof = '']) => ({
  sentence,
  code,
  proof,
}));

describe('the texts about usage data', () => {
  it('name the same things in the notice, the switch, the store listing and the policy', () => {
    expect(NOTICE.text[0]).toContain(DAILY_REPORT);
    expect(COUNTS_ROW.hint).toContain(DAILY_REPORT);
    expect(LISTING).toContain(DAILY_REPORT);
    expect(oneLine(POLICY)).toContain(DAILY_REPORT);
  });

  it('use no word of the code', () => {
    for (const text of [...SHOWN, POLICY, LISTING]) {
      expect(text).not.toMatch(/\bpings?\b|telemetry|\btier\b|nothing that identifies|never describes one/i);
    }
  });

  it('say with "nothing before you agree" that a yes also arrives by Chrome sync', () => {
    const claim = 'It counts nothing before you agree, and nothing is sent in the 24 hours after.';
    const sync =
      ' Your answer is one of the settings that Chrome sync copies to your other browsers. A browser that gets your yes this way does not ask again and sends nothing in its first 24 hours. A no reaches every browser too.';
    expect(oneLine(POLICY)).toContain(claim + sync);
    // Any other sentence with this claim must name the other browser itself.
    const alone = [...SHOWN, LISTING, USAGE_SECTIONS]
      .flatMap((text) => text.split('\n'))
      .filter((text) => /before[^.]*\bnotice\b|when[^.]*shown you its notice/.test(text))
      .filter((text) => !text.includes('Chrome sync'));
    expect(alone).toEqual([]);
  });

  it('promise no single sending of the handle, and call the number the same everywhere', () => {
    for (const text of [...SHOWN, ...HANDLE_TEXTS, POLICY, LISTING_FILE]) {
      expect(text).not.toMatch(/handle is sent once|sends [^.]*handle once|Sent once|random number for this browser/);
    }
    for (const text of [card.text[0], ...(HANDLE_QUESTION_ON ? [POLICY, LISTING, LISTING_FILE] : [])]) {
      expect(oneLine(text)).toMatch(/a random number made for you in this browser/);
      expect(oneLine(text)).toMatch(/handle[^.]* until the server has it once/);
    }
  });

  it.skipIf(HANDLE_QUESTION_ON)('offer no sharing with a handle while that question is off', () => {
    const offer = /usage with (your|my|a) handle|random number|Delete my data|agree[^.]*your handle/i;
    for (const text of [ASK, NOTICE, COUNTS_ROW, WELCOME, NEXT_REPORT].map((texts) => JSON.stringify(texts))) {
      expect(text).not.toMatch(offer);
    }
    for (const text of [POLICY, LISTING_FILE]) expect(oneLine(text)).not.toMatch(offer);
  });

  it('ask about the handle in three short paragraphs', () => {
    expect(card.text).toHaveLength(3);
    expect(card.text.join(' ').split(/\s+/).length).toBeLessThan(125);
  });

  it('stand in the table of docs/privacy.md, sentence by sentence, and the table holds no other', () => {
    const elsewhere = sentences(POLICY).filter((sentence) => ABOUT_USAGE.test(sentence));
    const all = new Set([...SHOWN, USAGE_SECTIONS, LISTING].flatMap(sentences).concat(elsewhere));
    const inTable = new Set(claimed.map(({ sentence }) => sentence));
    expect([...all].filter((sentence) => !inTable.has(sentence))).toEqual([]);
    expect([...inTable].filter((sentence) => !all.has(sentence))).toEqual([]);
  });

  it('each name code and a test that exist, or the server', () => {
    const wrong = claimed.flatMap(({ sentence, code, proof }) =>
      [...code.split('; '), ...proof.split('; ')]
        .filter((entry) => {
          const [, path = '', words = ''] = /^`([^`]+)` (.+)$/.exec(entry) ?? [];
          if (path === 'overclock-telemetry' || entry === 'Offer or name, no claim') return false;
          return !existsSync(path) || !read(path).includes(words.replace(/^`|`$/g, ''));
        })
        .map((entry) => `${sentence.slice(0, 40)}: ${entry}`),
    );
    expect(claimed.length).toBeGreaterThan(50);
    expect(wrong).toEqual([]);
  });
});

describe('what a daily report holds', () => {
  it('has words in the policy for every field, and the table holds no other field', () => {
    const errors = [{ f: 'zen-mode', n: 'TypeError', m: 'no node', at: ['a.js:1:2'], k: 1 }];
    const state = readState({ errors, overTime: agreed(NO_OVER_TIME, 'tourist') }, '2027-02-01');
    const report = buildPing(addCounts(state, '2027-02-02', { 'peek.open': 1 }, { handle: 'tourist' }), '2027-02-03', {
      settings: DEFAULT_SETTINGS,
      extensionVersion: '0.1.0',
      userAgent: 'Chrome/144.0.0.0',
      notificationsAllowed: true,
    });
    const fields = [...Object.keys(report), ...Object.keys(report.e[0] ?? {}).map((field) => `e.${field}`)];
    const rows = table('Fields of a daily report');
    expect(rows.map(([field]) => field?.replaceAll('`', '')).sort()).toEqual(fields.sort());
    const missing = rows.filter(([, words = '-']) => !oneLine(POLICY).includes(words)).map(([field]) => field);
    expect(missing).toEqual([]);
    expect(shortNamesText({ ...report })).not.toContain('unknown');
  });

  it('has a row for every kind of counter', () => {
    const areas = new Set(COUNTERS.map((name) => name.split('.')[0]));
    const rows = table('Kinds of counters').map(([area]) => area?.replaceAll('`', ''));
    expect(rows.sort()).toEqual([...areas].sort());
  });
});
