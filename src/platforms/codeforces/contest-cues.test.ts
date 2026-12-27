import {
  contestCueKey,
  cueOnTime,
  END_CUES,
  isCountdownPage,
  readStartCountdownSeconds,
  START_CUES,
  upcomingCues,
} from './contest-clock';

const moments = (cues: ReturnType<typeof upcomingCues>): string[] =>
  cues.map(({ cue, waitMs }) => `${cue.moment}@${String(cue.mark)} in ${String(waitMs)}`);

describe('upcomingCues', () => {
  it('waits for 10 s before the start, then the start', () => {
    expect(moments(upcomingCues(START_CUES, 25))).toEqual([
      'contest-starting@10 in 15000',
      'contest-started@0 in 25000',
    ]);
  });

  it('skips a mark already passed when the page opens', () => {
    expect(moments(upcomingCues(START_CUES, 4.5))).toEqual(['contest-started@0 in 4500']);
    expect(moments(upcomingCues(END_CUES, 240))).toEqual([
      'contest-ending-soon@60 in 180000',
      'contest-ended@0 in 240000',
    ]);
  });

  it('plays 5 min and 1 min left, then the end', () => {
    expect(moments(upcomingCues(END_CUES, 7200))).toEqual([
      'contest-ending-soon@300 in 6900000',
      'contest-ending-soon@60 in 7140000',
      'contest-ended@0 in 7200000',
    ]);
  });

  it('arms nothing after the end, and no timer longer than a browser keeps', () => {
    expect(upcomingCues(END_CUES, 0)).toEqual([]);
    expect(upcomingCues(END_CUES, -3)).toEqual([]);
    expect(moments(upcomingCues(END_CUES, 30 * 86_400))).toEqual([]);
  });
});

describe('cueOnTime', () => {
  const ended = END_CUES[2]!;
  const fiveLeft = END_CUES[0]!;

  it('accepts a timer that fires at its mark, or a little early or late', () => {
    expect(cueOnTime(ended, 0)).toBe(true);
    expect(cueOnTime(ended, 0.8)).toBe(true);
    expect(cueOnTime(ended, -4.9)).toBe(true);
    expect(cueOnTime(fiveLeft, 300)).toBe(true);
  });

  it('stays silent for a timer that fired far from its mark, as after sleep', () => {
    expect(cueOnTime(ended, 1.5)).toBe(false);
    expect(cueOnTime(ended, -5)).toBe(false);
    expect(cueOnTime(fiveLeft, 200)).toBe(false);
  });
});

describe('contest cue helpers', () => {
  it('keys a cue by contest kind, id, moment and mark', () => {
    expect(contestCueKey({ contestId: 2294, gym: false }, END_CUES[1]!)).toBe('contest:2294:contest-ending-soon:60');
    expect(contestCueKey({ contestId: 106905, gym: true }, START_CUES[0]!)).toBe('gym:106905:contest-starting:10');
  });

  it('knows the countdown page', () => {
    expect(isCountdownPage('/contest/2295/countdown')).toBe(true);
    expect(isCountdownPage('/gym/106905/countdown/')).toBe(true);
    expect(isCountdownPage('/group/MWSDmqGsZm/contest/219158/countdown')).toBe(true);
    expect(isCountdownPage('/contest/2295')).toBe(false);
    expect(isCountdownPage('/contest/2295/problem/A')).toBe(false);
  });

  it('reads the start countdown of the page content and never the sidebar', () => {
    document.body.innerHTML =
      '<div id="sidebar"><span class="countdown">05:00:00</span></div>' +
      '<div id="pageContent"><span class="countdown">00:00:42</span></div>';
    expect(readStartCountdownSeconds()).toBe(42);
    document.body.innerHTML = '<div id="sidebar"><span class="countdown">05:00:00</span></div>';
    expect(readStartCountdownSeconds()).toBeNull();
  });
});
