import { el } from '@/core/dom/create-element';
import { dayAndClock } from '@/core/format/time';
import { formatExactTime, readCodeforcesTime } from '@/platforms/codeforces/skin/adapters/codeforces-time';

import { type TalkMessage, wholeMessage } from './conversation';

export type Side = 'own' | 'other';

/** One message as the window draws it. */
export interface Bubble {
  readonly message: TalkMessage;
  readonly side: Side;
  /** The box with the words: our copy of the whole message, or the site's own box. */
  readonly box: HTMLElement;
  readonly isCopy: boolean;
  readonly date: Date | null;
  readonly isFirstOfDay: boolean;
  /** Where the message stands among those that one person wrote one after another on one day. */
  readonly isFirst: boolean;
  readonly isLast: boolean;
}

/** The title is in the zone of Codeforces only until the site's script has moved it into the reader's. */
function instantOf(time: HTMLElement): Date | null {
  const read = time.querySelector<HTMLElement>('[data-oc-time]')?.dataset.ocTime;
  return read ? new Date(read) : readCodeforcesTime(time.title, document);
}

export function bubblesOf(messages: readonly TalkMessage[], own: string): Bubble[] {
  const read = messages.map((message) => {
    const time = message.head.querySelector<HTMLElement>('.format-humantime');
    const date = time && instantOf(time);
    return { message, date, day: date?.toDateString() ?? '' };
  });
  return read.map(({ message, date, day }, at) => {
    const before = read[at - 1];
    const after = read[at + 1];
    const copy = wholeMessage(message);
    return {
      message,
      side: message.handle.toLowerCase() === own.toLowerCase() ? 'own' : 'other',
      box: copy ?? message.short,
      isCopy: copy !== null,
      date,
      isFirstOfDay: day !== '' && before?.day !== day,
      isFirst: before?.message.handle !== message.handle || before.day !== day,
      isLast: after?.message.handle !== message.handle || after.day !== day,
    };
  });
}

/** "Fri, Jun 12" over the first message of a day. */
export function dayLine(date: Date): HTMLElement {
  const { day, year } = dayAndClock(date, new Date());
  return el('p', { class: 'oc-talk-window__day' }, year ? `${day}, ${year}` : day);
}

export function clockOf(date: Date): HTMLElement {
  const { clock } = dayAndClock(date, new Date());
  return el(
    'time',
    { class: 'oc-talk-window__time', datetime: date.toISOString(), title: formatExactTime(date) },
    clock,
  );
}
