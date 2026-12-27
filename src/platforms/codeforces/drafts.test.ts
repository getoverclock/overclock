import { fakeBrowser } from 'wxt/testing/fake-browser';

import {
  readAcceptedCode,
  readDraft,
  removeDraft,
  saveDraft,
  saveSubmissionAsDraft,
  setAcceptedDraftAside,
  setSentDraftAside,
} from './drafts';
import { trackSubmission, updateLiveState } from './live-submissions';
import { STORAGE_KEYS } from './storage-keys';
import type { ProblemProgress } from './submission-summary';

const storedSummary = vi.hoisted((): { problems: ProblemProgress[] } => ({ problems: [] }));
vi.mock('./api/queries', () => ({ peekUserSummary: () => Promise.resolve({ value: storedSummary, at: 0 }) }));

const SENT_AT = Date.UTC(2026, 11, 7, 10, 2, 31);

const progress = (lastVerdict: string, lastAt: number, lastId = 77): ProblemProgress => ({
  lastId,
  key: '2294B',
  contestId: 2294,
  index: 'B',
  name: 'Koshary II',
  rating: 0,
  tags: [],
  problemsetName: undefined,
  solvedAt: lastVerdict === 'OK' ? lastAt : 0,
  tries: 1,
  triesBeforeAc: 1,
  lastAt,
  contestSolve: false,
  lastVerdict,
});

const stored = async (): Promise<unknown> => {
  const key = STORAGE_KEYS.draft('2294B@tester');
  return (await fakeBrowser.storage.local.get(key))[key];
};

describe('the draft of a problem', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    storedSummary.problems = [];
    await saveDraft('2294B', 'tester', { code: 'sent code', t: SENT_AT, sent: '77' });
  });

  it('stays after a rejected verdict, and is kept aside after an accepted one', async () => {
    await setAcceptedDraftAside(progress('WRONG_ANSWER', SENT_AT / 1000 - 2), 'tester');
    expect(await readDraft('2294B', 'tester')).toMatchObject({ code: 'sent code' });
    await setAcceptedDraftAside(progress('OK', SENT_AT / 1000 - 2), 'tester');
    expect(await readDraft('2294B', 'tester')).toBeNull();
    expect(await readAcceptedCode('2294B', 'Tester')).toMatchObject({ code: 'sent code' });
    expect(await readAcceptedCode('2294B', 'somebody')).toBeNull();
  });

  it('stays the draft while only the pretests passed', async () => {
    await setAcceptedDraftAside({ ...progress('OK', SENT_AT / 1000 - 2), lastOnPretests: true }, 'tester');
    await trackSubmission({ id: '77', key: '2294B' });
    await updateLiveState((state) => {
      Object.assign(state.subs['77'] ?? {}, { verdict: 'OK', testset: 'PRETESTS' });
    });
    expect(await readDraft('2294B', 'tester')).toMatchObject({ code: 'sent code' });
  });

  it('comes back when the accepted submission was hacked or failed the full tests', async () => {
    await setSentDraftAside('2294B', '77', 'tester');
    expect(await readDraft('2294B', 'tester')).toBeNull();
    storedSummary.problems = [progress('CHALLENGED', SENT_AT / 1000 - 2)];
    expect(await readDraft('2294B', 'tester')).toMatchObject({ code: 'sent code', sent: '77' });
  });

  it('stays when only an older submission was accepted', async () => {
    await setAcceptedDraftAside(progress('OK', SENT_AT / 1000 - 3600, 70), 'tester');
    expect(await readDraft('2294B', 'tester')).toMatchObject({ code: 'sent code' });
  });

  it('is not restored when another page saw the submission accepted', async () => {
    await trackSubmission({ id: '77', key: '2294B' });
    expect(await readDraft('2294B', 'tester')).toMatchObject({ code: 'sent code' });
    await updateLiveState((state) => {
      const submission = state.subs['77'];
      if (submission) submission.verdict = 'OK';
    });
    expect(await readDraft('2294B', 'tester')).toBeNull();
    expect(await readAcceptedCode('2294B', 'tester')).toMatchObject({ code: 'sent code' });
  });

  it('stays when the code changed after the accepted submission was sent', async () => {
    await saveDraft('2294B', 'tester', { code: 'newer code', t: SENT_AT + 1000 });
    await setSentDraftAside('2294B', '77', 'tester');
    await setAcceptedDraftAside(progress('OK', SENT_AT / 1000), 'tester');
    expect(await stored()).toMatchObject({ code: 'newer code' });
  });

  it('is set aside although an attempt a minute before was rejected, and the stored list ends with that one', async () => {
    storedSummary.problems = [progress('WRONG_ANSWER', SENT_AT / 1000 - 60, 70)];
    await setSentDraftAside('2294B', '77', 'tester');
    expect(await readDraft('2294B', 'tester')).toBeNull();
    expect(await readAcceptedCode('2294B', 'tester')).toMatchObject({ code: 'sent code' });
  });

  it('is not called accepted because another submission of the last minutes was', async () => {
    storedSummary.problems = [progress('OK', SENT_AT / 1000 - 60, 70)];
    expect(await readDraft('2294B', 'tester')).toMatchObject({ code: 'sent code' });
    expect(await readAcceptedCode('2294B', 'tester')).toBeNull();
  });

  it.each([
    ['the box sees the verdict', () => setSentDraftAside('2294B', '77', 'tester')],
    ['the list of submissions arrives', () => setAcceptedDraftAside(progress('OK', SENT_AT / 1000), 'tester')],
    ['another page opens the problem', () => readDraft('2294B', 'tester')],
  ])('never lands over code that is saved while %s and storage is slow', async (_, setAside) => {
    storedSummary.problems = [progress('OK', SENT_AT / 1000)];
    const { local } = fakeBrowser.storage;
    const read = local.get.bind(local);
    vi.spyOn(local, 'get').mockImplementation(async (keys) => {
      const answer = await read(keys);
      await new Promise((resolve) => setTimeout(resolve, 20));
      return answer;
    });
    const settingAside = setAside();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await saveDraft('2294B', 'tester', { code: 'newer code', t: SENT_AT + 1000 });
    await settingAside;
    vi.restoreAllMocks();
    expect(await stored()).toMatchObject({ code: 'newer code' });
  });

  it('puts unsent code aside when a submission becomes the draft', async () => {
    await saveDraft('2294B', 'tester', { code: 'half written', t: 5 });
    await saveSubmissionAsDraft('2294B', 'tester', 'rejected code');
    expect(await stored()).toMatchObject({ code: 'rejected code', replaced: { code: 'half written', t: 5 } });
    await saveSubmissionAsDraft('2294B', 'tester', 'rejected code');
    expect(await stored()).toMatchObject({ replaced: { code: 'half written', t: 5 } });
  });

  it('puts nothing aside when the draft was already sent', async () => {
    await saveSubmissionAsDraft('2294B', 'tester', 'rejected code');
    expect(await stored()).not.toHaveProperty('replaced');
  });
});

describe('a draft of an older version, which names no person and no language', () => {
  const OLD_KEY = 'draft:2294B';
  const everything = (): Promise<Record<string, unknown>> => fakeBrowser.storage.local.get(null);
  /** Version 1 kept one value for each problem. */
  const VERSION_1 = [
    ['unsent code', { code: 'old code', t: SENT_AT }],
    ['sent code', { code: 'old code', t: SENT_AT, sent: '77' }],
    ['code beside a draft', { code: 'old code', t: SENT_AT, replaced: { code: 'older draft', t: 5 } }],
  ] as const;

  beforeEach(() => {
    fakeBrowser.reset();
    storedSummary.problems = [];
  });

  it.each(VERSION_1)('of version 1 opens as it is: %s', async (_, draft) => {
    const progressOfVersion1 = progress('WRONG_ANSWER', SENT_AT / 1000);
    delete progressOfVersion1.lastId;
    storedSummary.problems = [progressOfVersion1];
    await fakeBrowser.storage.local.set({ [OLD_KEY]: draft });
    expect(await readDraft('2294B', 'tester')).toEqual(draft);
    expect((await everything())[OLD_KEY]).toEqual(draft);
  });

  it('of version 2, accepted under a key of its own, is offered to its author and opens after a hack', async () => {
    const draft = { code: 'old code', t: SENT_AT, sent: '77' };
    await fakeBrowser.storage.local.set({
      [OLD_KEY]: draft,
      'acceptedDraft:2294B': { sent: '77', handle: 'Tester' },
    });
    expect(await readDraft('2294B', 'somebody')).toBeNull();
    expect(await readAcceptedCode('2294B', 'somebody')).toBeNull();
    expect(await readDraft('2294B', 'tester')).toBeNull();
    expect(await readAcceptedCode('2294B', 'tester')).toEqual(draft);
    storedSummary.problems = [progress('CHALLENGED', SENT_AT / 1000)];
    expect(await readDraft('2294B', 'tester')).toMatchObject(draft);
  });

  it('that carries the mark of an older build is still set aside, offered, and back after a hack', async () => {
    const draft = { code: 'old code', t: SENT_AT, sent: '77', acceptedFrom: 'tester' };
    await fakeBrowser.storage.local.set({ [OLD_KEY]: draft });
    expect(await readDraft('2294B', 'tester')).toBeNull();
    expect(await readAcceptedCode('2294B', 'tester')).toMatchObject({ code: 'old code' });
    storedSummary.problems = [progress('CHALLENGED', SENT_AT / 1000)];
    expect(await readDraft('2294B', 'tester')).toMatchObject({ code: 'old code' });
    expect((await everything())[OLD_KEY]).toEqual(draft);
  });

  it('belongs to the person who opens it first, and a save by the other one leaves it', async () => {
    await fakeBrowser.storage.local.set({ [OLD_KEY]: { code: 'old code', t: 5 } });
    expect(await readDraft('2294B', '')).toMatchObject({ code: 'old code' });
    expect(await readDraft('2294B', 'first')).toMatchObject({ code: 'old code' });
    expect(await readDraft('2294B', 'second')).toBeNull();
    expect(await readDraft('2294B', '')).toBeNull();
    await saveDraft('2294B', 'second', { code: 'of the second', t: 6 });
    await removeDraft('2294B', 'second');
    expect(await readDraft('2294B', 'First')).toMatchObject({ code: 'old code' });
  });

  it('does not come back after its person cleared the box', async () => {
    await fakeBrowser.storage.local.set({ [OLD_KEY]: { code: 'old code', t: 5 } });
    await readDraft('2294B', 'first');
    await saveDraft('2294B', 'first', { code: 'newer', t: 6 });
    await removeDraft('2294B', 'first');
    expect(await readDraft('2294B', 'first')).toBeNull();
    expect(await everything()).toEqual({});
  });

  it('opens also when the disk is full', async () => {
    await fakeBrowser.storage.local.set({ [OLD_KEY]: { code: 'old code', t: 5 } });
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValue(new Error('full'));
    expect(await readDraft('2294B', 'first')).toMatchObject({ code: 'old code' });
    vi.restoreAllMocks();
  });
});

it('keeps the drafts of two people apart', async () => {
  fakeBrowser.reset();
  await saveDraft('2294B', 'first', { code: 'of the first', t: 5 });
  await saveDraft('2294B', 'second', { code: 'of the second', t: 6 });
  expect(await readDraft('2294B', 'First')).toMatchObject({ code: 'of the first' });
  expect(await readDraft('2294B', 'second')).toMatchObject({ code: 'of the second' });
  expect(await readDraft('2294B', 'third')).toBeNull();
});
