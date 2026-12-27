import { fakeBrowser } from 'wxt/testing/fake-browser';

import { contestCueKey, END_CUES, START_CUES } from './contest-clock';
import { claimContestCue, claimContestCueOnce } from './contest-sound-claim';

const NOW = 1_700_000_000_000;
const ROUND = { contestId: 2294, gym: false };

describe('claimContestCue', () => {
  it('lets one tab play each cue of a contest and forgets claims after an hour', () => {
    const claims = {};
    const ended = contestCueKey(ROUND, END_CUES[2]!);
    expect(claimContestCue(claims, ended, NOW)).toBe(true);
    expect(claimContestCue(claims, ended, NOW + 10)).toBe(false);
    expect(claimContestCue(claims, contestCueKey(ROUND, END_CUES[0]!), NOW + 20)).toBe(true);
    expect(claimContestCue(claims, contestCueKey({ contestId: 2294, gym: true }, END_CUES[2]!), NOW + 30)).toBe(true);
    const later = contestCueKey(ROUND, START_CUES[0]!);
    expect(claimContestCue(claims, later, NOW + 3_600_100)).toBe(true);
    expect(Object.keys(claims)).toEqual([later]);
  });
});

describe('claimContestCueOnce', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('claims through storage, so a second tab asking for the same cue gets false', async () => {
    const key = contestCueKey(ROUND, START_CUES[1]!);
    const [first, second] = await Promise.all([claimContestCueOnce(key), claimContestCueOnce(key)]);
    expect([first, second].sort()).toEqual([false, true]);
    expect(await claimContestCueOnce(contestCueKey(ROUND, START_CUES[0]!))).toBe(true);
  });
});
