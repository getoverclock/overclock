import type { UsageCounts } from './consent';
import { dayAfter } from './days';

/** What one Codeforces handle answered in this browser. A yes of one handle never covers another. */
export interface HandleAnswer {
  readonly handle: string;
  /** `none` while the card was shown and not answered. */
  readonly answer: 'yes' | 'no' | 'none';
  /** The `CONSENT_VERSION` the answer was given to; 0 without an answer. */
  readonly version: number;
  /** Random, made at each new yes and never used for another; kept until "Delete my data"; empty before. */
  readonly id: string;
  /** The server took a report with the handle after this yes. From then on reports carry only the id. */
  readonly delivered: boolean;
  /** Days the card was shown since the last answer. */
  readonly cardDays: readonly string[];
}

/**
 * Usage with a handle: only after a yes, the daily ping also carries a random id made for that handle, and the handle
 * itself until the server took it once. It stays in `storage.local`: consent, ids and handles belong to one browser, so
 * nothing syncs or backs them up.
 */
export interface OverTime {
  /** Every handle that was asked, in the order of the first question. A handle that was never asked is not stored. */
  readonly people: readonly HandleAnswer[];
  /** The signed-in handle while it shares; empty when another handle or nobody is signed in. */
  readonly signedIn: string;
  /** Ids of earlier yeses. Never sent again, kept only so that "Delete my data" can name them. */
  readonly pastIds: readonly string[];
  /** Ids the server still has to delete, each with the day of the request. */
  readonly toDelete: readonly { readonly id: string; readonly since: string }[];
}

export const NO_OVER_TIME: OverTime = { people: [], signedIn: '', pastIds: [], toDelete: [] };

/** Version of the text the person agrees to. A new text needs a new number here and on the server. */
export const CONSENT_VERSION = 1;
const HANDLE = /^[A-Za-z0-9_.-]{3,24}$/;

/** The fields a ping carries only after a yes. */
export interface OverTimeFields {
  readonly id?: string;
  readonly cv?: number;
  readonly h?: string;
}

const personOf = ({ people }: OverTime, handle: string): HandleAnswer | undefined =>
  people.find((person) => person.handle === handle);

/** Whether this person's yes covers the present text. Never while the question is switched off. */
export const isSharing = ({ answer, version, id }: HandleAnswer): boolean =>
  !!import.meta.env.OC_HANDLE_QUESTION && answer === 'yes' && version === CONSENT_VERSION && id !== '';

export function overTimeFields(state: OverTime): OverTimeFields {
  const person = personOf(state, state.signedIn);
  if (!person || !isSharing(person)) return {};
  return { id: person.id, cv: person.version, ...(person.delivered ? {} : { h: person.handle }) };
}

/** After the server took a ping: a handle in it does not travel again until the next yes. */
export const afterDelivery = (state: OverTime, { id, h }: OverTimeFields): OverTime => ({
  ...state,
  people: state.people.map((person) =>
    h !== undefined && person.handle === h && person.id === id ? { ...person, delivered: true } : person,
  ),
});

/** Notes who is signed in, but only a handle that shares: no other handle is stored. */
export function signedInAs(state: OverTime, handle: string): OverTime {
  const person = personOf(state, handle);
  return { ...state, signedIn: person && isSharing(person) ? handle : '' };
}

function changePerson(state: OverTime, handle: string, change: (person: HandleAnswer) => HandleAnswer): OverTime {
  const known = personOf(state, handle);
  const next = change(known ?? { handle, answer: 'none', version: 0, id: '', delivered: false, cardDays: [] });
  return {
    ...state,
    people: known ? state.people.map((person) => (person === known ? next : person)) : [...state.people, next],
  };
}

/**
 * After the yes of the person signed in as `handle`. A yes without a handle covers nobody. The server keeps the first
 * handle of an id for good, so an id belongs to one yes: a new yes gets a new one.
 */
export function agreed(state: OverTime, handle: string): OverTime {
  if (!import.meta.env.OC_HANDLE_QUESTION || !HANDLE.test(handle)) return state;
  const known = personOf(state, handle);
  if (known && isSharing(known)) return { ...state, signedIn: handle };
  const next = changePerson(state, handle, (person) => ({
    ...person,
    answer: 'yes',
    version: CONSENT_VERSION,
    id: crypto.randomUUID(),
    delivered: false,
    cardDays: [],
  }));
  return { ...next, signedIn: handle, pastIds: known?.id ? [...state.pastIds, known.id] : state.pastIds };
}

/**
 * After a no of `handle`, or of everyone who shares when `handle` is empty: a switch in the popup, which knows no page.
 * The ids stay, so that the data can still be deleted.
 */
export function declined(state: OverTime, handle = ''): OverTime {
  const handles = handle ? [handle] : state.people.filter(({ answer }) => answer === 'yes').map((p) => p.handle);
  const next = handles.reduce(
    (sum, name) =>
      changePerson(sum, name, (person) => ({ ...person, answer: 'no', version: CONSENT_VERSION, cardDays: [] })),
    state,
  );
  return handles.includes(state.signedIn) ? { ...next, signedIn: '' } : next;
}

/** After the card was in front of `handle` on `today`. */
export const cardShown = (state: OverTime, handle: string, today: string): OverTime =>
  changePerson(state, handle, (person) =>
    person.cardDays.at(-1) === today ? person : { ...person, cardDays: [...person.cardDays, today] },
  );

/** After "Delete my data": every handle of this browser stops sharing at once and the ids wait for the server. */
export function askedToDelete(state: OverTime, today: string): OverTime {
  const ids = [...state.people.map(({ id }) => id), ...state.pastIds].filter((id) => id !== '');
  const off = declined(state);
  return {
    ...off,
    people: off.people.map((person) => ({ ...person, id: '', delivered: false })),
    pastIds: [],
    toDelete: [...state.toDelete, ...ids.map((id) => ({ id, since: today }))],
  };
}

const DAYS_TO_RETRY = 30;

/** After a round of delete requests: drops the ids the server confirmed and the ones it did not take for 30 days. */
export const afterDeletes = (state: OverTime, deleted: readonly string[], today: string): OverTime => ({
  ...state,
  toDelete: state.toDelete.filter(({ id, since }) => !deleted.includes(id) && today <= dayAfter(since, DAYS_TO_RETRY)),
});

const MIN_ACTIVE_DAYS = 5;
const MIN_INSTALL_DAYS = 7;
const DAYS_BETWEEN_CARDS = 30;
/** The first handle of a browser sees an unanswered card twice, every other handle once. */
const MAX_CARDS = 2;

/** What the card's rule reads from the stored state. */
interface CardFacts {
  readonly installDay: string;
  readonly activeDays: number;
  readonly noticeDays: readonly string[];
  readonly overTime: OverTime;
}

/** Whether `handle` still has to be asked: never after a no, and after a yes only when the text has a new version. */
function isOpenQuestion({ people }: OverTime, handle: string, today: string): boolean {
  const person = people.find((known) => known.handle === handle);
  if (!person) return true;
  if (person.answer === 'no' || (person.answer === 'yes' && person.version >= CONSENT_VERSION)) return false;
  const lastShown = person.cardDays.at(-1);
  return (
    person.cardDays.length < (person === people[0] ? MAX_CARDS : 1) &&
    (lastShown === undefined || today >= dayAfter(lastShown, DAYS_BETWEEN_CARDS))
  );
}

/** Whether the card is due for `handle`: a yes to the counts, some weeks of use and no answer of this handle yet. */
export function isCardDue(
  { installDay, activeDays, noticeDays, overTime }: CardFacts,
  usage: UsageCounts,
  today: string,
  handle: string,
): boolean {
  return (
    !!import.meta.env.OC_HANDLE_QUESTION &&
    usage === 'on' &&
    HANDLE.test(handle) &&
    activeDays >= MIN_ACTIVE_DAYS &&
    today >= dayAfter(installDay, MIN_INSTALL_DAYS) &&
    !noticeDays.includes(today) &&
    isOpenQuestion(overTime, handle, today)
  );
}
