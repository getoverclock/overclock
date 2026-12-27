import { describe, expect, it } from 'vitest';

import { withHacks, withoutOwnRow, withRoundRunning } from './derived-round';

describe('the pages of a running round', () => {
  it('have the state and the countdown of the round in the aside and over the standings', () => {
    const aside = withRoundRunning(
      '<span class="contest-state-phase">Finished</span></td><td><span class="contest-state-regular">Practice</span>',
      7,
    );
    expect(aside).toContain('Contest is running');
    expect(aside).toMatch(/class="contest-state-regular countdown before-contest-7-finish">[\d:]+</);
    expect(withRoundRunning('<span class="contest-status">\n Final standings </span>', 7)).toMatch(
      /Contest is running<\/span> <br\/><span class="countdown">/,
    );
    expect(() => withRoundRunning('<p>', 7)).toThrow('does not say');
  });

  it('leave out only the row of the signed-in person', () => {
    const row = (id: number, handle: string): string =>
      `<tr participantId="${String(id)}"><td><a href="/profile/${handle}">${handle}</a></td></tr>`;
    const head = '<div class="lang-chooser"><a href="/profile/me">me</a></div>';
    expect(withoutOwnRow(`${head}${row(1, 'pal')}${row(2, 'me')}`)).toBe(`${head}${row(1, 'pal')}`);
  });

  it('put hacks in the empty hack cell of a row', () => {
    const row = '<tr participantId="1"><td>1</td><td style="font-size: 9px;">&nbsp;</td><td problemId="2">3</td></tr>';
    const [first, second] = withHacks(`${row}|${row}`, { 2: [9, 2] }).split('|');
    expect(first).toBe(row);
    expect(second?.replace(/<[^>]+>|&nbsp;|\s/g, '')).toBe('1+9:-23');
    expect(() => withHacks(row, { 5: [1, 0] })).toThrow('miss a row');
  });
});
