import { fakeBrowser } from 'wxt/testing/fake-browser';

import { PAUSE_KEY, pauseAt, pauseEndTime, pauseFrom, type PauseLength } from '@/core/availability/pause';

import { drawPause } from './pause-row';

describe('the pause of the popup', () => {
  const paused = document.createElement('section');
  const offer = document.createElement('section');
  const asked: unknown[] = [];
  const buttons = (): HTMLButtonElement[] => [...document.body.querySelectorAll<HTMLButtonElement>('button')];
  const opener = (): HTMLButtonElement | undefined => buttons().find((button) => button.hasAttribute('aria-expanded'));
  const choice = (label: string): HTMLButtonElement | undefined =>
    buttons().find((button) => button.textContent === label);
  const drawOn = async (tab: { id: number } | null): Promise<void> => {
    fakeBrowser.reset();
    asked.length = 0;
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
      host_permissions: ['https://codeforces.com/*'],
    } as never);
    vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue((tab ? [tab] : []) as never);
    fakeBrowser.runtime.onMessage.addListener(async (message: { length: PauseLength | null }) => {
      asked.push(message);
      if (message.length) await fakeBrowser.storage.local.set({ [PAUSE_KEY]: pauseFrom(message.length, Date.now()) });
      else await fakeBrowser.storage.local.remove(PAUSE_KEY);
    });
    document.body.replaceChildren(paused, offer);
    await drawPause({ paused, offer });
  };

  it('is one quiet row at the foot, and says what a press does before it offers one', async () => {
    await drawOn({ id: 7 });
    expect(paused.hidden).toBe(true);
    expect(opener()?.textContent).toBe('Pause Overclock');
    expect(opener()?.getAttribute('aria-expanded')).toBe('false');
    const choices = offer.querySelector<HTMLElement>('#pause-choices');
    expect(choices?.hidden).toBe(true);
    opener()?.click();
    expect(choices?.hidden).toBe(false);
    expect(choices?.textContent).toContain('Reloads this tab. Save what you typed there first.');
    expect(['For 3 hours', 'Until I turn it on'].map((label) => choice(label)?.getAttribute('aria-label'))).toEqual([
      'Pause Overclock for 3 hours and reload this tab',
      'Pause Overclock until I turn it on and reload this tab',
    ]);
    opener()?.click();
    expect(choices?.hidden).toBe(true);
  });

  it('pauses, shows until when on top, keeps focus on the way back and turns Overclock on again', async () => {
    await drawOn({ id: 7 });
    choice('For 3 hours')?.click();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(choice('Turn on'));
    });
    const { pause } = await fakeBrowser.storage.local.get<{ pause: unknown }>(PAUSE_KEY);
    expect(paused.hidden).toBe(false);
    expect(offer.hidden).toBe(true);
    expect(paused.textContent).toContain(`Paused until ${pauseEndTime(pauseAt(pause, Date.now())?.until ?? 0)}`);
    choice('Turn on')?.click();
    await vi.waitFor(() => {
      expect(opener()).toBeDefined();
      expect(document.activeElement).toBe(opener());
    });
    expect(paused.hidden).toBe(true);
    expect(asked).toEqual([
      { type: 'oc-pause', length: 'hours', tabId: 7 },
      { type: 'oc-pause', length: null, tabId: 7 },
    ]);
  });

  it('works on another tab, reloads nothing there and promises no reload', async () => {
    await drawOn(null);
    expect(offer.textContent).toContain('Open Codeforces tabs change when you reload them.');
    const untilTurnedOn = choice('Until I turn it on');
    expect(untilTurnedOn?.getAttribute('aria-label')).toBe('Pause Overclock until I turn it on');
    untilTurnedOn?.click();
    await vi.waitFor(() => {
      expect(paused.textContent).toContain('Overclock is paused');
    });
    expect(asked).toEqual([{ type: 'oc-pause', length: 'open', tabId: null }]);
  });
});
