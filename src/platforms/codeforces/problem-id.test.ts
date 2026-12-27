import { fakeBrowser } from 'wxt/testing/fake-browser';

import { DEFAULT_SETTINGS, getSettings, saveSettings } from '@/settings/settings';

import { importBackup } from './backup';
import { commands } from './features/command-palette/commands';
import { drawsProblemTiles, startProblemIdController } from './problem-id';

const root = document.documentElement;
const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

beforeEach(() => {
  fakeBrowser.reset();
  localStorage.clear();
  root.dataset.ocDs = 'overclock';
  delete root.dataset.ocProblemId;
});

describe('the form of problem IDs', () => {
  it('is Tile from the start, and follows a saved change', async () => {
    startProblemIdController();
    expect(drawsProblemTiles()).toBe(true);
    await flush();
    await saveSettings({ problemId: 'plain' });
    await vi.waitFor(() => {
      expect(drawsProblemTiles()).toBe(false);
    });
  });

  it('is known from the page before extension storage answers', async () => {
    localStorage.setItem('oc-problem-id', 'plain');
    await saveSettings({ problemId: 'plain' });
    startProblemIdController();
    expect(root.hasAttribute('data-oc-problem-id')).toBe(false);
  });

  it('is on the page only in a palette look', async () => {
    delete root.dataset.ocDs;
    startProblemIdController();
    await flush();
    expect(root.hasAttribute('data-oc-problem-id')).toBe(false);
    root.dataset.ocDs = 'overclock';
    await flush();
    expect(drawsProblemTiles()).toBe(true);
    delete root.dataset.ocDs;
    await flush();
    expect(root.hasAttribute('data-oc-problem-id')).toBe(false);
  });

  it('comes back from a backup, and stays when the value there is unknown', async () => {
    const backup = (problemId: string): string =>
      JSON.stringify({ format: 'overclock-backup', version: 1, settings: { problemId }, data: {} });
    await importBackup(backup('plain'), () => Promise.resolve(true));
    expect((await getSettings()).problemId).toBe('plain');
    await expect(importBackup(backup('emoji'), () => Promise.resolve(true))).rejects.toThrow(
      'nothing that Overclock can read',
    );
    expect((await getSettings()).problemId).toBe('plain');
  });

  it.each([
    ['tile', 'Problem ID: Plain', 'plain'],
    ['plain', 'Problem ID: Tile', 'tile'],
  ] as const)('has a command for the other form in %s', async (problemId, title, next) => {
    await saveSettings({ problemId });
    const found = commands({
      settings: { ...DEFAULT_SETTINGS, problemId },
      handle: '',
      rating: 0,
      problems: null,
      solved: new Set(),
      openThemes: () => undefined,
    }).filter((item) => item.setting === 'problemId' && !item.searchOnly);
    expect(found.map((item) => item.title)).toEqual([title]);
    found[0]?.run?.();
    await vi.waitFor(async () => {
      expect((await getSettings()).problemId).toBe(next);
    });
  });
});
