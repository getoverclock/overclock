// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { joinNotes } from './join-notes';
import { createNoteSaver } from './note-saver';
import { storeNotesKeptForReload } from './reload-notes';

const { isExtensionGone } = vi.hoisted(() => ({ isExtensionGone: vi.fn(() => false) }));
vi.mock('@/core/features/extension-context', () => ({ isExtensionGone }));

const KEY = 'note:4A';
const stored = async (): Promise<unknown> => (await fakeBrowser.storage.local.get(KEY))[KEY];

function open(text: string) {
  const status = document.createElement('span');
  const onSave = vi.fn();
  return { status, onSave, saver: createNoteSaver({ key: '4A', text, record: () => ({ name: 'A' }), status, onSave }) };
}

describe('createNoteSaver', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('saves the last typed words when the page goes away before the save delay', async () => {
    const { saver } = open('Even');
    saver.changed('Even and over 2');
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(0);
    expect(await stored()).toMatchObject({ text: 'Even and over 2', name: 'A' });
  });

  it('writes nothing for text that ends as it started, so the edit time stays', async () => {
    const { saver, status, onSave } = open('Even');
    saver.changed('Even ');
    saver.changed('Even');
    await vi.advanceTimersByTimeAsync(1000);
    expect(onSave).not.toHaveBeenCalled();
    expect(await stored()).toBeUndefined();
    expect(status.textContent).toBe('Saved in this browser');
  });

  it('says when a save fails, and writes the same text at the next try', async () => {
    const { saver, status } = open('');
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValueOnce(new Error('full'));
    saver.changed('Even');
    await vi.advanceTimersByTimeAsync(400);
    expect(status.textContent).toContain('Not saved');
    saver.changed('Even');
    await vi.advanceTimersByTimeAsync(400);
    expect(await stored()).toMatchObject({ text: 'Even' });
    expect(status.textContent).toBe('Saved in this browser');
  });

  it('keeps the text of another tab under the text written here', async () => {
    const { saver } = open('Even');
    saver.changed('Even, over 2');
    expect(saver.isFromElsewhere({ text: 'Parity', t: 7, name: 'A' })).toBe(true);
    saver.keepBoth('Parity');
    await vi.advanceTimersByTimeAsync(400);
    const note = (await stored()) as { text: string; t: number; name: string };
    expect(note.text).toBe('Even, over 2\n\n---\n\nParity');
    expect(saver.isFromElsewhere(note)).toBe(false);
  });
});

it('joins two texts once, and drops a text that the other already holds', () => {
  expect(joinNotes('a', 'b')).toBe('a\n\n---\n\nb');
  expect(joinNotes('', 'b')).toBe('b');
  expect(joinNotes('a', 'a and b')).toBe('a and b');
  expect(joinNotes('a and b', 'b')).toBe('a and b');
});

describe('a note that is written after the extension was updated', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    sessionStorage.clear();
  });
  afterEach(() => {
    isExtensionGone.mockReturnValue(false);
    vi.restoreAllMocks();
  });

  it('is there again after the reload, with the words from before the update', async () => {
    await fakeBrowser.storage.local.set({ [KEY]: { text: 'before', t: 1, name: 'A' } });
    const { saver, status } = open('before');
    isExtensionGone.mockReturnValue(true);
    saver.changed('before and after');
    saver.flush();
    expect(status.textContent).toBe('Reload the page to save this. The text will be here.');
    saver.changed('the start changed, before and after');
    window.dispatchEvent(new Event('pagehide'));
    expect(await stored()).toMatchObject({ text: 'before' });

    await storeNotesKeptForReload();
    expect(await stored()).toMatchObject({ text: 'the start changed, before and after', name: 'A' });
    expect(sessionStorage).toHaveLength(0);
  });

  it('is promised only when the tab kept it', () => {
    const { saver, status } = open('before');
    isExtensionGone.mockReturnValue(true);
    vi.stubGlobal('sessionStorage', {
      setItem: () => {
        throw new Error('full');
      },
    });
    saver.changed('typed');
    saver.flush();
    vi.unstubAllGlobals();
    expect(status.textContent).toBe('Not saved. Copy your text, then reload the page.');
  });

  it('leaves nothing behind when it is again as it was stored', () => {
    const { saver, status } = open('before');
    isExtensionGone.mockReturnValue(true);
    for (const text of ['before and after', 'before']) {
      saver.changed(text);
      saver.flush();
    }
    expect(sessionStorage).toHaveLength(0);
    expect(status.textContent).toBe('Saved in this browser');
  });

  it('is kept when the update comes during a save', async () => {
    const { saver } = open('');
    vi.spyOn(fakeBrowser.storage.local, 'set').mockImplementationOnce(() => {
      isExtensionGone.mockReturnValue(true);
      return Promise.reject(new Error('Extension context invalidated.'));
    });
    saver.changed('typed');
    saver.flush();
    await vi.waitFor(() => {
      expect(sessionStorage).toHaveLength(1);
    });
    await storeNotesKeptForReload();
    expect(await stored()).toMatchObject({ text: 'typed' });
  });

  it('stays in the tab until it is stored', async () => {
    const { saver } = open('');
    isExtensionGone.mockReturnValue(true);
    saver.changed('typed');
    saver.flush();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValueOnce(new Error('full'));
    await storeNotesKeptForReload();
    expect(sessionStorage).toHaveLength(1);
    await storeNotesKeptForReload();
    expect(await stored()).toMatchObject({ text: 'typed' });
    expect(sessionStorage).toHaveLength(0);
  });

  it('stands over a text that another tab saved meanwhile', async () => {
    const { saver } = open('');
    isExtensionGone.mockReturnValue(true);
    saver.changed('mine');
    saver.flush();
    await fakeBrowser.storage.local.set({ [KEY]: { text: 'other', t: 2, name: 'A' } });
    await storeNotesKeptForReload();
    expect(await stored()).toMatchObject({ text: 'mine\n\n---\n\nother' });
  });
});
