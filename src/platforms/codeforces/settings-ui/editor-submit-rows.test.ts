import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { EditorLinkState } from '@/platforms/codeforces/editor-submit/messages';
import { readEditorSubmitOptions } from '@/platforms/codeforces/editor-submit/options';

import { editorSubmitRows } from './editor-submit-rows';

describe('the row Submit from VS Code', () => {
  let state: EditorLinkState;
  let asked: string[];

  async function draw(isSwitchedOff = false): Promise<HTMLElement[]> {
    const rows = await editorSubmitRows(isSwitchedOff);
    document.body.replaceChildren(...rows);
    return rows;
  }
  const field = (): HTMLInputElement => {
    const found = document.querySelector<HTMLInputElement>('input.oc-input');
    if (!found) throw new Error('no port field');
    return found;
  };
  const turn = (): void => {
    document.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
  };
  const setPort = (value: string): void => {
    field().value = value;
    field().dispatchEvent(new Event('change'));
  };
  const button = (): HTMLElement | null => document.querySelector('button.oc-button');

  beforeEach(() => {
    fakeBrowser.reset();
    state = 'waiting';
    asked = [];
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation((({ ask }: { ask?: string }) => {
      if (ask) asked.push(ask);
      return Promise.resolve(ask === 'state' ? state : null);
    }) as never);
  });
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('is off at first, with no port and no question to the worker', async () => {
    const [, connection] = await draw();
    expect(document.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false);
    expect(connection?.hidden).toBe(true);
    expect(asked).toEqual([]);
    expect(document.body.textContent).toContain('cph-ng.companion.bindAddress to 127.0.0.1');
  });

  it('saves the switch and the port, and refuses what is no port', async () => {
    const [, connection] = await draw();
    turn();
    await vi.waitFor(async () => {
      expect(await readEditorSubmitOptions()).toEqual({ on: true, port: 27121 });
    });
    expect(connection?.hidden).toBe(false);
    for (const wrong of ['80', '70000', 'abc', '', '27121.5']) {
      setPort(wrong);
      expect(field().getAttribute('aria-invalid')).toBe('true');
    }
    expect(connection?.textContent).toContain('A port is a number from 1024 to 65535.');
    expect(await readEditorSubmitOptions()).toEqual({ on: true, port: 27121 });
    setPort('5000');
    await vi.waitFor(async () => {
      expect(await readEditorSubmitOptions()).toEqual({ on: true, port: 5000 });
      expect(connection?.textContent).toContain('nothing answers on port 5000');
    });
  });

  it('offers to take over only when another browser gets the submissions', async () => {
    await draw();
    turn();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('Waiting for the editor');
    });
    expect(button()?.hidden).toBe(true);
    state = 'elsewhere';
    await vi.waitFor(
      () => {
        expect(button()?.hidden).toBe(false);
      },
      { timeout: 3000 },
    );
    expect(asked).not.toContain('use');
    button()?.click();
    expect(asked).toContain('use');
  });

  it('ends its timer when the panel closed before the rows were ever shown', async () => {
    vi.useFakeTimers();
    await editorSubmitRows(false);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });

  it('is one disabled row while a remote flag keeps it off', async () => {
    const rows = await draw(true);
    expect(rows).toHaveLength(1);
    expect(document.querySelector('input')?.disabled).toBe(true);
  });
});
