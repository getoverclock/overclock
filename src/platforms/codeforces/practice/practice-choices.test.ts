import { fakeBrowser } from 'wxt/testing/fake-browser';

import { deleteOldPracticeChoices, readPracticeChoices, storePracticeChoice } from './practice-choices';

const DAY_MS = 86_400_000;

describe('practice choices', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('keeps one choice per problem and takes one back', async () => {
    const at = Date.now();
    await storePracticeChoice('1A', { at });
    await storePracticeChoice('1A', { at, retryOn: '2026-12-26' });
    await storePracticeChoice('2B', { at });
    expect(await readPracticeChoices()).toEqual({ '1A': { at, retryOn: '2026-12-26' }, '2B': { at } });
    await storePracticeChoice('1A', null);
    expect(await readPracticeChoices()).toEqual({ '2B': { at } });
  });

  it('deletes choices older than 90 days and keeps the others', async () => {
    const at = Date.now();
    await storePracticeChoice('1A', { at: at - 90 * DAY_MS });
    await storePracticeChoice('2B', { at });
    await deleteOldPracticeChoices();
    expect(await readPracticeChoices()).toEqual({ '2B': { at } });
  });
});
