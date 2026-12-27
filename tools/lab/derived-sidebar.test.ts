import { describe, expect, it } from 'vitest';

import { withFindUser, withoutPayAttention } from './derived-sidebar';

const box = (title: string): string =>
  `<div class="roundbox sidebox borderTopRound " style=""><div class="caption titled">&rarr; ${title}\n</div></div>`;
const page = (...titles: string[]): string =>
  `<div id="sidebar">${titles.map(box).join('')}</div><div id="pageContent">${box('Not in the aside')}</div>`;
const titlesOf = (html: string): string[] =>
  [...html.slice(0, html.indexOf('<div id="pageContent"')).matchAll(/&rarr; ([^\n]*)/g)].map(([, title]) => title!);

describe('the derived asides', () => {
  it('put Find user before the recent actions, or first in an aside without them', () => {
    expect(titlesOf(withFindUser(page('Pay attention', 'Recent actions')))).toEqual([
      'Pay attention',
      'Find user',
      'Recent actions',
    ]);
    expect(titlesOf(withFindUser(page('Settings', 'Last unsolved')))).toEqual([
      'Find user',
      'Settings',
      'Last unsolved',
    ]);
    expect(titlesOf(withFindUser(page()))).toEqual(['Find user']);
  });

  it('take Pay attention out and leave every other box', () => {
    expect(titlesOf(withoutPayAttention(page('Pay attention', 'Recent actions')))).toEqual(['Recent actions']);
    expect(withoutPayAttention(page('Settings'))).toBe(page('Settings'));
  });
});
