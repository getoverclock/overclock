import { fakeBrowser } from 'wxt/testing/fake-browser';

import { keepComment, keepWhileLeaving, setAside } from '@/platforms/codeforces/kept-comments';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { getSettings, saveSettings } from '@/settings/settings';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { type BackupHost, dataSection, describeImport, storageSection } from './data-section';

const NOTHING = {
  notes: 0,
  timers: 0,
  drafts: 0,
  keptTests: 0,
  themes: 0,
  noteReviews: 0,
  seenPosts: 0,
  practiceChoices: 0,
  skipped: 0,
  settings: 'same',
} as const;

describe('describeImport', () => {
  it('counts each kind it added, in singular or plural, and says what became of the settings', () => {
    const counts = { ...NOTHING, notes: 2, keptTests: 1, themes: 3 };
    expect(describeImport(counts)).toBe('Added 2 notes, 1 kept test list, 3 themes.');
    expect(describeImport({ ...counts, settings: 'taken' })).toBe(
      'Added 2 notes, 1 kept test list, 3 themes. Your settings are now the ones of the file.',
    );
    expect(describeImport({ ...counts, settings: 'kept' })).toBe(
      'Added 2 notes, 1 kept test list, 3 themes. Your settings stay as they were.',
    );
  });

  it('says that nothing was new only when nothing changed', () => {
    expect(describeImport(NOTHING)).toBe('Nothing new: everything in the file is already here.');
    expect(describeImport({ ...NOTHING, settings: 'taken' })).toBe('Your settings are now the ones of the file.');
    expect(describeImport({ ...NOTHING, settings: 'kept' })).toBe('Nothing added. Your settings stay as they were.');
  });

  it('says how many entries it could not read, and never that everything is here then', () => {
    expect(describeImport({ ...NOTHING, skipped: 2 })).toBe(
      'Nothing new. 2 entries were skipped, because Overclock cannot read them.',
    );
    expect(describeImport({ ...NOTHING, notes: 1, skipped: 1 })).toBe(
      'Added 1 note. 1 entry was skipped, because Overclock cannot read it.',
    );
  });
});

describe('the backup buttons', () => {
  const button = (section: HTMLElement, action: string): HTMLButtonElement | null =>
    section.querySelector(`[data-backup="${action}"]`);
  const extensionPage: BackupHost = { openExport: null, openImport: null };
  const createObjectURL = vi.spyOn(URL, 'createObjectURL');

  beforeEach(() => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '0.0.0' } as never);
    createObjectURL.mockReset().mockReturnValue('blob:test');
  });

  it('save the file only for the person: a click from a page script reads nothing', async () => {
    const read = vi.spyOn(fakeBrowser.storage.local, 'get');
    const section = dataSection(extensionPage);
    clickFromPageScript(button(section, 'export'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(read).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
    button(section, 'export')?.click();
    await vi.waitFor(() => {
      expect(createObjectURL).toHaveBeenCalledOnce();
    });
  });

  it('on a Codeforces page open the data page, and put no file input and no blob address in the page', () => {
    const host = { openExport: vi.fn(), openImport: vi.fn() };
    const section = dataSection(host);
    clickFromPageScript(button(section, 'export'));
    clickFromPageScript(button(section, 'import'));
    expect(host.openExport).not.toHaveBeenCalled();
    expect(host.openImport).not.toHaveBeenCalled();
    button(section, 'export')?.click();
    button(section, 'import')?.click();
    expect(host.openExport).toHaveBeenCalledOnce();
    expect(host.openImport).toHaveBeenCalledOnce();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(section.querySelector('input')).toBeNull();
  });

  it('ask before a picked file replaces settings, and say what happened', async () => {
    await saveSettings({ theme: 'nord' });
    const section = dataSection(extensionPage);
    document.body.append(section);
    const picker = section.querySelector('input');
    const file = new File(
      [JSON.stringify({ format: 'overclock-backup', version: 1, settings: { theme: 'classic' }, data: {} })],
      'other.json',
    );
    Object.defineProperty(picker, 'files', { value: [file] });
    picker?.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(document.querySelector('dialog')?.textContent).toContain('Theme: Nord becomes Classic.');
    });
    document.querySelector('dialog')?.close();
    await vi.waitFor(() => {
      expect(section.querySelector('small')?.textContent).toBe('Nothing added. Your settings stay as they were.');
    });
    expect((await getSettings()).theme).toBe('nord');
    section.remove();
  });

  it('clear the cache only for the person', async () => {
    Object.assign(fakeBrowser.storage.local, { getBytesInUse: () => Promise.resolve(0) });
    const remove = vi.spyOn(fakeBrowser.storage.local, 'remove');
    const clear = (await storageSection()).querySelector('button');
    clickFromPageScript(clear);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(remove).not.toHaveBeenCalled();
    clear?.click();
    await vi.waitFor(() => {
      expect(remove).toHaveBeenCalledOnce();
    });
  });
});

describe('the sizes in the Storage section', () => {
  it('count the cache and the work of the person apart, and Clear leaves the work', async () => {
    fakeBrowser.reset();
    const mb = 'x'.repeat(1024 * 1024);
    await fakeBrowser.storage.local.set({
      'cache:problemset': { t: Date.now(), v: mb + mb },
      people: {},
      [STORAGE_KEYS.draft('1A')]: { code: mb, t: 1 },
      [STORAGE_KEYS.note('1A')]: { text: 'mine', t: 1 },
      pause: { until: null },
    });
    Object.assign(fakeBrowser.storage.local, {
      getBytesInUse: async (keys: string[]) => JSON.stringify(await fakeBrowser.storage.local.get(keys)).length,
    });
    const section = await storageSection();
    const [cache, work] = [...section.querySelectorAll('small')].map((line) => line.textContent);
    expect(cache).toBe('2.0 MB of problem, contest and people data. Old parts go by themselves.');
    expect(work).toBe('1.0 MB of notes, drafts, timers, kept tests and themes. Never cleaned up.');
    section.querySelector('button')?.click();
    await vi.waitFor(async () => {
      expect(Object.keys(await fakeBrowser.storage.local.get(null)).sort()).toEqual(['draft:1A', 'note:1A', 'pause']);
    });
  });
});

describe('the unposted comments', () => {
  const page = '/blog/entry/1';
  const comment = (place: string) => ({
    id: `${page}#${place}`,
    page,
    place,
    label: 'Reply',
    text: `words ${place}`,
    locale: 'en',
    tab: 'a',
    at: Date.now(),
  });
  async function drawRow(): Promise<{ button: HTMLButtonElement | null; status: () => string | null | undefined }> {
    const section = await storageSection();
    const button = section.querySelector<HTMLButtonElement>('[data-unposted-comments="delete"]');
    return { button, status: () => button?.parentElement?.querySelector('small')?.textContent };
  }

  beforeEach(() => {
    fakeBrowser.reset();
    Object.assign(fakeBrowser.storage.local, { getBytesInUse: () => Promise.resolve(0) });
  });

  it('offer nothing to delete while there are none', async () => {
    const { button, status } = await drawRow();
    expect(status()).toBe('None. Kept on this computer for 30 days, never sent.');
    expect(button?.disabled).toBe(true);
  });

  it('are counted in every place, and deleted at once by the person only', async () => {
    await keepComment(comment('new'));
    await setAside(comment('5'));
    await keepWhileLeaving(comment('7'));
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note('1A')]: { text: 'mine' } });
    const { button, status } = await drawRow();
    expect(status()).toBe('3. Kept on this computer for 30 days, never sent.');
    clickFromPageScript(button);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(Object.keys(await fakeBrowser.storage.local.get(null))).toHaveLength(4);
    button?.click();
    await vi.waitFor(() => {
      expect(status()).toBe('Deleted from this computer.');
    });
    expect(button?.disabled).toBe(true);
    expect(Object.keys(await fakeBrowser.storage.local.get(null))).toEqual([STORAGE_KEYS.note('1A')]);
  });
});
