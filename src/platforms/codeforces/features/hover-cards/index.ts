import { sleep } from '@/core/async/sleep';
import { el } from '@/core/dom/create-element';
import type { ContentFeature } from '@/core/features/content-feature';
import { onExtensionGone } from '@/core/features/extension-context';
import type { ContestInfoById } from '@/platforms/codeforces/api/queries';
import { CodeforcesRests, restLeftMs } from '@/platforms/codeforces/request-pace';
import { currentHandle } from '@/platforms/codeforces/session';
import { DEFAULT_SETTINGS, getSettings, onSettingsChanged, type Settings } from '@/settings/settings';
import { count } from '@/telemetry/count';

import {
  loadContestCardData,
  loadContests,
  loadProblem,
  loadProblemCardData,
  loadUserCardData,
  type ProblemCardData,
  storedProblem,
} from './card-data';
import {
  cardHead,
  type CardParts,
  type Coming,
  comingLines,
  errorLine,
  fillContestCard,
  fillProblemCard,
} from './cards';
import { HoverIntent, OPEN_DELAY_MS } from './hover-intent';
import { type HoverTarget, hoverTargetOf } from './link-target';
import { type PagePerson, pagePerson } from './page-person';
import { photoBeside, showKnownPhoto, storedPhoto } from './person-photo';
import { type Box, CARD_GAP, placeCard, type Placement } from './placement';
import { fillUserCard } from './user-card';

const CARD_ID = 'oc-hovercard';
/**
 * Links that never get a card: Overclock's own palette, peek panel and cards, the site's menu bar, My practice, where
 * a link covers its whole row and the row shows the facts, and the cells of the contest grid, which have a tooltip.
 */
const SKIPPED_AREAS =
  '.oc-palette, .oc-sheet, .oc-note, .oc-practice, .oc-contest-grid__tracks, .oc-hovercard, .oc-bar-wrap, .oc-head, .menu-list-container, .second-level-menu, #header';
/**
 * A problem or contest card waits this long for its data before it opens with loading lines. The data is stored, so it
 * nearly always comes first, and a card that turns out to have nothing to say then never shows.
 */
const LOADING_CARD_AFTER_MS = 150;
/** How often a card that waits for Codeforces looks whether Codeforces refuses meanwhile. */
const LOOK_AT_REST_MS = 250;
/** Room for a card that can still grow, so its side fits what comes and never changes under the pointer. */
const HEIGHT_TO_COME = 230;
/** A problem of a past contest in the contest list: the result in its row stays readable beside the card. */
const CONTEST_LETTER = '.oc-contest-letters > .oc-mark';
/** A place that prints a handle with its card turned off, such as the profile hero on the same profile. */
const CARD_OFF = '[data-oc-card="off"]';
/**
 * Rows that already show a problem's name, rating, tags and solve count, or a contest's name, start and length.
 * A card on a link in them shows only the facts the row lacks, and stays closed when there are none.
 */
const FACT_ROWS = {
  problem: 'table.problems, table.standings th',
  contest: '.contests-table, table.standings th',
  user: null,
} as const;

/** True when `link` sits in a row that already shows the main facts of `target`. */
function isInFactRow(link: Element, target: HoverTarget): boolean {
  const rows = FACT_ROWS[target.kind];
  return rows !== null && link.closest(rows) !== null;
}

/** What the card stays clear of: the link, and for a letter of a contest the height of its row. */
function anchorOf(link: HTMLAnchorElement): Box {
  const box = link.getClientRects()[0] ?? link.getBoundingClientRect();
  const row = link.matches(CONTEST_LETTER) ? link.closest('tr')?.getBoundingClientRect() : undefined;
  return row ? { left: box.left, width: box.width, top: row.top, height: row.height } : box;
}

/** True when the settings give `kind` a card: user cards have their own setting. */
function cardKindOn(kind: HoverTarget['kind'], settings: Settings): boolean {
  return kind === 'user' ? settings.userCards : settings.hoverCards;
}

/** Hover cards on problem, contest and handle links anywhere on the site. */
export const hoverCards: ContentFeature = {
  name: 'hover-cards',
  topFrameOnly: true,
  matches: () => true,
  async start() {
    let settings: Settings = DEFAULT_SETTINGS;
    const cards = new HoverCards(() => settings);
    const apply = (next: Settings): void => {
      settings = next;
      cards.forgetTargets();
      if (next.hoverCards || next.userCards) cards.attach();
      else cards.detach();
    };
    onSettingsChanged(apply);
    onExtensionGone(() => {
      cards.detach();
    });
    apply(await getSettings());
  },
};

/** Codeforces refuses still. */
const NO_ANSWER = Symbol('no answer');
/** Codeforces answered, and has nothing. */
const NOTHING = Symbol('nothing');

class HoverCards {
  private attached = false;
  private card: HTMLElement | null = null;
  private openLink: HTMLAnchorElement | null = null;
  private describedBefore: string | null = null;
  private openToken = 0;
  private readonly hiddenTitles = new Map<Element, string>();
  private ticker: ReturnType<typeof setInterval> | undefined;
  private side: Placement['side'] | undefined;
  private isOnWayToCard = false;
  private loadingCard: ReturnType<typeof setTimeout> | undefined;
  private targets = new WeakMap<HTMLAnchorElement, HoverTarget | null>();
  private readonly finePointer = matchMedia('(pointer: fine)');
  private readonly intent = new HoverIntent<HTMLAnchorElement>({
    open: (link) => {
      this.open(link);
    },
    close: () => {
      this.close();
    },
    openDelayMs: () => {
      const token = getComputedStyle(document.documentElement).getPropertyValue('--oc-hovercard-delay').trim();
      const delay = parseFloat(token) * (token.endsWith('ms') ? 1 : 1000);
      return Number.isFinite(delay) ? delay : OPEN_DELAY_MS;
    },
  });

  constructor(private readonly settings: () => Settings) {}

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    document.addEventListener('pointerover', this.onPointerOver, { passive: true });
    document.addEventListener('pointerout', this.onPointerOut, { passive: true });
    document.addEventListener('focusin', this.onFocusIn, { passive: true });
  }

  /** Drops the remembered card kinds of links, after a setting that turns a kind on or off changed. */
  forgetTargets(): void {
    this.targets = new WeakMap();
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    this.intent.closeNow();
    document.removeEventListener('pointerover', this.onPointerOver);
    document.removeEventListener('pointerout', this.onPointerOut);
    document.removeEventListener('focusin', this.onFocusIn);
  }

  private targetOf(link: HTMLAnchorElement): HoverTarget | null {
    let target = this.targets.get(link);
    if (target !== undefined) return target;
    target = null;
    if (!link.closest(SKIPPED_AREAS)) {
      try {
        const url = new URL(link.href);
        if (url.origin === location.origin) target = hoverTargetOf(url, link.textContent.trim(), location.pathname);
        if (
          target &&
          (!cardKindOn(target.kind, this.settings()) || (target.kind === 'user' && link.closest(CARD_OFF)))
        ) {
          target = null;
        }
      } catch {
        target = null;
      }
    }
    this.targets.set(link, target);
    return target;
  }

  private linkAt(node: EventTarget | null): HTMLAnchorElement | null {
    if (!(node instanceof Element)) return null;
    const link = node.closest<HTMLAnchorElement>('a[href]');
    return link && this.targetOf(link) ? link : null;
  }

  private readonly onPointerOver = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse' || !this.finePointer.matches) return;
    if (this.card && event.target instanceof Node && this.card.contains(event.target)) {
      this.intent.enterCard();
      return;
    }
    const link = this.linkAt(event.target);
    if (link) this.intent.enterTarget(link);
  };

  private readonly onPointerOut = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    const to = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (this.card && event.target instanceof Node && this.card.contains(event.target)) {
      if (!to || !this.card.contains(to)) this.intent.leaveCard();
      return;
    }
    const link = this.linkAt(event.target);
    if (!link || (to && link.contains(to))) return;
    this.intent.leaveTarget();
  };

  /** Between a letter and its card lies the rest of the row. A pointer that crosses it keeps the card open. */
  private readonly onPointerMove = ({ clientX, clientY }: PointerEvent): void => {
    const { card, openLink } = this;
    if (!openLink || !card?.matches(':popover-open')) return;
    const from = openLink.getBoundingClientRect();
    const to = card.getBoundingClientRect();
    const isAcross = clientX >= Math.min(from.left, to.left) && clientX <= to.right;
    const isBetween =
      to.top >= from.bottom ? clientY >= from.bottom && clientY <= to.top : clientY <= from.top && clientY >= to.bottom;
    const wasOnWay = this.isOnWayToCard;
    this.isOnWayToCard = isAcross && isBetween;
    if (this.isOnWayToCard) this.intent.enterCard();
    else if (wasOnWay && !openLink.matches(':hover') && !card.matches(':hover')) this.intent.leaveCard();
  };

  private readonly onFocusIn = (event: FocusEvent): void => {
    if (this.card && event.target instanceof Node && this.card.contains(event.target)) {
      this.intent.enterCard();
      return;
    }
    const link = this.linkAt(event.target);
    if (link?.matches(':focus-visible')) this.intent.openNow(link);
    else if (this.intent.openTarget) this.intent.leaveTarget();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    if (this.card?.matches(':popover-open')) event.preventDefault();
    this.intent.closeNow();
  };

  private readonly onDismiss = (event: Event): void => {
    if (event.type === 'pointerdown' && this.card && event.target instanceof Node && this.card.contains(event.target)) {
      return;
    }
    this.intent.closeNow();
  };

  private ensureCard(): HTMLElement {
    if (this.card) return this.card;
    this.card = el('div', { class: 'oc oc-hovercard', id: CARD_ID, role: 'tooltip', popover: 'manual' });
    document.body.append(this.card);
    return this.card;
  }

  private open(link: HTMLAnchorElement): void {
    const target = this.targetOf(link);
    if (!target) return;
    const card = this.ensureCard();
    const token = ++this.openToken;
    const inFactRow = isInFactRow(link, target);
    const parts: CardParts = {
      head: cardHead(target, link.textContent.trim()),
      body: el('div', { class: 'oc-hovercard__body' }, comingLines('loading', target.kind)),
    };
    card.dataset.kind = target.kind;
    card.setAttribute('role', target.kind === 'user' ? 'dialog' : 'tooltip');
    card.setAttribute('aria-busy', 'true');
    card.classList.toggle('is-compact', inFactRow);
    card.replaceChildren(...(inFactRow ? [parts.body] : [parts.head, parts.body]));
    this.openLink = link;
    this.hideTitles(link);
    if (target.kind === 'user') {
      this.showPhotoAtHand(link, target.handle, parts);
      this.show();
      this.place();
    } else if (!inFactRow) {
      this.loadingCard = setTimeout(() => {
        this.show();
        this.place();
      }, LOADING_CARD_AFTER_MS);
    }
    this.side = undefined;
    if (link.matches(CONTEST_LETTER)) document.addEventListener('pointermove', this.onPointerMove, { passive: true });
    document.addEventListener('keydown', this.onKeyDown, { capture: true });
    document.addEventListener('pointerdown', this.onDismiss, { capture: true, passive: true });
    window.addEventListener('scroll', this.onDismiss, { capture: true, passive: true });
    void this.fill(target, parts, token, inFactRow);
  }

  private showPhotoAtHand(link: HTMLAnchorElement, handle: string, { head }: CardParts): void {
    const avatar = head.querySelector<HTMLElement>('[data-role="avatar"]');
    if (!avatar) return;
    const beside = photoBeside(link, handle);
    if (beside) {
      showKnownPhoto(avatar, beside);
      return;
    }
    storedPhoto(handle).then(
      (photo) => {
        if (photo) showKnownPhoto(avatar, photo);
      },
      () => undefined,
    );
  }

  /** The browser draws a title over the card, which says the same and more. They come back when the card closes. */
  private hideTitles(link: HTMLAnchorElement): void {
    this.restoreTitles();
    for (const part of [link, ...link.querySelectorAll('[title]')]) {
      const title = part.getAttribute('title');
      if (!title) continue;
      this.hiddenTitles.set(part, title);
      part.removeAttribute('title');
    }
  }

  private restoreTitles(): void {
    for (const [part, title] of this.hiddenTitles) if (!part.hasAttribute('title')) part.setAttribute('title', title);
    this.hiddenTitles.clear();
  }

  private show(): void {
    const { card, openLink } = this;
    if (!card || !openLink || card.matches(':popover-open')) return;
    card.showPopover({ source: openLink });
    count('card.open');
    this.describedBefore = openLink.getAttribute('aria-describedby');
    openLink.setAttribute('aria-describedby', CARD_ID);
  }

  private async fill(target: HoverTarget, parts: CardParts, token: number, inFactRow: boolean): Promise<void> {
    const handle = currentHandle();
    const pageOf = pagePerson(location.pathname, handle);
    let isShown: boolean;
    try {
      if (target.kind === 'problem') isShown = await this.fillProblem(target, parts, token, inFactRow, handle, pageOf);
      else if (target.kind === 'contest')
        isShown = await this.fillContest(target.contestId, parts, token, inFactRow, handle, pageOf);
      else {
        const user = await this.answerOf(
          () => loadUserCardData(target.handle),
          (coming) => {
            parts.body.replaceChildren(...comingLines(coming, 'user'));
          },
          token,
        );
        isShown = true;
        if (user === NOTHING) throw new Error('No user');
        if (token === this.openToken && user !== NO_ANSWER) fillUserCard(parts, user);
      }
    } catch {
      if (token !== this.openToken) return;
      isShown = target.kind === 'user';
      parts.body.replaceChildren(errorLine('Could not load details. Try again later.'));
    }
    if (token !== this.openToken) return;
    if (!isShown) {
      this.close();
      return;
    }
    this.present();
  }

  /** Shows the card as it is now, with nothing more on the way. */
  private present(): void {
    clearTimeout(this.loadingCard);
    this.card?.removeAttribute('aria-busy');
    this.show();
    this.place();
  }

  /** Fills the card with what is stored first, and with the rest when Codeforces answers. */
  private async fillProblem(
    { key, contestId, gym }: Extract<HoverTarget, { kind: 'problem' }>,
    parts: CardParts,
    token: number,
    inFactRow: boolean,
    handle: string,
    pageOf: PagePerson | null,
  ): Promise<boolean> {
    // Asked for in any case, so an old problemset is renewed. Both share one read of the storage.
    let asked: ReturnType<typeof loadProblem> | null = gym ? null : loadProblem(key);
    asked?.catch(() => undefined);
    const known = storedProblem(key);
    const data = await loadProblemCardData(key, contestId, handle, pageOf);
    const fill = (problem: ProblemCardData['problem'], coming: Coming): boolean =>
      token === this.openToken &&
      fillProblemCard(parts, key, { ...data, problem }, this.settings(), !!handle, inFactRow, coming);
    fill(undefined, 'loading');
    const stored = await known;
    // The problemset holds no problem of a gym.
    if (stored || gym) return fill(stored, null);
    const answer = await this.answerOf(
      () => {
        const first = asked;
        asked = null;
        return first ?? loadProblem(key);
      },
      (coming) => fill(undefined, coming),
      token,
    );
    if (answer === NO_ANSWER) return fill(undefined, 'resting');
    return fill(answer === NOTHING ? undefined : answer, null);
  }

  private async fillContest(
    contestId: number,
    parts: CardParts,
    token: number,
    inFactRow: boolean,
    handle: string,
    pageOf: PagePerson | null,
  ): Promise<boolean> {
    const data = await loadContestCardData(handle, pageOf);
    const fill = (contests: ContestInfoById | null, coming: Coming): boolean => {
      if (token !== this.openToken) return false;
      clearInterval(this.ticker);
      const filled = fillContestCard(parts, contestId, { ...data, contests }, inFactRow, coming);
      if (filled.tick) this.ticker = setInterval(filled.tick, 1000);
      return filled.shown;
    };
    const answer = await this.answerOf(
      loadContests,
      (coming) => {
        if (coming === 'resting') fill(data.contests, coming);
      },
      token,
    );
    if (answer === NO_ANSWER) return fill(data.contests, 'resting');
    return fill(answer === NOTHING ? data.contests : answer, null);
  }

  /**
   * What `ask` brings. While Codeforces refuses, `draw` replaces the grey lines and the card shows at once. When the
   * refusal ends with the card still open, it asks once more. `NO_ANSWER` when it refuses still.
   */
  private async answerOf<T>(
    ask: () => Promise<T>,
    draw: (coming: Coming) => void,
    token: number,
  ): Promise<T | typeof NO_ANSWER | typeof NOTHING> {
    const isOpen = (): boolean => token === this.openToken;
    let isResting = false;
    const look = (): void => {
      // It stays so until the answer: grey lines that come and go would move the card.
      if (isResting || !isOpen() || restLeftMs('api', 'view') === 0) return;
      isResting = true;
      draw('resting');
      if (!this.card?.classList.contains('is-compact')) this.present();
    };
    look();
    const looking = setInterval(look, LOOK_AT_REST_MS);
    try {
      for (let isFirst = true; ; isFirst = false) {
        try {
          return await ask();
        } catch (error) {
          if (!(error instanceof CodeforcesRests)) return NOTHING;
          look();
          if (!isFirst) return NO_ANSWER;
          while (isOpen() && restLeftMs('api', 'view') > 0) await sleep(LOOK_AT_REST_MS);
          if (!isOpen()) return NO_ANSWER;
        }
      }
    } finally {
      clearInterval(looking);
    }
  }

  private place(): void {
    const { card, openLink } = this;
    if (!card || !openLink) return;
    const size = { width: card.offsetWidth, height: card.offsetHeight };
    const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
    const anchor = anchorOf(openLink);
    if (openLink.matches(CONTEST_LETTER)) {
      const largest = { ...size, height: Math.max(size.height, HEIGHT_TO_COME) };
      this.side ??= placeCard(anchor, largest, viewport).side;
    }
    const placement = placeCard(anchor, size, viewport, CARD_GAP, this.side);
    card.style.left = `${String(placement.left)}px`;
    card.style.top = `${String(placement.top)}px`;
    card.dataset.side = placement.side === 'above' ? 'top' : 'bottom';
  }

  private close(): void {
    this.openToken++;
    this.restoreTitles();
    clearTimeout(this.loadingCard);
    clearInterval(this.ticker);
    this.ticker = undefined;
    this.isOnWayToCard = false;
    document.removeEventListener('pointermove', this.onPointerMove);
    document.removeEventListener('keydown', this.onKeyDown, { capture: true });
    document.removeEventListener('pointerdown', this.onDismiss, { capture: true });
    window.removeEventListener('scroll', this.onDismiss, { capture: true });
    const { card, openLink } = this;
    if (openLink && card?.matches(':popover-open')) {
      if (this.describedBefore === null) openLink.removeAttribute('aria-describedby');
      else openLink.setAttribute('aria-describedby', this.describedBefore);
    }
    this.openLink = null;
    if (card?.matches(':popover-open')) card.hidePopover();
  }
}
