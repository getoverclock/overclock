import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { askForFileSettings, describeSettingChanges } from './import-question';

const mine: Settings = { ...DEFAULT_SETTINGS, theme: 'tokyo-night', hideTags: true, ratingDisplay: 'hidden' };
const changes: Partial<Settings> = { hideTags: false, ratingDisplay: 'shown', maxRating: 2100, theme: 'classic' };

const button = (text: string): HTMLButtonElement | undefined =>
  [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find(({ textContent }) => textContent === text);

describe('the settings that an import would change, in words', () => {
  it('name the theme first, then the old and the new value of each', () => {
    expect(describeSettingChanges(mine, changes)).toEqual([
      'Theme: Tokyo Night becomes Classic.',
      'Hide problem tags: on becomes off.',
      'Problem ratings: hidden becomes shown.',
      'Highest rating in the charts: 3500 becomes 2100.',
    ]);
  });

  it('say only that a setting differs when its value has no short words, and put it last', () => {
    const topBar = { ...DEFAULT_SETTINGS.topBar, rating: false };
    expect(describeSettingChanges(mine, { topBar, problemPeekWidth: 500, usageCounts: 'off', notes: false })).toEqual([
      'Send anonymous usage counts: not answered becomes off.',
      'Private notes: on becomes off.',
      'Top bar: different in the file.',
      'Statement preview width: different in the file.',
    ]);
  });

  it('have a name for every setting', () => {
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      const [sentence] = describeSettingChanges(DEFAULT_SETTINGS, { [key]: DEFAULT_SETTINGS[key] });
      expect(sentence?.startsWith(`${key}:`), key).toBe(false);
    }
  });
});

describe('the question before an import replaces settings', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('names three changes and counts the rest, with the focus on "Keep mine"', () => {
    void askForFileSettings(mine, changes);
    const text = document.querySelector('dialog')?.textContent;
    expect(text).toContain('Theme: Tokyo Night becomes Classic.');
    expect(text).toContain('1 more setting changes.');
    expect(text).not.toContain('Highest rating');
    expect(document.activeElement).toBe(button('Keep mine'));
  });

  it.each([
    ['"Keep mine"', () => button('Keep mine')?.click()],
    ['Escape, which closes the dialog', () => document.querySelector('dialog')?.close()],
    ['a click beside it', () => document.querySelector('dialog')?.click()],
  ])('keeps the settings of the person after %s', async (_name, leave) => {
    const answer = askForFileSettings(mine, changes);
    leave();
    expect(await answer).toBe(false);
    expect(document.querySelector('dialog')).toBeNull();
  });

  it('takes those of the file only after a press of the person', async () => {
    const answer = askForFileSettings(mine, changes);
    clickFromPageScript(button("Use the file's") ?? null);
    expect(document.querySelector('dialog')).not.toBeNull();
    button("Use the file's")?.click();
    expect(await answer).toBe(true);
  });
});
