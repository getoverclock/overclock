import { StateEffect, StateField } from '@codemirror/state';
import { type EditorView, WidgetType } from '@codemirror/view';

import { el } from '@/core/dom/create-element';
import { siteLabel, videoTime, type YouTubeVideo } from '@/core/format/web-links';

import { type EditorIcon, ICONS, strokeIcon } from './stroke-icon';

/** What a card says about a link that the page knows more about than its address. */
export interface LinkFacts {
  readonly icon: EditorIcon;
  /** A short code before the name, such as `1932C`. */
  readonly code?: string;
  readonly name: string;
  /** What stands after the name: a word, or an element built anew for each card. */
  readonly after?: string | (() => HTMLElement);
  /** Changes when `after` would draw something else. */
  readonly afterKey?: string;
}

/** The facts of an address, or null when only the address itself is known. */
export type DescribeLink = (href: string) => LinkFacts | null;

/** The addresses whose video plays in this editor. */
export const playVideo = StateEffect.define<string>();
export const stopVideos = StateEffect.define();
export const playingVideos = StateField.define<ReadonlySet<string>>({
  create: () => new Set(),
  update(playing, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(playVideo)) playing = new Set([...playing, effect.value]);
      else if (effect.is(stopVideos) && playing.size) playing = new Set();
    }
    return playing;
  },
});

/** Link facts or the size of the previews changed, so every card is drawn again. */
export const redrawLinks = StateEffect.define();

function linkFacts(href: string, describe: DescribeLink): LinkFacts {
  const known = describe(href);
  if (known) return known;
  const { site, page } = siteLabel(href);
  return page ? { icon: 'link', name: page, after: site } : { icon: 'link', name: site };
}

/** A link drawn by its name: a chip inside a line, or a row when it stands alone on its line. */
export class LinkWidget extends WidgetType {
  private readonly facts: LinkFacts;

  constructor(
    private readonly href: string,
    /** The words the person gave the link, or ''. */
    private readonly words: string,
    private readonly alone: boolean,
    describe: DescribeLink,
  ) {
    super();
    this.facts = linkFacts(href, describe);
  }

  override eq(other: LinkWidget): boolean {
    return (
      other.href === this.href &&
      other.words === this.words &&
      other.alone === this.alone &&
      other.facts.code === this.facts.code &&
      other.facts.name === this.facts.name &&
      other.facts.afterKey === this.facts.afterKey
    );
  }

  override toDOM(): HTMLElement {
    const { icon, code, name, after } = this.facts;
    return el(
      'span',
      {
        class: this.alone ? 'cm-md-card' : 'cm-md-chip',
        role: 'link',
        title: this.href,
        'data-oc-href': this.href,
      },
      [
        strokeIcon(ICONS[icon], this.alone ? 16 : 14),
        code ? el('span', { class: 'cm-md-card-code' }, code) : null,
        el('span', { class: 'cm-md-card-name' }, this.words || name),
        after ? el('span', { class: 'cm-md-card-after' }, typeof after === 'string' ? after : after()) : null,
      ],
    );
  }

  override ignoreEvent(event: Event): boolean {
    return event.type !== 'mousedown' && event.type !== 'click';
  }
}

/**
 * A YouTube link alone on its line. `row` asks YouTube for nothing; `card` loads the picture; `player` is the only
 * frame a note ever makes. Every address is built from the checked id, never from the note's text.
 */
export class VideoWidget extends WidgetType {
  constructor(
    private readonly href: string,
    private readonly video: YouTubeVideo,
    private readonly words: string,
    private readonly shows: 'row' | 'card' | 'player',
  ) {
    super();
  }

  override eq(other: VideoWidget): boolean {
    return other.href === this.href && other.words === this.words && other.shows === this.shows;
  }

  override toDOM(view: EditorView): HTMLElement {
    const { id, start } = this.video;
    const name = this.words || 'YouTube video';
    const from = start ? videoTime(start) : '';
    const spokenName = `Play ${name}${from ? ` from ${from}` : ''}`;
    const play = (event: Event): void => {
      event.preventDefault();
      view.dispatch({ effects: playVideo.of(this.href) });
    };
    // Keeps the caret where it was.
    const keepCaret = (event: Event): void => {
      event.preventDefault();
    };
    if (this.shows === 'row')
      return el(
        'button',
        {
          class: 'cm-md-card cm-md-video-row',
          type: 'button',
          title: spokenName,
          onmousedown: keepCaret,
          onclick: play,
        },
        [
          strokeIcon(ICONS.video, 16),
          el('span', { class: 'cm-md-card-name' }, name),
          el('span', { class: 'cm-md-card-after' }, from ? `from ${from}` : 'Play'),
        ],
      );
    const screen =
      this.shows === 'player'
        ? el('iframe', {
            class: 'cm-md-video-screen',
            src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1${start ? `&start=${start.toString()}` : ''}`,
            title: name,
            // YouTube's player runs its own scripts on its own origin, and needs nothing else.
            sandbox: 'allow-scripts allow-same-origin',
            allow: 'autoplay; fullscreen',
            // YouTube refuses to play for a page that sends no referrer; this sends the site and no path.
            referrerpolicy: 'strict-origin-when-cross-origin',
            loading: 'lazy',
          })
        : el(
            'button',
            {
              class: 'cm-md-video-screen',
              type: 'button',
              'aria-label': spokenName,
              onmousedown: keepCaret,
              onclick: play,
            },
            [
              el('img', {
                src: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
                alt: '',
                loading: 'lazy',
                decoding: 'async',
                referrerpolicy: 'no-referrer',
                draggable: 'false',
                // Without a picture the dark box and its play button stay.
                onerror: (event) => {
                  (event.target as HTMLElement).remove();
                },
              }),
              el('span', { class: 'cm-md-video-play' }, strokeIcon(ICONS.play, 24)),
              from ? el('span', { class: 'cm-md-video-time' }, from) : null,
            ],
          );
    return el('span', { class: `cm-md-video${this.shows === 'player' ? ' cm-md-video-playing' : ''}` }, [
      screen,
      el('span', { class: 'cm-md-video-foot', role: 'link', title: this.href, 'data-oc-href': this.href }, [
        el('span', { class: 'cm-md-card-name' }, this.words || 'Video'),
        el('span', { class: 'cm-md-card-after' }, 'YouTube'),
        strokeIcon(ICONS.open, 14),
      ]),
    ]);
  }

  override ignoreEvent(event: Event): boolean {
    return event.type !== 'mousedown' && event.type !== 'click';
  }
}
