import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';

import { keepComment, readKeptComments } from '@/platforms/codeforces/kept-comments';
import { DEFAULT_SETTINGS } from '@/settings/settings';
import type { UsageMessage, UsageView } from '@/telemetry/messages';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { usageSection } from './usage-section';
import { usageView } from './usage-view';

vi.stubEnv('OC_HANDLE_QUESTION', 'true');

const VIEW: UsageView = {
  usage: 'on',
  mode: 'notice',
  told: true,
  next: { at: 0, body: '{}' },
  last: null,
  popup: '',
  overTime: {
    people: [{ on: true, id: '62bb4ab4-78b5-4aed-be79-ef5352aa6d64', handle: 'tourist' }],
    pastIds: [],
    deleting: false,
  },
  server: '',
};

let view: UsageView = VIEW;
const messages: UsageMessage[] = [];
const sent: UsageMessage['type'][] = [];
const save = vi.fn(() => Promise.resolve());

async function drawSection(): Promise<HTMLElement> {
  const section = usageSection({ ...DEFAULT_SETTINGS, usageCounts: 'on' }, save);
  document.body.replaceChildren(section);
  await vi.waitFor(() => {
    expect(section.querySelector('[aria-label="Delete my data"]')).not.toBeNull();
  });
  sent.length = 0;
  return section;
}

const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  save.mockClear();
  view = VIEW;
  messages.length = 0;
  vi.spyOn(browser.runtime, 'sendMessage').mockImplementation(((message: UsageMessage) => {
    sent.push(message.type);
    messages.push(message);
    return Promise.resolve(message.type === 'oc-usage-delete' ? 'deleted' : view);
  }) as typeof browser.runtime.sendMessage);
});

describe('the Usage counts section', () => {
  it('"Delete my data" works for the person and ignores a click of a page script', async () => {
    const section = await drawSection();
    const button = section.querySelector<HTMLButtonElement>('[aria-label="Delete my data"]');
    if (!button) throw new Error('no button');
    clickFromPageScript(button);
    await settle();
    expect(sent).toEqual([]);
    button.click();
    await vi.waitFor(() => {
      expect(section.querySelector('[role="status"]')?.textContent).toContain('Deleted.');
    });
    expect(sent[0]).toBe('oc-usage-delete');
  });

  it('"Delete my data" says before and after that it deletes the unposted comments too', async () => {
    const id = '/blog/entry/1#new';
    const at = Date.now();
    await keepComment({
      id,
      page: '/blog/entry/1',
      place: 'new',
      label: '',
      text: 'words',
      locale: 'en',
      tab: 'a',
      at,
    });
    const section = await drawSection();
    expect(section.textContent).toContain('Also deletes your unposted comments on this computer.');
    section.querySelector<HTMLButtonElement>('[aria-label="Delete my data"]')?.click();
    await vi.waitFor(() => {
      expect(section.querySelector('[role="status"]')?.textContent).toContain('comments are deleted from this');
    });
    expect(await readKeptComments()).toEqual({ current: {}, older: [] });
  });

  it('both switches and the exact data ignore a click of a page script', async () => {
    const section = await drawSection();
    const controls = [
      ...section.querySelectorAll<HTMLElement>('[role="switch"]'),
      ...section.querySelectorAll<HTMLElement>('[aria-controls="oc-usage-details"]'),
    ];
    expect(controls).toHaveLength(3);
    for (const control of controls) clickFromPageScript(control);
    await settle();
    expect(sent).toEqual([]);
    expect(save).not.toHaveBeenCalled();
    expect(section.querySelector<HTMLElement>('#oc-usage-details')?.hidden).toBe(true);
  });

  describe('the switch for sharing with a handle', () => {
    const NOBODY = { people: [], pastIds: [], deleting: false };
    const signIn = (handle: string): string =>
      handle ? `<div class="lang-chooser"><a href="/profile/${handle}">${handle}</a></div>` : '';

    async function drawSwitch(handle: string, overTime: UsageView['overTime']): Promise<HTMLElement> {
      view = { ...VIEW, overTime };
      document.body.innerHTML = signIn(handle);
      const section = usageSection({ ...DEFAULT_SETTINGS, usageCounts: 'on' }, save);
      document.body.append(section);
      await vi.waitFor(() => {
        expect(section.querySelectorAll('[role="switch"]')).toHaveLength(2);
      });
      return section;
    }
    const handleSwitch = (section: HTMLElement): HTMLInputElement | undefined =>
      [...section.querySelectorAll<HTMLInputElement>('[role="switch"]')][1];
    const answersSent = (): UsageMessage[] => messages.filter(({ type }) => type === 'oc-usage-over-time');

    it('cannot turn on where no handle is known, and says why', async () => {
      const section = await drawSwitch('', NOBODY);
      expect(handleSwitch(section)?.disabled).toBe(true);
      expect(section.textContent).toContain('Overclock cannot see a signed-in handle here');
    });

    it.each([
      [0, false],
      [1, true],
    ])('asks the question of the card before it turns on: answer %i stores %s', async (index, on) => {
      const section = await drawSwitch('jiangly', NOBODY);
      handleSwitch(section)?.click();
      await vi.waitFor(() => {
        expect(section.querySelector('.oc-usage-question')?.textContent).toContain('signed in as jiangly');
      });
      expect(section.textContent).not.toContain('While you are signed in as jiangly, the daily report');
      expect(section.textContent).toContain('Off. Turn it on to read what is shared and to answer.');
      expect(handleSwitch(section)?.checked).toBe(false);
      expect(answersSent()).toEqual([]);
      const answers = [...section.querySelectorAll<HTMLButtonElement>('.oc-usage-question .oc-usage-answers button')];
      expect(answers.map((button) => button.textContent)).toEqual(['No thanks', 'Share usage with my handle']);
      expect(new Set(answers.map((button) => button.className)).size).toBe(1);
      answers[index]?.click();
      await vi.waitFor(() => {
        expect(answersSent()).toEqual([{ type: 'oc-usage-over-time', on, handle: 'jiangly' }]);
      });
    });

    it('shows exactly what is sent from the question, for the person who is asked', async () => {
      const section = await drawSwitch('jiangly', NOBODY);
      handleSwitch(section)?.click();
      const link = await vi.waitFor(() => {
        const found = section.querySelector<HTMLButtonElement>('.oc-usage-question .oc-usage-link');
        if (!found) throw new Error('no link');
        return found;
      });
      expect(link.textContent).toBe('See exactly what is sent');
      link.click();
      const preview = section.querySelector<HTMLElement>('.oc-usage-preview');
      await vi.waitFor(() => {
        expect(preview?.hidden).toBe(false);
      });
      expect(messages.at(-1)).toEqual({ type: 'oc-usage-view', previewHandle: 'jiangly' });
      expect(preview?.querySelector('p')?.textContent).toBe(
        'With the random number the developer can link these reports to your handle.',
      );
      link.click();
      await vi.waitFor(() => {
        expect(preview?.hidden).toBe(true);
      });
      expect(answersSent()).toEqual([]);
    });

    it('shows off for another handle than the one that shares, and does not name the one that does', async () => {
      const section = await drawSwitch('jiangly', VIEW.overTime);
      expect(handleSwitch(section)?.checked).toBe(false);
      expect(section.textContent).toContain('Shared from this browser: 1 other handle.');
      expect(section.textContent).not.toContain('tourist');
    });

    it('in the popup turns off for every handle', async () => {
      const section = await drawSwitch('', VIEW.overTime);
      expect(handleSwitch(section)?.checked).toBe(true);
      expect(section.textContent).toContain('Shared from this browser: 1 handle.');
      expect(section.textContent).not.toContain('tourist');
      handleSwitch(section)?.click();
      await vi.waitFor(() => {
        expect(answersSent()).toEqual([{ type: 'oc-usage-over-time', on: false, handle: '' }]);
      });
    });
  });
});

describe('What Overclock sends', () => {
  const textOf = async (patch: Partial<UsageView>): Promise<string> => {
    view = { ...VIEW, server: 'server.test', ...patch };
    return (await usageView({})).textContent;
  };
  const DAY_MS = 86_400_000;

  it('names only the handle that is signed in, and hides the number and the handle of another', async () => {
    const id = '62bb4ab4-78b5-4aed-be79-ef5352aa6d64';
    const others = ['jiangly', 'Benq'].map((handle, i) => ({ handle, id: `number-${handle}`, on: i === 0 }));
    const overTime = { people: [...VIEW.overTime.people, ...others], pastIds: ['number-past'], deleting: false };
    const next = { at: 0, body: JSON.stringify({ id, cv: 1, h: 'tourist' }) };
    const last = { at: 0, body: JSON.stringify({ id: 'number-jiangly', cv: 1, h: 'jiangly' }), taken: true };
    document.body.innerHTML = '<div class="lang-chooser"><a href="/profile/tourist">tourist</a></div>';
    const own = await textOf({ overTime, next, last });
    expect(own).toContain(`On for tourist. Number: ${id}`);
    expect(own).toContain('On for 1 other handle.');
    expect(own).toContain('Off for 1 other handle.');
    expect(own).toContain('kept only for a deletion: 1');
    expect(own).toContain('"h": "tourist"');
    expect(own).toContain('"h": "(hidden)"');
    expect(own).toContain('they belong to another handle');
    expect(own).not.toMatch(/jiangly|Benq|number-/);
    document.body.replaceChildren();
    const popup = await textOf({ overTime, next, last });
    expect(popup).toContain('On for 2 handles.');
    expect(popup).not.toMatch(/tourist|jiangly|Benq|number-|62bb4ab4/);
  });

  it('says that use of the popup has no number, and shows its report while one waits', async () => {
    expect(await textOf({})).toContain('Use of the popup is always counted without your number.');
    expect(await textOf({})).not.toContain('a report of their own');
    const text = await textOf({ popup: JSON.stringify({ c: { 'settings.open': 1 } }) });
    expect(text).toContain('in a report of their own');
    expect(text).toContain('"settings.open": 1');
  });

  it('says when the next report leaves in the days of the person, never as a UTC date', async () => {
    const body = JSON.stringify({ iw: '2027-W05', c: {} });
    const last = { at: Date.now() - DAY_MS, body, taken: false };
    const text = await textOf({ next: { at: Date.now() + DAY_MS, body }, last });
    expect(text).toContain('Leaves tomorrow at the earliest, if you use Overclock then.');
    expect(text).toContain('Sent yesterday, but the server did not confirm it:');
    expect(text).toContain('Short names: iw: the week you installed Overclock; c: features you used');
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it.each([
    [{ usage: 'unset', told: false }, 'Nothing is counted or sent yet'],
    [{ usage: 'unset', told: true }, 'Leaves today'],
    [{ usage: 'unset', mode: 'ask' }, 'before you answer'],
    [{ usage: 'off' }, 'Nothing is sent while the counts are off'],
    [{ server: '' }, 'nothing leaves this browser'],
  ] as const)('says for %o that %s', async (patch, words) => {
    expect(await textOf(patch)).toContain(words);
  });
});
