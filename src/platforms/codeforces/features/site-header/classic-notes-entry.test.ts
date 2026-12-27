// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { onPageEvent } from '@/platforms/codeforces/page-events';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

import { mountClassicNotesEntry } from './classic-notes-entry';

const NOTE = { text: 'Even', t: 1, name: 'A. Watermelon' };

describe('the Notes button in the Classic menu', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    Object.assign(fakeBrowser.storage.local, {
      getKeys: async () => Object.keys(await fakeBrowser.storage.local.get(null)),
    });
  });

  it('appears once the first note exists, and opens Notes', async () => {
    const item = document.createElement('li');
    await mountClassicNotesEntry(item);
    expect(item.querySelector('button')).toBeNull();
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note('4A')]: NOTE });
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note('5B')]: NOTE });
    expect(item.querySelectorAll('button')).toHaveLength(1);
    const opened = vi.fn();
    const stop = onPageEvent('oc-open-notes', opened);
    item.querySelector('button')?.click();
    stop();
    expect(opened).toHaveBeenCalledOnce();
  });

  it('is there from the start when a note is stored', async () => {
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note('4A')]: NOTE });
    const item = document.createElement('li');
    await mountClassicNotesEntry(item);
    expect(item.querySelector('button')?.getAttribute('aria-label')).toBe('Notes');
  });
});
