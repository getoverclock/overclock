import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { onStorageChanged } from './storage-changes';

const SRC = join(import.meta.dirname, '..', '..');
const { runtime, storage } = fakeBrowser;
const { id } = runtime;

/** What an open page has left after an update of Overclock. */
const loseExtension = (): void => {
  Object.assign(fakeBrowser, { storage: undefined });
  Object.assign(runtime, { id: undefined });
};

describe('following the storage', () => {
  afterEach(() => {
    Object.assign(fakeBrowser, { storage });
    Object.assign(runtime, { id });
  });

  it('tells each change until it is stopped', async () => {
    const heard = vi.fn();
    const stop = onStorageChanged(heard);
    await storage.local.set({ one: 1 });
    expect(heard).toHaveBeenCalledOnce();
    stop();
    await storage.local.set({ one: 2 });
    expect(heard).toHaveBeenCalledOnce();
  });

  it('stops after an update without an error, so the caller goes on', () => {
    const stop = onStorageChanged(vi.fn());
    loseExtension();
    expect(stop).not.toThrow();
  });

  it('starts after an update without an error', () => {
    loseExtension();
    expect(() => {
      onStorageChanged(vi.fn())();
    }).not.toThrow();
  });

  it('is the only place that stops following, because the call throws once the extension is gone', () => {
    const others = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
      (file) =>
        file.endsWith('.ts') &&
        !file.endsWith('.test.ts') &&
        file !== join('core', 'storage', 'storage-changes.ts') &&
        /storage(?:\.\w+)?\.onChanged\.removeListener/.test(readFileSync(join(SRC, file), 'utf8')),
    );
    expect(others).toEqual([]);
  });
});
