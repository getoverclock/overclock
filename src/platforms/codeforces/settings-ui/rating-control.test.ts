import { fakeBrowser } from 'wxt/testing/fake-browser';

import { DEFAULT_SETTINGS, getSettings, type RatingDisplay, saveSettings } from '@/settings/settings';

import { SettingsSections } from './settings-sections';

async function control(ratingDisplay: RatingDisplay): Promise<{
  readonly choose: (word: string) => void;
  readonly question: () => HTMLElement;
  readonly answer: (word: string) => void;
}> {
  await saveSettings({ ratingDisplay });
  const sections = new SettingsSections({ ...DEFAULT_SETTINGS, ratingDisplay }, { onSaved: () => undefined } as never);
  document.body.replaceChildren(...sections.practiceRows(true));
  const press = (word: string): void => {
    [...document.querySelectorAll('button')].find((button) => button.textContent === word)?.click();
  };
  const question = (): HTMLElement => document.querySelector<HTMLElement>('.oc-settings__question')!;
  return { choose: press, answer: press, question };
}
const saved = async (): Promise<RatingDisplay> => (await getSettings()).ratingDisplay;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('the problem rating control', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('hides at once', async () => {
    const { choose, question } = await control('shown');
    choose('Hidden');
    await vi.waitFor(async () => {
      expect(await saved()).toBe('hidden');
    });
    expect(question().hidden).toBe(true);
  });

  it.each([
    ['hidden', 'Shown', 'shown'],
    ['hidden', 'Colour', 'color'],
    ['color', 'Shown', 'shown'],
  ] as const)('asks before it goes from %s to %s, with the focus on keeping', async (from, word, to) => {
    const { choose, question, answer } = await control(from);
    choose(word);
    await settle();
    expect(question().hidden).toBe(false);
    expect(document.activeElement?.textContent).toBe('Keep as it is');
    expect(await saved()).toBe(from);
    answer('Keep as it is');
    await settle();
    expect(question().hidden).toBe(true);
    expect(await saved()).toBe(from);
    choose(word);
    await settle();
    answer('Show');
    await vi.waitFor(async () => {
      expect(await saved()).toBe(to);
    });
  });

  it('turns the solve chance switch off, with the reason, while numbers do not show', async () => {
    await control('color');
    const row = [...document.querySelectorAll<HTMLElement>('.oc-settings__row')].find((node) =>
      node.textContent.startsWith('My chance to solve'),
    );
    expect(row?.querySelector('input')?.disabled).toBe(true);
    expect(row?.textContent).toContain('the chance would give the number away');
  });
});
