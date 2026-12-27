/** Pointer rest on a link before its card opens. */
export const OPEN_DELAY_MS = 350;
/** Time after the pointer leaves both the link and the card before the card closes. */
export const CLOSE_DELAY_MS = 150;

interface HoverIntentOptions<T> {
  readonly open: (target: T) => void;
  readonly close: () => void;
  /** Pointer rest before the card opens, read at each entry because a look can set it after the page starts. */
  readonly openDelayMs?: () => number;
  readonly closeDelayMs?: number;
}

/**
 * The open and close timing of one card for a set of targets. Entering a target opens its card after the open
 * delay, keyboard focus opens it at once; leaving the target and the card closes it after the close delay; entering
 * the card keeps it open.
 */
export class HoverIntent<T> {
  private current: T | null = null;
  private pending: T | null = null;
  private openTimer: ReturnType<typeof setTimeout> | undefined;
  private closeTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly closeDelayMs: number;

  constructor(private readonly options: HoverIntentOptions<T>) {
    this.closeDelayMs = options.closeDelayMs ?? CLOSE_DELAY_MS;
  }

  /** The target whose card is open. */
  get openTarget(): T | null {
    return this.current;
  }

  /** The pointer came to rest on `target`. */
  enterTarget(target: T): void {
    this.cancelClose();
    if (target === this.current) {
      this.cancelOpen();
      return;
    }
    if (target === this.pending) return;
    this.cancelOpen();
    this.pending = target;
    this.openTimer = setTimeout(() => {
      this.openNow(target);
    }, this.options.openDelayMs?.() ?? OPEN_DELAY_MS);
  }

  /** Opens the card of `target` with no delay, for keyboard focus on a link. */
  openNow(target: T): void {
    this.cancelClose();
    this.cancelOpen();
    if (target === this.current) return;
    if (this.current !== null) this.options.close();
    this.current = target;
    this.options.open(target);
  }

  /** The pointer or focus left the target it was on. */
  leaveTarget(): void {
    this.cancelOpen();
    if (this.current !== null) this.scheduleClose();
  }

  /** The pointer moved into the open card. */
  enterCard(): void {
    this.cancelClose();
  }

  /** The pointer left the open card. */
  leaveCard(): void {
    if (this.current !== null) this.scheduleClose();
  }

  /** Closes at once and drops any pending open, for Escape, scrolling and presses. */
  closeNow(): void {
    this.cancelOpen();
    this.cancelClose();
    if (this.current === null) return;
    this.current = null;
    this.options.close();
  }

  private scheduleClose(): void {
    if (this.closeTimer !== undefined) return;
    this.closeTimer = setTimeout(() => {
      this.closeTimer = undefined;
      this.closeNow();
    }, this.closeDelayMs);
  }

  private cancelOpen(): void {
    clearTimeout(this.openTimer);
    this.openTimer = undefined;
    this.pending = null;
  }

  private cancelClose(): void {
    clearTimeout(this.closeTimer);
    this.closeTimer = undefined;
  }
}
