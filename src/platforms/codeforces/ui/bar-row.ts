/** Tabs give way in this order: 3 goes into More first, then 2, then 1b. 1 stays longest. */
const OVERFLOW_ORDER = ['3', '2', '1b', '1'] as const;

/**
 * Which row tabs move into More so the row fits in `room`: lowest priority first, and the rightmost first within one
 * priority. More takes its place at the end of the row once a tab moves, or from the start when `moreShown`.
 */
export function tabsThatMoveIntoMore(
  tabs: readonly { readonly priority: string; readonly width: number }[],
  room: number,
  gap: number,
  moreWidth: number,
  moreShown: boolean,
): Set<number> {
  const moved = new Set<number>();
  const rowWidth = (): number => {
    const widths = tabs.filter((_, index) => !moved.has(index)).map((tab) => tab.width);
    if (moreShown || moved.size > 0) widths.push(moreWidth);
    return widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(widths.length - 1, 0);
  };
  for (const priority of OVERFLOW_ORDER) {
    for (let index = tabs.length - 1; index >= 0; index--) {
      if (tabs[index]?.priority !== priority) continue;
      if (rowWidth() <= room + 0.5) return moved;
      moved.add(index);
    }
  }
  return moved;
}

/** The measured sizes of one bar, in px. */
export interface RowSizes {
  /** From the left edge of the navigation to the left edge of the tools. */
  readonly navToTools: number;
  /** The width inside the bar's padding. */
  readonly barInner: number;
  /** The most the inside of the bar can take: the wrap's inner width without the bar's own padding. */
  readonly widest: number;
  readonly home: number;
  readonly tools: number;
  /** The gap between the parts of the bar. */
  readonly gap: number;
  /** The navigation's own padding, left and right together. */
  readonly navPadding: number;
}

/** The width the tabs may take, by the style's `--oc-nav-place`. */
export function rowRoom(place: string, sizes: RowSizes): number {
  const { gap, home, tools, navPadding } = sizes;
  if (place === 'center') return sizes.barInner - 2 * Math.max(home, tools) - 2 * gap - navPadding;
  // The bar is as wide as its content here, so its own width says nothing about the room it could have.
  if (place === 'hug') return sizes.widest - home - tools - (home > 0 ? 2 : 1) * gap - navPadding;
  return sizes.navToTools - gap - navPadding;
}

const px = (value: string): number => Number.parseFloat(value) || 0;

export interface TabRowParts {
  readonly wrap: HTMLElement;
  readonly bar: HTMLElement;
  /** What stands before the tabs: the home link and, in the full build, the logo. One of them shows at most. */
  readonly home: readonly HTMLElement[];
  readonly nav: HTMLElement;
  readonly marker: HTMLElement;
  readonly more: HTMLElement;
  readonly moreLabel: HTMLElement;
  readonly tools: HTMLElement;
}

/** Where the mark lies along the row, in px. */
interface MarkPlace {
  readonly offset: number;
  readonly size: number;
}

/** The two parts a skin draws the mark with. */
const MARK_PARTS = ['::before', '::after'] as const;

/** The steps of the way of a part. Between two of them its size is off by less than 0.5% for tabs up to twice as wide. */
const PART_STEPS = 8;

/**
 * The keyframes that undo what the scale of the mark does to one of its parts. While the mark goes from `from` to `to`
 * px, the part goes from `partFrom` to `partTo`: a part of a fixed size keeps it, and a light that reaches 26 px past
 * its tab does so on the whole way.
 */
export function partKeyframes(
  from: number,
  to: number,
  partFrom: number,
  partTo: number,
  axis: 'X' | 'Y',
): { transform: string }[] {
  return Array.from({ length: PART_STEPS + 1 }, (_, step) => {
    const done = step / PART_STEPS;
    const mark = (from + (to - from) * done) / to;
    const part = (partFrom + (partTo - partFrom) * done) / partTo;
    return { transform: `scale${axis}(${String(part / mark)})` };
  });
}

/**
 * Places the mark and lets it travel. The mark gets its new place and width once, and animations of `transform` alone
 * start it and its two parts from where they were seen last: the browser then draws the whole way without layout or
 * script, also while the page is busy leaving. The skin gives the time and the curve (kit/nav.css).
 */
function markMover(
  nav: HTMLElement,
  marker: HTMLElement,
): (to: MarkPlace | null, vertical: boolean, glide: boolean) => void {
  let at: MarkPlace | null = null;
  let moving: Animation | null = null;
  let movingParts: Animation[] = [];

  /** The size of each part along the row, in px, without the scale of a move; 0 for one that the skin does not draw. */
  const partSizes = (vertical: boolean): number[] =>
    MARK_PARTS.map((part) => {
      const { width, height } = getComputedStyle(marker, part);
      return px(vertical ? height : width);
    });

  /** The size of each part as it is seen now, on its way or at rest. */
  const seenPartSizes = (vertical: boolean): number[] => {
    const sizes = partSizes(vertical);
    if (moving?.playState !== 'running') return sizes;
    const scaleOf = (transform: string): number => {
      const way = new DOMMatrixReadOnly(transform);
      return vertical ? way.d : way.a;
    };
    const ofMark = scaleOf(getComputedStyle(marker).transform);
    return sizes.map((size, index) => size * ofMark * scaleOf(getComputedStyle(marker, MARK_PARTS[index]).transform));
  };

  /** Where the mark is seen now, on its way or at rest. */
  const seen = (vertical: boolean): MarkPlace | null => {
    if (!at || moving?.playState !== 'running') return at;
    const way = new DOMMatrixReadOnly(getComputedStyle(marker).transform);
    return {
      offset: at.offset + (vertical ? way.f : way.e),
      size: at.size * (vertical ? way.d : way.a),
    };
  };

  return (to, vertical, glide) => {
    const isSamePlace = to?.offset === at?.offset && to?.size === at?.size;
    if (isSamePlace && marker.hidden === !to) return;
    const from = seen(vertical);
    const partsFrom = from && (glide || moving?.playState === 'running') ? seenPartSizes(vertical) : [];
    // A row measured again on the way (More takes the name of a tab) bends the way and keeps the time it ends.
    const gone = !glide && moving?.playState === 'running' ? Number(moving.currentTime) : 0;
    const travels = glide || gone > 0;
    for (const animation of [moving, ...movingParts]) animation?.cancel();
    moving = null;
    movingParts = [];
    at = to;
    marker.hidden = !to;
    if (!to) return;
    // A vertical navigation lights the item's row, not its column.
    nav.style.setProperty('--oc-nav-x', vertical ? '0px' : `${String(to.offset)}px`);
    nav.style.setProperty('--oc-nav-w', vertical ? '100%' : `${String(to.size)}px`);
    nav.style.setProperty('--oc-nav-y', vertical ? `${String(to.offset)}px` : '0px');
    nav.style.setProperty('--oc-nav-h', vertical ? `${String(to.size)}px` : '100%');
    if (!travels) return;
    const { animationDuration, animationTimingFunction: easing } = getComputedStyle(marker);
    const duration = Number.parseFloat(animationDuration) * 1000 - gone;
    if (!(duration > 0)) return;
    const axis = vertical ? 'Y' : 'X';
    const start = from && {
      transform: `translate${axis}(${String(from.offset - to.offset)}px) scale${axis}(${String(from.size / to.size)})`,
    };
    moving = marker.animate(start ? [start, { transform: 'none' }] : [{ opacity: 0 }, { opacity: 1 }], {
      duration,
      easing,
    });
    if (!from) return;
    // This is the last write of the row's callback, so the layout it asks for is the one the frame needs anyway.
    movingParts = partSizes(vertical).flatMap((size, index) => {
      const sizeFrom = partsFrom[index] ?? 0;
      const pseudoElement = MARK_PARTS[index];
      if (size === 0 || sizeFrom === 0 || !pseudoElement) return [];
      return marker.animate(partKeyframes(from.size, to.size, sizeFrom, size, axis), {
        duration,
        easing,
        pseudoElement,
      });
    });
  };
}

/**
 * Moves the tabs that do not fit into More, marks the current tab, follows the pointer with the light and keeps all
 * three right when sizes change. It works for every top bar style: a style says what it wants through
 * `--oc-nav-fit`, `--oc-nav-place` and the direction of the row. Sizes are read only in the ResizeObserver callback,
 * where layout is already done, and everything is read before anything is written. Returns a function that measures
 * the row again, for a changed set of tabs or another style; with `glide` the mark travels to where it belongs now.
 */
export function runTabRow(parts: TabRowParts): (glide?: boolean) => void {
  const { wrap, bar, home, nav, marker, more, moreLabel, tools } = parts;
  const moveMark = markMover(nav, marker);
  let glows = false;
  let glides = false;

  const place = (): void => {
    const isGlide = glides;
    glides = false;
    // The mark is on its way to the tab under the pointer, which would stand in two lights.
    if (isGlide && nav.dataset.hover) nav.dataset.hover = 'current';
    const navStyle = getComputedStyle(nav);
    const barStyle = getComputedStyle(bar);
    const wrapStyle = getComputedStyle(wrap);
    const vertical = navStyle.flexDirection.startsWith('column');
    const fit = vertical ? 'none' : navStyle.getPropertyValue('--oc-nav-fit').trim();
    const mode = navStyle.getPropertyValue('--oc-nav-place').trim();
    const gap = px(vertical ? navStyle.rowGap : navStyle.columnGap);
    const lead = px(vertical ? navStyle.paddingTop : navStyle.paddingLeft);
    const all = [...nav.querySelectorAll<HTMLElement>('a.oc-nav__item:not([data-in-more])')];
    // Rects are in window pixels and styles in the bar's own; the two differ in the zoomed bar of the picker.
    const zoom = (nav as Partial<HTMLElement>).currentCSSZoom ?? 1; // Chrome 128; before it the two did not differ.
    const rect = (part: HTMLElement): { left: number; width: number; height: number } => {
      const box = part.getBoundingClientRect();
      return { left: box.left / zoom, width: box.width / zoom, height: box.height / zoom };
    };
    const boxes = all.map(rect);
    // A tab without a box is drawn elsewhere: the Home tab while the house alone stands before the row.
    const tabs = all.filter((_, index) => (boxes[index]?.width ?? 0) > 0);
    const sizes = boxes.filter((box) => box.width > 0);
    const moreSize = rect(more);
    const moreShown = nav.querySelector('a.oc-nav__item[data-in-more]') !== null;
    const barPadding = px(barStyle.paddingLeft) + px(barStyle.paddingRight);
    const toolsBox = rect(tools);
    const room = rowRoom(mode, {
      navToTools: toolsBox.left - rect(nav).left,
      barInner: bar.clientWidth - barPadding,
      widest: wrap.clientWidth - px(wrapStyle.paddingLeft) - px(wrapStyle.paddingRight) - barPadding,
      home: home.reduce((width, part) => Math.max(width, rect(part).width), 0),
      tools: toolsBox.width,
      gap: px(barStyle.columnGap),
      navPadding: px(navStyle.paddingLeft) + px(navStyle.paddingRight),
    });
    glows = px(navStyle.getPropertyValue('--oc-nav-glow-opacity')) > 0;

    let moved = new Set<number>();
    if (fit === 'menu') moved = new Set(tabs.keys());
    else if (fit !== 'none') {
      moved = tabsThatMoveIntoMore(
        tabs.map((tab, index) => ({ priority: tab.dataset.pri ?? '2', width: sizes[index]?.width ?? 0 })),
        room,
        gap,
        moreSize.width,
        moreShown,
      );
    }
    for (const tab of all) tab.toggleAttribute('data-overflow', moved.has(tabs.indexOf(tab)));
    nav.toggleAttribute('data-crowded', moved.size > 0);
    nav.toggleAttribute('data-fitted', true);

    const current = nav.querySelector<HTMLElement>('.oc-nav__item[aria-current="page"]');
    const index = current ? tabs.indexOf(current) : -1;
    const hidden = current !== null && (current.hasAttribute('data-in-more') || moved.has(index)) ? current : null;
    more.toggleAttribute('data-current', hidden !== null);
    // On a page whose tab lives in More, the More button carries that tab's name and icon.
    const label = hidden?.dataset.label ?? 'More';
    if (more.dataset.label !== label) {
      more.dataset.label = label;
      moreLabel.dataset.label = label;
      moreLabel.textContent = label;
    }
    if (hidden?.dataset.key) more.dataset.key = hidden.dataset.key;
    else delete more.dataset.key;

    if (!hidden && index === -1) {
      moveMark(null, vertical, isGlide);
      return;
    }
    const length = (size: { width: number; height: number } | undefined): number =>
      (vertical ? size?.height : size?.width) ?? 0;
    const offset = sizes.reduce(
      (sum, size, at) => (!moved.has(at) && (hidden || at < index) ? sum + length(size) + gap : sum),
      lead,
    );
    const size = length(hidden ? moreSize : sizes[index]);
    moveMark({ offset, size }, vertical, isGlide);
  };

  nav.addEventListener('pointermove', (event) => {
    if (!glows) return;
    const target = event.target as Element;
    if (target.closest('.oc-barmenu')) {
      delete nav.dataset.hover;
      return;
    }
    nav.style.setProperty('--oc-nav-mx', `${String(Math.round(event.clientX - nav.getBoundingClientRect().left))}px`);
    nav.dataset.hover = target.closest('.oc-nav__item[aria-current="page"], .oc-nav__more[data-current]')
      ? 'current'
      : 'item';
  });
  nav.addEventListener('pointerleave', () => {
    delete nav.dataset.hover;
    delete nav.dataset.pressed;
  });
  nav.addEventListener('pointerdown', (event) => {
    if (glows && (event.target as Element).closest('.oc-nav__item')) nav.dataset.pressed = '';
  });
  nav.addEventListener('pointerup', () => {
    delete nav.dataset.pressed;
  });

  const observer = new ResizeObserver(place);
  // The bar itself is left out: a bar as wide as its content changes with every move, which would notify in a loop.
  const measure = (glide = false): void => {
    glides ||= glide;
    observer.disconnect();
    for (const part of [wrap, ...home, tools, more, ...nav.querySelectorAll('a.oc-nav__item')]) observer.observe(part);
  };
  measure();
  return measure;
}
