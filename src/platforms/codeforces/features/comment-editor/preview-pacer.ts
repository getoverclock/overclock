/** The shortest time between two preview requests of one editor. */
export const PREVIEW_GAP_MS = 3000;

/**
 * Decides when the native Preview is pressed: never two requests at once, and never two within
 * {@link PREVIEW_GAP_MS}. A wish that comes too early waits and is met once, with the text of that moment.
 */
export class PreviewPacer {
  #isRunning = false;
  #isWanted = false;
  #lastAt = -Infinity;
  #timer = 0;

  constructor(private readonly press: () => void) {}

  refreshNow(): void {
    this.#schedule(0);
  }

  /** Waits until nothing asked for a refresh for `pauseMs`. */
  refreshAfterPause(pauseMs: number): void {
    this.#schedule(pauseMs);
  }

  /** The answer came, or was given up. */
  settled(): void {
    this.#isRunning = false;
    if (this.#isWanted) this.#schedule(0);
  }

  stop(): void {
    clearTimeout(this.#timer);
    this.#isWanted = false;
  }

  #schedule(waitMs: number): void {
    clearTimeout(this.#timer);
    this.#isWanted = true;
    if (this.#isRunning) return;
    const wait = Math.max(waitMs, this.#lastAt + PREVIEW_GAP_MS - Date.now());
    if (wait > 0) this.#timer = window.setTimeout(this.#run, wait);
    else this.#run();
  }

  readonly #run = (): void => {
    this.#isWanted = false;
    this.#isRunning = true;
    this.#lastAt = Date.now();
    this.press();
  };
}
