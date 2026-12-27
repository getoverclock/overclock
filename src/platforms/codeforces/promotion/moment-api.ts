import type { Promotion } from './rank-record';

export interface MomentOptions {
  readonly promotion: Promotion;
  readonly handle: string;
  readonly isReplay: boolean;
  /** The person has another rating by now, so the moment does not say "now". */
  readonly isPast: boolean;
  readonly startsWithSound: boolean;
  /** 0 to 1, from the settings. */
  readonly soundVolume: number;
  /** The person turned the sound on or off. */
  onSoundChange(withSound: boolean): void;
  /**
   * Opens the share window over the moment, as a modal dialog of its own, and resolves when it is closed. Missing in a
   * build without that window: the moment then has no Share button.
   */
  readonly share?: () => Promise<void>;
  /** The moment is gone and the page is as it was. */
  onClose(): void;
}

/** What `src/entrypoints/rank-up.ts` leaves on the window of the content scripts, once it is loaded. */
export interface RankUpScript {
  /** Loads the symbols, and gives the function that opens the moment over the page. */
  prepare(options: MomentOptions): Promise<() => void>;
  /** Fills `host` with the cut button that plays the moment again. */
  drawReplayButton(host: HTMLElement, promotion: Promotion, onPlay: () => void): void;
}

declare global {
  interface Window {
    ocRankUp?: RankUpScript;
  }
}
