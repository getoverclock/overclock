import { locks } from 'node:worker_threads';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { updateStoredValue } from './stored-value';

describe('updateStoredValue', () => {
  beforeAll(() => {
    Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
  });
  afterAll(() => {
    Reflect.deleteProperty(navigator, 'locks');
  });
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('keeps both changes when two updates of one key start at the same time', async () => {
    await Promise.all([
      updateStoredValue<string[]>('shared', (list = []) => [...list, 'tab A']),
      updateStoredValue<string[]>('shared', (list = []) => [...list, 'tab B']),
    ]);
    const stored = (await fakeBrowser.storage.local.get('shared')).shared as string[];
    expect(stored.toSorted()).toEqual(['tab A', 'tab B']);
  });

  it('returns and stores the changed value', async () => {
    await fakeBrowser.storage.local.set({ counter: 1 });
    expect(await updateStoredValue<number>('counter', (n = 0) => n + 1)).toBe(2);
    expect((await fakeBrowser.storage.local.get('counter')).counter).toBe(2);
  });
});
