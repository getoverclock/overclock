import {
  elapsedMs,
  formatTimer,
  freshTimer,
  idleStretchMs,
  mergeTimerCopies,
  resumeStoredTimer,
  settleSolvedTimer,
  stuckChance,
  stuckCurveGroup,
} from './timer-math';

describe('formatTimer', () => {
  it('shows minutes and seconds, and hours from one hour up', () => {
    expect(formatTimer(0)).toBe('0:00');
    expect(formatTimer(65_999)).toBe('1:05');
    expect(formatTimer(3_600_000 + 2 * 60_000 + 3_000)).toBe('1:02:03');
  });
});

describe('elapsedMs', () => {
  it('adds the running stretch to the counted time', () => {
    expect(elapsedMs({ ...freshTimer(), spent: 1000 }, 5000)).toBe(1000);
    expect(elapsedMs({ ...freshTimer(), spent: 1000, since: 4000 }, 5000)).toBe(2000);
  });
});

describe('mergeTimerCopies', () => {
  const MINUTES_20 = 20 * 60_000;

  it('keeps the larger time another tab recorded and the earliest start, with the running stretch of this tab', () => {
    const stored = { ...freshTimer(), spent: MINUTES_20, startedAt: 1000 };
    const local = { ...freshTimer(), since: 5000, startedAt: 5000 };
    expect(mergeTimerCopies(stored, local, 6000)).toEqual({
      ...local,
      spent: MINUTES_20,
      since: 6000,
      startedAt: 1000,
    });
    expect(mergeTimerCopies(stored, { ...local, since: null }, 6000)).toMatchObject({ spent: MINUTES_20, since: null });
  });

  it("keeps this tab's copy when it counted more", () => {
    const local = { ...freshTimer(), spent: MINUTES_20, since: 5000, startedAt: 1000 };
    expect(mergeTimerCopies({ ...freshTimer(), spent: 60_000, startedAt: 1000 }, local, 6000)).toBe(local);
    expect(mergeTimerCopies(undefined, local, 6000)).toBe(local);
  });

  it("takes the user's later Pause or Resume in the other tab, and keeps their later choice in this one", () => {
    const running = { ...freshTimer(), spent: 1000, since: 5000, startedAt: 1000 };
    const paused = { ...freshTimer(), spent: 500, startedAt: 1000, pausedByUser: true, pauseChosenAt: 5500 };
    expect(mergeTimerCopies(paused, running, 6000)).toEqual({
      ...running,
      spent: 2000,
      since: null,
      pausedByUser: true,
      pauseChosenAt: 5500,
    });
    const resumed = { ...running, pausedByUser: false, pauseChosenAt: 5800 };
    expect(mergeTimerCopies(paused, resumed, 6000)).toBe(resumed);
    expect(mergeTimerCopies(resumed, paused, 6000)).toMatchObject({ since: null, pausedByUser: false });
  });

  it('keeps a solved timer solved', () => {
    const solved = { ...freshTimer(), spent: 60_000, done: true, solvedIn: 60_000 };
    const running = { ...freshTimer(), spent: MINUTES_20, since: 5000 };
    expect(mergeTimerCopies(solved, running, 6000)).toBe(solved);
    expect(mergeTimerCopies(running, solved, 6000)).toBe(solved);
  });

  it('lets the copy with the later reset or undo win whole', () => {
    const counted = { ...freshTimer(), spent: MINUTES_20, startedAt: 1000 };
    const reset = { ...freshTimer(), since: 9000, startedAt: 9000, resetAt: 9000 };
    expect(mergeTimerCopies(counted, reset, 9500)).toBe(reset);
    expect(mergeTimerCopies(reset, { ...counted, since: 8000 }, 9500)).toEqual({ ...reset, since: 9500 });
    const undone = { ...counted, resetAt: 9800 };
    expect(mergeTimerCopies(undone, reset, 9900)).toEqual({ ...undone, since: 9900 });
  });
});

describe('resumeStoredTimer', () => {
  it('counts a short gap after a reload', () => {
    expect(resumeStoredTimer({ ...freshTimer(), spent: 1000, since: 0 }, 10 * 60_000)).toMatchObject({
      spent: 1000 + 10 * 60_000,
      since: null,
    });
  });

  it('drops a long gap', () => {
    expect(resumeStoredTimer({ ...freshTimer(), spent: 1000, since: 0 }, 10 * 60_000 + 1)).toMatchObject({
      spent: 1000,
      since: null,
    });
  });

  it('leaves a paused timer alone', () => {
    const paused = { ...freshTimer(), spent: 1000 };
    expect(resumeStoredTimer(paused, 99)).toBe(paused);
  });
});

describe('idleStretchMs', () => {
  it('counts up to a minute after the last input', () => {
    expect(idleStretchMs(0, 120_000)).toBe(180_000);
    expect(idleStretchMs(200_000, 100_000)).toBe(0);
  });
});

describe('stuck chances', () => {
  const curve = [0.9, 0.8, 0.7, 0.6, 0.5, null, 0.3];

  it('groups problems by the gap to the ability', () => {
    expect(stuckCurveGroup(-201)).toBe('easy');
    expect(stuckCurveGroup(-200)).toBe('near');
    expect(stuckCurveGroup(199)).toBe('near');
    expect(stuckCurveGroup(200)).toBe('hard');
  });

  it('reads the curve after 20 minutes, in 5 minute steps', () => {
    expect(stuckChance(curve, 19.9)).toBeNull();
    expect(stuckChance(curve, 20)).toBe(0.5);
    expect(stuckChance(curve, 25)).toBeNull();
    expect(stuckChance(curve, 300)).toBe(0.3);
  });
});

describe('settleSolvedTimer', () => {
  const minute = 60_000;
  const now = 1_000 * minute;

  it('ends with no solve time when the accept is older than the timer', () => {
    const reading = { ...freshTimer(), spent: 17_000, startedAt: now - 17_000 };
    const settled = settleSolvedTimer(reading, now - 90 * minute, now);
    expect(settled).toMatchObject({ done: true, since: null, solvedIn: 0, spent: 0 });
  });

  it('keeps the counted time when the accept came after the timer started', () => {
    const timer = { ...freshTimer(), spent: 5 * minute, since: now - 2 * minute, startedAt: now - 30 * minute };
    expect(settleSolvedTimer(timer, now - minute, now)).toMatchObject({ done: true, solvedIn: 7 * minute });
  });

  it('gives an older stored timer without a start time no solve time for an old accept', () => {
    const legacy = { ...freshTimer(), spent: 17_000 };
    expect(settleSolvedTimer(legacy, now - 90 * minute, now).solvedIn).toBe(0);
    expect(settleSolvedTimer(legacy, now - 5_000, now).solvedIn).toBe(17_000);
  });

  it('leaves a finished timer as it is', () => {
    const done = { ...freshTimer(), done: true, solvedIn: 4 * minute, spent: 4 * minute };
    expect(settleSolvedTimer(done, now, now)).toBe(done);
  });
});
