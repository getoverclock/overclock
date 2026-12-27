import { describe, expect, it, vi } from 'vitest';

import {
  afterDeletes,
  afterDelivery,
  agreed,
  askedToDelete,
  cardShown,
  CONSENT_VERSION,
  declined,
  type HandleAnswer,
  isCardDue,
  NO_OVER_TIME,
  type OverTime,
  overTimeFields,
  signedInAs,
} from './over-time';

vi.stubEnv('OC_HANDLE_QUESTION', 'true');

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const idOf = ({ people }: OverTime, handle = 'tourist'): string =>
  people.find((person) => person.handle === handle)?.id ?? '';

describe('usage with a handle', () => {
  it('has no person and adds no field before a yes', () => {
    expect(NO_OVER_TIME.people).toEqual([]);
    expect(overTimeFields(signedInAs(NO_OVER_TIME, 'tourist'))).toEqual({});
  });

  it('makes a random id at the yes and adds id, consent version and handle', () => {
    const state = agreed(NO_OVER_TIME, 'tourist');
    expect(idOf(state)).toMatch(UUID_V4);
    expect(overTimeFields(state)).toEqual({ id: idOf(state), cv: 1, h: 'tourist' });
    expect(idOf(agreed(NO_OVER_TIME, 'tourist'))).not.toBe(idOf(state));
  });

  it('adds the handle until the server took it once, and again after a new yes', () => {
    const state = agreed(NO_OVER_TIME, 'tourist');
    const id = idOf(state);
    expect(afterDelivery(state, { id })).toEqual(state);
    expect(afterDelivery(state, { id: 'the id of an earlier yes', h: 'tourist' })).toEqual(state);
    const delivered = afterDelivery(state, { id, h: 'tourist' });
    expect(overTimeFields(delivered)).toEqual({ id, cv: 1 });
    expect(overTimeFields(agreed(delivered, 'jiangly')).h).toBe('jiangly');
    expect(overTimeFields(agreed(declined(delivered, 'tourist'), 'tourist')).h).toBe('tourist');
    expect(overTimeFields(agreed(askedToDelete(delivered, '2027-02-01'), 'tourist')).h).toBe('tourist');
  });

  it('gives each new yes its own id, never sends an earlier one, and still deletes it', () => {
    const first = agreed(NO_OVER_TIME, 'tourist');
    expect(agreed(first, 'tourist')).toEqual(first);
    const both = agreed(first, 'jiangly');
    expect(idOf(both, 'jiangly')).not.toBe(idOf(first));
    const again = agreed(declined(both, 'tourist'), 'tourist');
    const old = { ...first, people: first.people.map((p) => ({ ...p, version: CONSENT_VERSION - 1 })) };
    for (const state of [again, agreed(old, 'tourist')]) {
      expect(idOf(state)).not.toBe(idOf(first));
      expect(overTimeFields(state)).toEqual({ id: idOf(state), cv: 1, h: 'tourist' });
      expect(askedToDelete(state, '2027-02-01').toDelete.map(({ id }) => id)).toContain(idOf(first));
      expect(askedToDelete(state, '2027-02-01').pastIds).toEqual([]);
    }
  });

  it('takes no yes without a handle, nor for one the server would refuse', () => {
    expect(agreed(NO_OVER_TIME, '')).toEqual(NO_OVER_TIME);
    expect(agreed(NO_OVER_TIME, 'not a handle')).toEqual(NO_OVER_TIME);
  });

  it('adds nothing while another handle or nobody is signed in, and stores no name of them', () => {
    const state = agreed(NO_OVER_TIME, 'tourist');
    for (const other of ['jiangly', '']) {
      const away = signedInAs(state, other);
      expect(overTimeFields(away)).toEqual({});
      expect(JSON.stringify(away)).not.toContain('jiangly');
      expect(overTimeFields(signedInAs(away, 'tourist')).h).toBe('tourist');
    }
  });

  it('adds nothing for a yes to an older text', () => {
    const state = agreed(NO_OVER_TIME, 'tourist');
    const old = { ...state, people: state.people.map((p) => ({ ...p, version: CONSENT_VERSION - 1 })) };
    expect(overTimeFields(old)).toEqual({});
    expect(overTimeFields(signedInAs(old, 'tourist'))).toEqual({});
  });

  it('off adds nothing and keeps the id so that it can be deleted', () => {
    const on = agreed(NO_OVER_TIME, 'tourist');
    const off = declined(on, 'tourist');
    expect(overTimeFields(off)).toEqual({});
    expect(off.signedIn).toBe('');
    expect(idOf(off)).toBe(idOf(on));
  });

  it('a deletion covers every handle, waits for the server for 30 days, and a new yes makes a new id', () => {
    const on = agreed(agreed(NO_OVER_TIME, 'tourist'), 'jiangly');
    const ids = [idOf(on), idOf(on, 'jiangly')];
    const waiting = askedToDelete(on, '2027-02-01');
    expect(waiting.toDelete).toEqual(ids.map((id) => ({ id, since: '2027-02-01' })));
    expect(waiting.people.map(({ answer, id }) => [answer, id])).toEqual([
      ['no', ''],
      ['no', ''],
    ]);
    expect(overTimeFields(waiting)).toEqual({});
    expect(idOf(agreed(waiting, 'tourist'))).not.toBe(ids[0]);
    expect(afterDeletes(waiting, [], '2027-03-03').toDelete).toHaveLength(2);
    expect(afterDeletes(waiting, [], '2027-03-04').toDelete).toHaveLength(0);
    expect(afterDeletes(waiting, ids, '2027-02-01').toDelete).toHaveLength(0);
  });
});

describe('isCardDue', () => {
  const TODAY = '2027-03-10';
  const facts = { installDay: '2027-03-03', activeDays: 5, noticeDays: ['2027-03-03'], overTime: NO_OVER_TIME };
  const isDue = (patch: Partial<typeof facts> = {}, usage: 'on' | 'off' | 'unset' = 'on', handle = 'tourist') =>
    isCardDue({ ...facts, ...patch }, usage, TODAY, handle);
  const shownTo = (handle: string, ...days: string[]): OverTime =>
    days.reduce((state, day) => cardShown(state, handle, day), NO_OVER_TIME);

  it('needs a yes to the counts, a handle, 5 active days and 7 days since the install', () => {
    expect(isDue()).toBe(true);
    expect(isDue({}, 'off')).toBe(false);
    expect(isDue({}, 'unset')).toBe(false);
    expect(isDue({}, 'on', '')).toBe(false);
    expect(isDue({ activeDays: 4 })).toBe(false);
    expect(isDue({ installDay: '2027-03-04' })).toBe(false);
    expect(isDue({ noticeDays: [TODAY] })).toBe(false);
  });

  it('never asks a handle again after its answer, and asks another handle for its own', () => {
    for (const overTime of [declined(NO_OVER_TIME, 'tourist'), agreed(NO_OVER_TIME, 'tourist')]) {
      expect(isDue({ overTime })).toBe(false);
      expect(isDue({ overTime }, 'on', 'jiangly')).toBe(true);
    }
  });

  it('asks again only when the text has a new version, and never after a no', () => {
    const withVersion = (answer: HandleAnswer['answer'], version: number): OverTime => {
      const state = agreed(NO_OVER_TIME, 'tourist');
      return { ...state, people: state.people.map((person) => ({ ...person, answer, version })) };
    };
    expect(isDue({ overTime: withVersion('yes', CONSENT_VERSION) })).toBe(false);
    expect(isDue({ overTime: withVersion('yes', CONSENT_VERSION - 1) })).toBe(true);
    expect(isDue({ overTime: withVersion('no', CONSENT_VERSION - 1) })).toBe(false);
  });

  it('shows an unanswered card once more after 30 days, then never', () => {
    expect(isDue({ overTime: shownTo('tourist', '2027-02-09') })).toBe(false);
    expect(isDue({ overTime: shownTo('tourist', '2027-02-08') })).toBe(true);
    expect(isDue({ overTime: shownTo('tourist', '2026-12-01', '2027-01-01') })).toBe(false);
  });

  it('asks every other handle of the browser once', () => {
    const overTime = cardShown(shownTo('tourist', '2026-12-01'), 'jiangly', '2027-01-01');
    expect(isDue({ overTime })).toBe(true);
    expect(isDue({ overTime }, 'on', 'jiangly')).toBe(false);
  });
});
