/*
 * What the style gate (tools/lab/bar-style.ts) reads inside the page. It is added to every page before the page's own
 * scripts and puts its functions on `window.__ocBar`. Each function returns measured values or a list of failures; a
 * failure names the element and the value. The decisions about what to press and hover are in bar-style.ts.
 */
window.__ocBar = (() => {
  const bar = () => document.querySelector('header.oc-bar');
  const px = (value) => Number.parseFloat(value) || 0;
  const round = (value) => Math.round(value * 10) / 10;
  const isShown = (el) => {
    if (!el) return false;
    const box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };
  const nameOf = (el) =>
    el.dataset.label || el.getAttribute('aria-label')?.split('.', 1)[0] || el.className?.baseVal || el.className;
  const token = (name) => getComputedStyle(bar()).getPropertyValue(name).trim();

  /** The controls of the bar in their order: the home slot, the tabs, More and the tools. */
  const controls = () => {
    const tools = '.oc-tools > :not(.oc-tools__bell), .oc-tools__bell > .oc-tools__bell-link';
    return [...bar().querySelectorAll(`:scope > .oc-home, .oc-nav > .oc-nav__item, ${tools}`)]
      .filter(isShown)
      .map((el) => ({
        el,
        name: nameOf(el),
        kind: el.matches('.oc-home') ? 'home' : el.matches('.oc-nav__item') ? 'tab' : 'tool',
      }));
  };

  /** What a person sees of a control: its text and its pictures, not the room around them. */
  const drawn = (el) => {
    const boxes = [...el.querySelectorAll('svg, img, .oc-nav__icon, .oc-account__avatar')]
      .filter(isShown)
      .map((part) => part.getBoundingClientRect());
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.data.trim() || !isShown(node.parentElement)) continue;
      // The label of an icon tab is a box of 1 px, kept for screen readers.
      if (node.parentElement.closest('.oc-nav__label')?.offsetWidth <= 1) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      boxes.push(...[...range.getClientRects()].filter((box) => box.width > 1));
    }
    if (boxes.length === 0) boxes.push(el.getBoundingClientRect());
    return {
      left: Math.min(...boxes.map((box) => box.left)),
      right: Math.max(...boxes.map((box) => box.right)),
      top: Math.min(...boxes.map((box) => box.top)),
      bottom: Math.max(...boxes.map((box) => box.bottom)),
    };
  };

  /** The baseline of the first tab that shows its label; null in a bar of icons. */
  const labelBaseline = () => {
    const labels = [...bar().querySelectorAll('.oc-nav__item .oc-nav__label')];
    const label = labels.find((el) => el.offsetWidth > 1 && isShown(el));
    if (!label) return null;
    const foot = document.createElement('span');
    foot.style.cssText = 'display:inline-block;width:0;height:0';
    // In the grid of the label the foot would stand in a row of its own.
    label.style.setProperty('display', 'block', 'important');
    label.append(foot);
    const { bottom } = foot.getBoundingClientRect();
    foot.remove();
    label.style.removeProperty('display');
    return bottom;
  };

  /** The home mark is there, inside the bar, and its word stands on the line of the tabs. */
  const homeMark = () => {
    const mark = bar().querySelector('.oc-home > .oc-home-mark');
    if (!mark || !isShown(mark)) return ['the bar has no home mark'];
    const fails = [];
    const name = `the home mark ${mark.dataset.ocHomeMark}`;
    const box = bar().getBoundingClientRect();
    const ink = drawn(mark);
    if (ink.top < box.top || ink.bottom > box.bottom)
      fails.push(`${name} reaches from ${round(ink.top - box.top)} to ${round(ink.bottom - box.top)} px of the bar`);
    const word = [...mark.querySelectorAll('svg[data-bb]')].find(isShown);
    if (!word) return fails;
    const at = word.getBoundingClientRect();
    const line = labelBaseline();
    const off = line === null ? 0 : at.top + at.height * Number(word.dataset.bb) - line;
    if (Math.abs(off) > 1) fails.push(`${name} stands ${round(off)} px off the baseline of the tabs (limit 1)`);
    // The page column can start on half a pixel. Then only crisp edges keep the steps of the letters equal.
    const isCrisp = getComputedStyle(word).shapeRendering === 'crispedges';
    if (mark.dataset.ocHomeMark === 'pixel' && !(isCrisp && Math.abs(at.top - Math.round(at.top)) < 0.01))
      fails.push(`${name} starts ${at.top} px from the top${isCrisp ? '' : ', with soft edges'}`);
    return fails;
  };

  const geometry = ({ minHit }) => {
    const fails = homeMark();
    const box = bar().getBoundingClientRect();
    const middle = box.top + box.height / 2;
    const list = controls();
    const seen = list.map((control) => ({
      ...control,
      box: control.el.getBoundingClientRect(),
      ink: drawn(control.el),
    }));
    const off = (what, value, limit) => {
      if (Math.abs(value) > limit) fails.push(`${what} is ${round(value)} px off the centre line (limit ${limit})`);
    };

    for (const { el, name, kind, box: at } of seen) {
      off(name, at.top + at.height / 2 - middle, 0.5);
      const above = at.top - box.top;
      const below = box.bottom - at.bottom;
      if (Math.abs(above - below) > 1) fails.push(`${name} has ${round(above)} px above and ${round(below)} px below`);
      // A word stands on the line of the tabs, not on the centre line: see `homeMark`.
      const icons = kind === 'home' ? [] : [...el.querySelectorAll('svg, .oc-nav__icon, .oc-account__avatar')];
      for (const icon of icons.filter(isShown)) {
        const part = icon.getBoundingClientRect();
        off(`the icon of ${name}`, part.top + part.height / 2 - middle, 0.5);
      }
      // The capitals of a line stand about 0.3 px above the middle of its line box, so 1 px holds for the label too.
      for (const label of [...el.querySelectorAll('.oc-nav__label, .oc-jump__label')].filter(isShown)) {
        const part = label.getBoundingClientRect();
        if (part.width > 1) off(`the label of ${name}`, part.top + part.height / 2 - middle, 1);
      }
      if (kind !== 'home' && (at.height < minHit - 0.5 || at.width < minHit - 0.5))
        fails.push(`${name} can be hit in ${round(at.width)}x${round(at.height)} px (at least ${minHit})`);
      if (at.left < box.left - 0.5 || at.right > box.right + 0.5)
        fails.push(
          `${name} reaches from ${round(at.left)} to ${round(at.right)}, outside the bar (${round(box.left)} to ${round(box.right)})`,
        );
    }

    seen.forEach((one, index) => {
      for (const other of seen.slice(index + 1)) {
        const [a, b] = [one, other].map((part) => ({
          left: Math.min(part.box.left, part.ink.left),
          right: Math.max(part.box.right, part.ink.right),
        }));
        const shared = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        if (shared > 0.5) fails.push(`${one.name} and ${other.name} share ${round(shared)} px`);
      }
    });

    const tools = seen.filter(({ kind }) => kind === 'tool');
    const gaps = tools.slice(1).map((tool, index) => tool.box.left - tools[index].box.right);
    if (gaps.length > 0 && Math.max(...gaps) - Math.min(...gaps) > 0.5)
      fails.push(`the gaps between the tools are ${gaps.map(round).join(', ')} px`);

    const inset = {
      left: Math.min(...seen.map(({ ink }) => ink.left)) - box.left,
      right: box.right - Math.max(...seen.map(({ ink }) => ink.right)),
    };
    // A guest's last control is a text link, whose field ends at the padding, not its text.
    const guest = seen.at(-1)?.el.matches('.oc-bar__link');
    if (!guest && Math.abs(inset.left - inset.right) > 1)
      fails.push(
        `the bar's content starts ${round(inset.left)} px from its left edge and ends ${round(inset.right)} px from its right edge`,
      );

    // The site's column is the inside of the page's frame, the same on every page, and the bar stands on both its edges.
    // My practice covers the page, so its own frame counts there.
    const view = inner('.oc-practice__page');
    const column = view ?? inner('#body');
    if (column && innerWidth >= 720) {
      if (!view) fails.push(...headFails(column));
      const inside = { left: box.left + inset.left, right: box.right - inset.right };
      if (token('--oc-nav-place') === 'hug') {
        const shift = (box.left + box.right - column.left - column.right) / 2;
        if (Math.abs(shift) > 0.5) fails.push(`the bar is ${round(shift)} px off the middle of the site's column`);
      } else {
        for (const side of ['left', 'right']) {
          const edge = Math.min(Math.abs(box[side] - column[side]), Math.abs(inside[side] - column[side]));
          if (edge > 0.5)
            fails.push(
              `the ${side} edge of the bar (${round(box[side])}) and of its content (${round(inside[side])}) miss the site's column (${round(column[side])}) by ${round(edge)} px`,
            );
        }
      }
    }
    return { fails, height: box.height, tabs: seen.filter(({ kind }) => kind === 'tab').map(({ name }) => name) };
  };

  /** The edges of an element without its padding, or null when it is not drawn or clipped away, for screen readers only. */
  const inner = (selector) => {
    const node = document.querySelector(selector);
    if (!node || !isShown(node)) return null;
    const box = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    if (style.clipPath === 'inset(50%)') return null;
    return { left: box.left + px(style.paddingLeft), right: box.right - px(style.paddingRight) };
  };

  /**
   * The head row stands on the edges of the site's column. Only a page of posts in one column (no aside, or a window
   * under 1000 px) has a narrower frame, which its head and its posts share and which is centred in the column (D194).
   */
  const headFails = (column) => {
    const head = inner('.oc-head');
    if (!head) return [];
    const edges = ({ left, right }) => `${round(left)} to ${round(right)}`;
    const isSame = (a, b) => Math.abs(a.left - b.left) <= 0.5 && Math.abs(a.right - b.right) <= 0.5;
    if (isSame(head, column)) return [];
    const mayBeNarrow =
      document.querySelector('#body[data-oc-posts]') !== null &&
      (innerWidth < 1000 || document.querySelector('#body[data-oc-aside-empty]') !== null);
    if (!mayBeNarrow) return [`the head row (${edges(head)}) misses the edges of the site's column (${edges(column)})`];
    const fails = [];
    const shift = (head.left + head.right - column.left - column.right) / 2;
    if (head.left < column.left - 0.5 || head.right > column.right + 0.5)
      fails.push(`the frame of the posts (${edges(head)}) reaches out of the site's column (${edges(column)})`);
    if (Math.abs(shift) > 0.5)
      fails.push(`the frame of the posts is ${round(shift)} px off the middle of the site's column`);
    const posts = inner('#pageContent');
    if (!posts || !isSame(head, posts))
      fails.push(
        `the head row (${edges(head)}) and the posts (${posts ? edges(posts) : 'not drawn'}) have different edges`,
      );
    return fails;
  };

  /** How far the mark is from the current tab, or from More while the current tab is inside it. */
  const marker = () => {
    const tab = [...bar().querySelectorAll('.oc-nav__item:is([aria-current="page"], [data-current])')].find(isShown);
    const mark = bar().querySelector('.oc-nav__marker');
    if (!tab || !mark) return { fails: ['no tab is marked as the current one'], tab: null };
    const [a, b] = [tab.getBoundingClientRect(), mark.getBoundingClientRect()];
    const off = Math.max(Math.abs(a.left - b.left), Math.abs(a.right - b.right));
    const fails = off > 0.5 ? [`the mark is ${round(off)} px off the current tab ${nameOf(tab)}`] : [];
    const moving = getComputedStyle(mark)
      .transitionDuration.split(',')
      .some((time) => px(time) > 0);
    if (moving)
      fails.push('the mark has a transition of its own, so it lags behind its tab when the row is measured again');
    return { fails, tab: nameOf(tab), inMore: tab.matches('.oc-nav__more') };
  };

  /** Where to take the pixels of the current tab from, and how its label is set apart from the others. */
  const currentTab = () => {
    const current = [...bar().querySelectorAll('.oc-nav__item:is([aria-current="page"], [data-current])')].find(
      isShown,
    );
    if (!current) return null;
    const at = current.getBoundingClientRect();
    const box = bar().getBoundingClientRect();
    const other = [...bar().querySelectorAll('.oc-nav__item:not([aria-current="page"], [data-current])')].find(isShown);
    const words = (tab) => tab.querySelector('.oc-nav__label') ?? tab;
    const mark = bar().querySelector('.oc-nav__marker');
    const line = getComputedStyle(mark, '::after');
    const shape = getComputedStyle(mark, '::before');
    const place = mark.getBoundingClientRect();
    const neighbour = other?.getBoundingClientRect();
    return {
      name: nameOf(current),
      box: { left: at.left, right: at.right, top: place.top + px(shape.top), bottom: place.bottom - px(shape.bottom) },
      // A thumb with a shadow is a thing on the bar, whatever its colour; a flat mark in the page's colour is a hole.
      isRaised: /rgba?\((?!0, 0, 0, 0\))|oklab|oklch|color\(/.test(shape.boxShadow),
      color: getComputedStyle(words(current)).color,
      weight: Number(getComputedStyle(words(current)).fontWeight),
      otherWeight: other ? Number(getComputedStyle(words(other)).fontWeight) : 0,
      line: { height: px(line.height), color: line.backgroundColor },
      hasText: isShown(words(current)) && words(current).getBoundingClientRect().width > 1,
      other: neighbour ? { x: neighbour.left + neighbour.width / 2, y: neighbour.top + neighbour.height / 2 } : null,
    };
  };

  /** The colour that a CSS colour paints, as [r, g, b]. */
  const rgb = (color) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  };

  /** The field of the control `index` as it is now: under the pointer, or at rest. */
  const field = (index) => {
    const { el, name, kind } = controls()[index];
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return {
      name,
      kind,
      current: el.matches('[aria-current="page"], [data-current]'),
      isField: el.matches('.oc-jump') && token('--oc-jump-mode') !== 'icon' && box.width > box.height + 1,
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
      fill: style.backgroundColor,
      lit: Number(getComputedStyle(bar().querySelector('.oc-nav__glow')).opacity) > 0.5,
      height: round(box.height),
      radius: style.borderRadius,
    };
  };

  /** The focus ring of the control `index`, which must have the keyboard focus. */
  const ring = (index) => {
    const { el, name, kind } = controls()[index];
    el.focus();
    const style = getComputedStyle(el);
    return {
      name,
      kind,
      focused: document.activeElement === el,
      ring: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
      offset: style.outlineOffset,
    };
  };

  const openLayers = () => [...document.querySelectorAll('.oc-bar .oc-barmenu:popover-open')];

  /** The open layer of the bar: its place under the bar, its body and one of its rows. */
  const layer = () => {
    const open = openLayers();
    if (open.length !== 1) return { count: open.length };
    const [node] = open;
    const box = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const rows = '.oc-barmenu__item, .oc-tabs-row, .bell-details__recent-link a';
    const row = [...node.querySelectorAll(rows)].find(isShown);
    const rowStyle = row ? getComputedStyle(row) : null;
    const native = [...node.querySelectorAll('.bell-details__recent-link a')]
      .filter(
        (link) =>
          getComputedStyle(link).textDecorationLine !== 'none' || getComputedStyle(link).color === 'rgb(0, 0, 204)',
      )
      .map((link) => `${link.textContent.trim()} is ${getComputedStyle(link).color}`);
    return {
      count: 1,
      gap: round(box.top - bar().getBoundingClientRect().bottom),
      inWindow: box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
      right: round(box.right),
      bottom: round(box.bottom),
      radius: style.borderRadius,
      padding: style.padding,
      shadow: style.boxShadow,
      fill: style.backgroundColor,
      rowHeight: row ? round(row.getBoundingClientRect().height) : null,
      rowRadius: rowStyle?.borderRadius ?? null,
      native,
      text: node.textContent,
    };
  };

  /** The ring of the row that has the focus inside the open layer. */
  const rowRing = () => {
    const row = document.activeElement;
    const style = getComputedStyle(row);
    return {
      name: row.textContent.trim().slice(0, 30),
      ring: `${style.outlineStyle} ${style.outlineWidth}`,
      offset: style.outlineOffset,
      radius: style.borderRadius,
    };
  };

  /** Everything of the account a person or a screen reader can get from the bar and its menu. */
  const accountText = () => {
    const button = bar().querySelector('.oc-account');
    const menu = button?.nextElementSibling?.matches('.oc-barmenu') ? button.nextElementSibling : null;
    const read = (node) =>
      node
        ? [node, ...node.querySelectorAll('*')]
            .flatMap((el) => ['title', 'aria-label', 'data-label', 'alt'].map((name) => el.getAttribute(name)))
            .concat(node.textContent)
            .filter(Boolean)
            .join(' | ')
        : '';
    return {
      button: read(button),
      menu: read(menu?.querySelector('.oc-barmenu__head')),
      rank: button ? button.style.getPropertyValue('--rank') : '',
      rating: button?.querySelector('.oc-account__rating')?.textContent ?? '',
      initial: button?.querySelector('.oc-account__avatar')?.textContent ?? '',
      image: button?.querySelector('.oc-account__avatar img') !== null,
    };
  };

  /** Pictures that are not square stay inside their ring, in the bar and in the head of its menu. */
  const accountPictures = async () => {
    const fails = [];
    for (const [width, height] of [
      [60, 180],
      [180, 60],
    ]) {
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      canvas.getContext('2d').fillRect(0, 0, width, height);
      for (const holder of document.querySelectorAll('.oc-account__avatar')) {
        const picture = Object.assign(new Image(), { src: canvas.toDataURL(), alt: '' });
        await picture.decode();
        const before = [...holder.childNodes];
        holder.replaceChildren(picture);
        const menu = holder.closest('.oc-barmenu');
        const wasHidden = menu?.hidden;
        if (menu) menu.hidden = false;
        const [ring, box] = [holder.getBoundingClientRect(), picture.getBoundingClientRect()];
        if (menu) menu.hidden = wasHidden;
        holder.replaceChildren(...before);
        const name = `the picture of ${width} by ${height} px in ${holder.className}`;
        if (!ring.width) fails.push(`${name} is not drawn`);
        else if (['left', 'top', 'right', 'bottom'].some((side) => Math.abs(ring[side] - box[side]) > 0.5))
          fails.push(
            `${name} is ${round(box.width)} by ${round(box.height)} px, its ring ${round(ring.width)} by ${round(ring.height)}`,
          );
      }
    }
    return fails;
  };

  /** The home slot and the tools a bar shows, for the page's bar and for a card of the picker. */
  const parts = (root) => ({
    home: ['full', 'short'].filter((form) => isShown(root.querySelector(`.oc-home-mark__${form}`))),
    tools: ['.oc-jump', '.oc-bar__icon-button', '.oc-tools__bell-link', '.oc-account'].filter((part) =>
      isShown(root.querySelector(part)),
    ),
  });

  const picker = (style) => {
    const card = document.querySelector(`[data-bar-style="${style}"]`)?.closest('.oc-bar-card');
    const preview = card?.querySelector('header.oc-bar');
    const panel = document.querySelector('.oc-settings-panel');
    if (!card || !preview || !panel) return null;
    const cardBox = card.getBoundingClientRect();
    const columns = getComputedStyle(card.parentElement).gridTemplateColumns.split(' ').length;
    const mark = preview.querySelector('.oc-nav__marker').getBoundingClientRect();
    const tab = [...preview.querySelectorAll('.oc-nav__item:is([aria-current="page"], [data-current])')]
      .find(isShown)
      ?.getBoundingClientRect();
    const box = preview.getBoundingClientRect();
    return {
      panelTop: panel.getBoundingClientRect().top,
      barBottom: bar().getBoundingClientRect().bottom,
      columns,
      note: card.querySelector('.oc-bar-card__note')?.textContent ?? '',
      preview: parts(preview),
      fill: [getComputedStyle(preview).backgroundColor, getComputedStyle(bar()).backgroundColor],
      markOff: tab ? round(Math.max(Math.abs(mark.left - tab.left), Math.abs(mark.right - tab.right))) : null,
      cut: box.left < cardBox.left - 0.5 || box.right > cardBox.right + 0.5,
      height: round(box.height / (preview.currentCSSZoom ?? 1)),
    };
  };

  return {
    ready: () => Boolean(bar()),
    vertical: () => getComputedStyle(bar()).flexDirection.startsWith('column'),
    count: () => controls().length,
    hasPointerLight: () => Number(token('--oc-nav-glow-opacity')) > 0,
    height: () => bar().getBoundingClientRect().height,
    barBox: () => {
      const { left, right, top, bottom } = bar().getBoundingClientRect();
      const nav = [...bar().querySelectorAll('.oc-nav__item')].filter(isShown).at(-1)?.getBoundingClientRect();
      const tools = bar().querySelector('.oc-tools').getBoundingClientRect();
      return { left, right, top, bottom, free: [nav?.right ?? left, tools.left] };
    },
    /** Points where an open list or panel of the page and the bar share the window, and what covers it there. */
    popoverOnBar: (selector) => {
      const open = [...document.querySelectorAll(selector)].find(isShown);
      if (!open) return { points: 0, covered: 0, by: '', top: 0 };
      const own = open.getBoundingClientRect();
      const box = bar().getBoundingClientRect();
      // 6 px in, because the bar rightly shows beside the round corners of the list.
      const left = Math.max(own.left, box.left) + 6;
      const right = Math.min(own.right, box.right) - 6;
      const top = Math.max(own.top, box.top) + 6;
      const bottom = Math.min(own.bottom, box.bottom) - 6;
      let points = 0;
      let covered = 0;
      let by = '';
      for (let x = left; x <= right; x += 8)
        for (let y = top; y <= bottom; y += 6) {
          points++;
          const hit = document.elementFromPoint(x, y);
          if (!hit || open.contains(hit)) continue;
          covered++;
          by ||= nameOf(hit) || hit.className || hit.localName;
        }
      return { points, covered, by, top: own.top - box.top };
    },
    page: () => rgb(getComputedStyle(document.body).backgroundColor),
    barParts: () => parts(bar()),
    style: () => token('--oc-bar-style'),
    guest: () => ({
      links: [...bar().querySelectorAll('.oc-bar__link')].map((link) => link.textContent),
      language: controls().filter(({ el }) => /language/i.test(nameOf(el))).length,
      languageInMore: openLayers().some((open) => /Русский/.test(open.textContent)),
    }),
    openCount: () => openLayers().length,
    focusIsOn: (selector) => document.activeElement?.matches(selector) ?? false,
    focused: () => nameOf(document.activeElement),
    geometry,
    homeMark,
    marker,
    currentTab,
    rgb,
    field,
    ring,
    layer,
    rowRing,
    accountPictures,
    accountText,
    picker,
  };
})();
