import { expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { Promotion } from '@/platforms/codeforces/promotion/rank-record';

import type { Answers } from './card-facts';
import { openShareCard } from './index';
import type { ShareState } from './share-state';

const { openShareWindow } = vi.hoisted(() => ({ openShareWindow: vi.fn() }));
vi.mock('./share-window', () => ({ openShareWindow }));
vi.mock('./card-facts', async (original) => ({
  ...(await original<object>()),
  askForFacts: (handle: string, came: (answer: Partial<Answers>) => void) => {
    came({ history: [], user: { handle, firstName: 'Real', lastName: handle } });
    return { quick: Promise.resolve() };
  },
}));

const promotion: Promotion = {
  was: 1371,
  now: 1408,
  from: 1200,
  to: 1400,
  contest: 'Codeforces Round 1069 (Div. 2)',
  contestAt: 1000,
  shownAt: 0,
};

async function share(handle: string): Promise<{ state: ShareState; remember: () => void }> {
  openShareWindow.mockReturnValue({ closed: Promise.resolve(), refresh: vi.fn(), tell: vi.fn() });
  await openShareCard({ promotion, handle });
  return openShareWindow.mock.lastCall![0] as { state: ShareState; remember: () => void };
}

it('keeps the real name of one account off the card of the next one, and the look of the card for both', async () => {
  fakeBrowser.reset();
  const ofA = await share('Ada');
  // Winter Night, which the window opens with, never shows a real name.
  ofA.state.setPoster('stadium');
  ofA.state.setPart('name', true);
  ofA.state.setShape('story');
  ofA.remember();
  await vi.waitFor(async () => {
    expect(await fakeBrowser.storage.local.get('shareCard')).toMatchObject({ shareCard: { shape: 'story' } });
  });
  const ofB = await share('Ben');
  expect(ofB.state.facts().name).toBeNull();
  expect(ofB.state.shape()).toBe(ofA.state.shape());
  ofB.remember();
  expect((await share('ada')).state.facts().name).toBe('Real ada');
});
