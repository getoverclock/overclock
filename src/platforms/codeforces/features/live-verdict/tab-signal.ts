import { isLooking, SEEN_AFTER_MS, SIGNAL_COLORS, signalColor, type TabSignal, titlePrefix } from './verdict-signals';

type ResultSignal = Extract<TabSignal, { kind: 'result' }>;

export interface TabSignalOptions {
  /** True while this tab is visible and its window has focus. */
  readonly attention?: () => { visible: boolean; focused: boolean };
  /** Returns the icon for a signal as a data URL, or `null` to leave the icon alone. */
  readonly drawIcon?: (signal: TabSignal) => Promise<string | null>;
  /** Called once the user looked at the tab for {@link SEEN_AFTER_MS} after the latest result. */
  readonly onSeen?: () => void;
}

const ICON_SIZE = 32;

function pageAttention(): { visible: boolean; focused: boolean } {
  return { visible: document.visibilityState === 'visible', focused: document.hasFocus() };
}

let baseIcon: Promise<HTMLImageElement | null> | undefined;

/** The site's own 32 pixel icon, loaded once; `null` when it cannot be drawn on a canvas. */
function loadBaseIcon(href: string | undefined): Promise<HTMLImageElement | null> {
  baseIcon ??= new Promise((resolve) => {
    if (!href) {
      resolve(null);
      return;
    }
    const image = new Image();
    image.onload = () => {
      resolve(image);
    };
    image.onerror = () => {
      resolve(null);
    };
    image.src = href;
  });
  return baseIcon;
}

/** Draws the site icon with a status dot in its corner, or only the dot when the site icon is not available. */
async function drawSignalIcon(signal: TabSignal, baseHref: string | undefined): Promise<string | null> {
  const base = await loadBaseIcon(baseHref);
  const canvas = document.createElement('canvas');
  canvas.width = ICON_SIZE;
  canvas.height = ICON_SIZE;
  const context = canvas.getContext('2d');
  if (!context) return null;
  let center = ICON_SIZE / 2;
  let radius = 12;
  if (base) {
    context.drawImage(base, 0, 0, ICON_SIZE, ICON_SIZE);
    center = ICON_SIZE - 9;
    radius = 8;
  }
  context.beginPath();
  context.arc(center, center, radius + 2, 0, Math.PI * 2);
  context.fillStyle = SIGNAL_COLORS.mark;
  context.fill();
  context.beginPath();
  context.arc(center, center, radius, 0, Math.PI * 2);
  context.fillStyle = signalColor(signal);
  context.fill();
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/**
 * Shows the judging state of this tab's problem in the tab title and icon, holds a result until the user looked
 * at the tab for a few seconds, and then restores the site's own title and icon exactly.
 */
export class TabSignalController {
  private judging: TabSignal | null = null;
  private held: ResultSignal | null = null;
  /** The site's title without our prefix. */
  private siteTitle: string | null = null;
  /** The title this controller set last. */
  private ownTitle: string | null = null;
  /** Site icon links and their original `href` attribute, while ours replaces them. */
  private savedIcons: (readonly [HTMLLinkElement, string | null])[] | null = null;
  private ownIcon: HTMLLinkElement | null = null;
  private iconRound = 0;
  private lookTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly observer: MutationObserver;
  private readonly attention: () => { visible: boolean; focused: boolean };
  private readonly drawIcon: (signal: TabSignal) => Promise<string | null>;

  constructor(private readonly options: TabSignalOptions = {}) {
    this.attention = options.attention ?? pageAttention;
    this.drawIcon =
      options.drawIcon ??
      ((signal) =>
        drawSignalIcon(
          signal,
          (document.querySelector<HTMLLinkElement>('link[rel~="icon"][sizes="32x32"]') ?? this.siteIconLinks()[0])
            ?.href,
        ));
    this.observer = new MutationObserver(() => {
      this.syncTitle();
    });
  }

  /** The signal shown now: judging wins over a held result. */
  get signal(): TabSignal | null {
    return this.judging ?? this.held;
  }

  /** Sets the judging state of this tab's problem; `null` when nothing of it is judging. */
  setJudging(signal: TabSignal | null): void {
    if (JSON.stringify(signal) === JSON.stringify(this.judging)) return;
    this.judging = signal;
    this.render();
  }

  /** Shows a result of this tab's problem until the user has looked at the tab. */
  showResult(signal: ResultSignal): void {
    this.held = signal;
    this.render();
    this.restartLookTimer();
  }

  /** Starts counting the time the user looks at the tab again, after a new result anywhere. */
  restartLookTimer(): void {
    clearTimeout(this.lookTimer);
    this.lookTimer = undefined;
    this.attentionChanged();
  }

  /** Call on visibility and focus changes. */
  attentionChanged(): void {
    if (!isLooking(this.attention())) {
      clearTimeout(this.lookTimer);
      this.lookTimer = undefined;
      return;
    }
    this.lookTimer ??= setTimeout(() => {
      this.lookTimer = undefined;
      if (!isLooking(this.attention())) return;
      if (this.held) {
        this.held = null;
        this.render();
      }
      this.options.onSeen?.();
    }, SEEN_AFTER_MS);
  }

  /** Restores the site's title and icon and stops watching. */
  stop(): void {
    clearTimeout(this.lookTimer);
    this.judging = null;
    this.held = null;
    this.render();
  }

  private siteIconLinks(): HTMLLinkElement[] {
    return [...document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')].filter((link) => link !== this.ownIcon);
  }

  /** Keeps a title change made by the site as the new site title, and puts the prefix back on it. */
  private syncTitle(): void {
    if (document.title === this.ownTitle) return;
    this.siteTitle = document.title;
    this.ownTitle = null;
    if (this.signal) this.render();
  }

  private render(): void {
    const signal = this.signal;
    if (!signal) {
      this.observer.disconnect();
      if (this.siteTitle !== null && document.title === this.ownTitle) document.title = this.siteTitle;
      this.siteTitle = null;
      this.ownTitle = null;
      this.restoreIcon();
      return;
    }
    if (this.siteTitle === null) {
      this.siteTitle = document.title;
      this.observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    }
    this.ownTitle = `${titlePrefix(signal)} · ${this.siteTitle}`;
    if (document.title !== this.ownTitle) document.title = this.ownTitle;
    void this.showIcon(signal);
  }

  private async showIcon(signal: TabSignal): Promise<void> {
    const round = ++this.iconRound;
    const url = await this.drawIcon(signal);
    if (round !== this.iconRound || !url || !this.signal) return;
    if (!this.savedIcons) {
      const links = this.siteIconLinks();
      this.savedIcons = links.map((link) => [link, link.getAttribute('href')] as const);
      if (!links.length) {
        this.ownIcon = document.createElement('link');
        this.ownIcon.rel = 'icon';
        document.head.append(this.ownIcon);
      }
    }
    for (const [link] of this.savedIcons) link.href = url;
    if (this.ownIcon) this.ownIcon.href = url;
  }

  private restoreIcon(): void {
    this.iconRound++;
    for (const [link, href] of this.savedIcons ?? []) {
      if (href === null) link.removeAttribute('href');
      else link.setAttribute('href', href);
    }
    this.savedIcons = null;
    this.ownIcon?.remove();
    this.ownIcon = null;
  }
}
