import { fakeBrowser } from 'wxt/testing/fake-browser';

import {
  parseSubmissionData,
  readSubmissionData,
  SUBMISSION_READS_PER_HOUR,
  SubmissionDataUnavailableError,
  submissionReadAllowance,
} from './submission-source';

const NOW = 10_000_000_000;
const MINUTE = 60_000;

describe('submissionReadAllowance', () => {
  it('allows a read while the last hour holds fewer reads than the allowance', () => {
    const reads = Array.from({ length: SUBMISSION_READS_PER_HOUR - 1 }, (_, i) => NOW - i * MINUTE);
    expect(submissionReadAllowance(reads, NOW).waitMinutes).toBe(0);
  });

  it('asks to wait until the oldest read of the hour is one hour old', () => {
    const reads = Array.from({ length: SUBMISSION_READS_PER_HOUR }, (_, i) => NOW - 50 * MINUTE + i * 1000);
    expect(submissionReadAllowance(reads, NOW).waitMinutes).toBe(10);
  });

  it('forgets reads older than one hour', () => {
    const old = Array.from({ length: SUBMISSION_READS_PER_HOUR }, (_, i) => NOW - 61 * MINUTE - i * 1000);
    const allowance = submissionReadAllowance([...old, NOW - MINUTE], NOW);
    expect(allowance).toEqual({ recent: [NOW - MINUTE], waitMinutes: 0 });
  });

  it('forgets reads from before the clock was set back', () => {
    const ahead = Array.from({ length: SUBMISSION_READS_PER_HOUR }, (_, i) => NOW + 30 * 24 * 60 * MINUTE + i);
    const allowance = submissionReadAllowance([...ahead, NOW - MINUTE], NOW);
    expect(allowance).toEqual({ recent: [NOW - MINUTE], waitMinutes: 0 });
  });
});

describe('readSubmissionData', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('ends a read that Codeforces does not answer within 30 s', async () => {
    fakeBrowser.reset();
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    const request = vi.fn<typeof fetch>(() => Promise.reject(new DOMException('too slow', 'TimeoutError')));
    vi.stubGlobal('fetch', request);
    await expect(readSubmissionData('1')).rejects.toThrow('too slow');
    expect(timeout).toHaveBeenCalledWith(30_000);
    expect(request.mock.calls[0]?.[1]?.signal).toBe(limit.signal);
  });
});

describe('parseSubmissionData', () => {
  it('returns the submission data of a JSON answer', () => {
    expect(parseSubmissionData(true, 'application/json;charset=UTF-8', '{"input#1":"3"}')).toEqual({ 'input#1': '3' });
  });

  it('refuses a failed status, an HTML page or a body that is not a JSON object', () => {
    expect(() => parseSubmissionData(false, 'text/plain', 'the lab is read only')).toThrow(
      SubmissionDataUnavailableError,
    );
    expect(() => parseSubmissionData(true, 'text/html; charset=UTF-8', '{}')).toThrow(SubmissionDataUnavailableError);
    expect(() => parseSubmissionData(true, 'text/plain', 'the lab is read only')).toThrow(
      SubmissionDataUnavailableError,
    );
    expect(() => parseSubmissionData(true, null, '[1]')).toThrow(SubmissionDataUnavailableError);
  });

  it('says in plain words what to do', () => {
    expect(() => parseSubmissionData(false, null, '')).toThrow(/open the submission page or try again/);
  });
});
