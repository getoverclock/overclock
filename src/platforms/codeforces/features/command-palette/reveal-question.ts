import type { Settings } from '@/settings/settings';

import type { PaletteItem } from './palette-list';

/**
 * What the palette asks before a command shows ratings or tags the user hid. The owner's rule: a hidden rating stays
 * hidden unless the user asks twice. The first row keeps it hidden, so pressing Enter twice shows nothing.
 */
export interface RevealQuestion {
  readonly question: string;
  readonly keep: string;
  readonly reveal: string;
}

/** A question on screen, with the action its second row runs. */
export interface AskedQuestion extends RevealQuestion {
  readonly run: () => void;
}

const HOW_MUCH_SHOWS: Readonly<Record<Settings['ratingDisplay'], number>> = { hidden: 0, color: 1, shown: 2 };

/**
 * The question to ask before `patch` is saved, or undefined when the change shows nothing that is hidden now.
 * `ratingsHeld` is true while a virtual contest hides ratings that are saved as shown.
 */
export function revealQuestion(
  settings: Pick<Settings, 'ratingDisplay' | 'hideTags' | 'revealAfterSolve'>,
  patch: Partial<Settings>,
  ratingsHeld = false,
): RevealQuestion | undefined {
  const { ratingDisplay } = patch;
  if (ratingDisplay && HOW_MUCH_SHOWS[ratingDisplay] > HOW_MUCH_SHOWS[settings.ratingDisplay]) {
    const numbers = ratingDisplay === 'shown';
    return {
      question: numbers ? 'Show the rating of every problem?' : 'Show the level of every problem?',
      keep: settings.ratingDisplay === 'color' ? 'Keep only the colours' : 'Keep ratings hidden',
      reveal: numbers ? 'Show ratings' : 'Show the colours',
    };
  }
  if (patch.hideRatingsInVirtual === false && ratingsHeld) {
    return {
      question: 'Show ratings during your virtual contest?',
      keep: 'Keep ratings hidden',
      reveal: 'Show ratings',
    };
  }
  if (patch.hideTags === false && settings.hideTags)
    return { question: 'Show the tags of every problem?', keep: 'Keep tags hidden', reveal: 'Show tags' };
  const hidesSomething = settings.ratingDisplay !== 'shown' || settings.hideTags;
  if (patch.revealAfterSolve && !settings.revealAfterSolve && hidesSomething) {
    return {
      question: 'Show ratings and tags of the problems you solved?',
      keep: 'Keep them hidden',
      reveal: 'Show them after a solve',
    };
  }
  return undefined;
}

/** The two rows of a question. */
export function questionItems({ question, keep, reveal, run }: AskedQuestion): PaletteItem[] {
  return [
    { kind: question, title: keep, sub: '', run: () => undefined },
    { kind: question, title: reveal, sub: '', run },
  ];
}
