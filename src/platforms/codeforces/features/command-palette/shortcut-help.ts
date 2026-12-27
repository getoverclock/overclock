import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { shortcutKeys } from '@/core/dom/keyboard';
import { PROBLEM_LAYOUT_KEY } from '@/platforms/codeforces/problem-layout';
import { READING_WIDTH_KEY } from '@/platforms/codeforces/reading-width';
import { areSingleKeysOn, hintedKeys } from '@/platforms/codeforces/shortcut-keys';

import type { PaletteItem } from './palette-list';

/** `feature` names the feature that answers the keys. */
type HelpRow = readonly [keys: readonly string[], what: string, feature?: string];

/** The keyboard shortcut list shown for "?", grouped by the page each key works on, without keys that do nothing now. */
export function shortcutHelp(): PaletteItem[] {
  const flags = flagsOnPage();
  const group = (kind: string, rows: readonly HelpRow[]): PaletteItem[] =>
    rows
      .filter(([, , feature]) => feature === undefined || !flags.has(featureFlag(feature)))
      .map(([keys, what]) => ({ info: true, kind, title: what, keys }));
  const pageKeys = (kind: string, rows: readonly HelpRow[]): PaletteItem[] =>
    group(
      kind,
      rows.filter(([keys]) => hintedKeys(keys)),
    );
  const example = (title: string, text: string): PaletteItem => ({
    info: true,
    kind: 'In this palette',
    title,
    example: text,
  });
  return [
    ...group('In this palette', [
      [['>'], 'Commands and every Overclock setting'],
      [['?'], 'These shortcuts'],
      [['t'], "Today's plan: about 90 minutes of practice"],
      [['u'], 'Problems to upsolve: tried, not accepted yet'],
      [['v'], 'Virtual contests: rounds you never opened'],
      [['b'], 'Div. 2 B problems from rounds you never opened'],
    ]),
    example('The same for another letter, A to F', 'slot c'),
    example('Themes, shown on the page as you move', 'theme tokyo'),
    example('Problems by topic, rating and status', 'dp 1600 unsolved'),
    ...pageKeys('Every page', [
      [[...shortcutKeys('Mod-k'), ...(areSingleKeysOn() ? ['or', '/'] : [])], 'Open this palette'],
      [['g', 'r'], 'My practice: recent contests and problems', 'practice-view'],
      [['g', 'p'], 'Problemset'],
      [['g', 'o'], 'Contests'],
      [['g', 'u'], 'My profile'],
      [['g', 'n'], 'Register for the next contest'],
      [['f'], 'Full screen on and off', 'full-screen'],
    ]),
    ...pageKeys('Lists of problems', [
      [['j', 'and', 'k'], 'Next and previous row', 'problem-peek'],
      [['Space'], 'Read the statement of the selected row', 'problem-peek'],
    ]),
    ...pageKeys('Contest and problem pages', [
      [['g', 'c'], 'The contest'],
      [['g', 's'], 'Standings'],
      [['g', 'f'], 'Friends standings'],
      [['g', 'm'], 'My submissions in the contest'],
    ]),
    ...pageKeys('Problem page', [
      [[']', 'and', '['], 'Next and previous problem'],
      [['s'], 'Write and submit', 'problem-page'],
      [['z'], 'Zen mode: only the statement', 'zen-mode'],
      [[PROBLEM_LAYOUT_KEY], 'Layout: Column, or the split used last', 'problem-desk'],
      [['g', 'e'], 'Editorial'],
      [['g', 'a'], 'All solutions of this problem'],
    ]),
    ...group('Code editor', [
      [shortcutKeys("Mod-'"), 'Run samples', 'problem-page'],
      [shortcutKeys('Mod-Enter'), 'Submit', 'problem-page'],
    ]),
    ...pageKeys('Statements and posts in Overclock themes', [
      [[READING_WIDTH_KEY.toUpperCase()], 'Reading width: comfortable or narrow'],
    ]),
    ...group('Solution viewer', [[['←', 'and', '→'], 'Previous and next solution']]),
  ];
}
