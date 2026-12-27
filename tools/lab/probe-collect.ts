/** One rendered element (or pseudo-element) and the color values that matter for it. */
export interface ProbeElement {
  /** Structural path, the same in two loads of the same page. */
  readonly k: string;
  /** Readable selector for reports. */
  readonly s: string;
  /** The Codeforces or Overclock component the element sits in. */
  readonly c: string;
  /** 1 when the element belongs to Overclock's own markup. */
  readonly o: 0 | 1;
  /** Property name (with a `::pseudo` prefix for pseudo-elements) to computed value. */
  readonly v: Record<string, string>;
  /** Properties also present in the element's inline `style` attribute. */
  readonly i?: string[];
}

export interface ProbeImage {
  readonly url: string;
  readonly kind: 'img' | 'background' | 'list' | 'svg-image' | 'input';
  readonly s: string;
  readonly c: string;
  readonly natural: string;
  readonly shown: string;
}

export interface ProbeBox {
  readonly s: string;
  readonly c: string;
  readonly size: string;
  readonly src?: string;
}

export interface ProbeCollection {
  readonly size: { width: number; height: number };
  readonly elements: ProbeElement[];
  readonly total: number;
  readonly root: Record<string, string>;
  readonly images: ProbeImage[];
  readonly inlineStyles: { s: string; c: string; prop: string; value: string }[];
  readonly presentational: { s: string; c: string; attr: string; value: string }[];
  readonly canvases: ProbeBox[];
  readonly svgs: ProbeBox[];
  readonly iframes: ProbeBox[];
  /** Document rectangles of true content (photos, flags, figures), left out of the pixel check. */
  readonly content: { x: number; y: number; w: number; h: number }[];
}

/**
 * Runs in the page: walks every element and pseudo-element and records the computed colors that are drawn, plus the
 * images, inline styles, presentational attributes, canvases, SVG roots and frames. Values that are not drawn (a
 * border color with no border, a text color with no text) are left out.
 */
export function collectProbe(options: { contentSelectors: readonly string[] }): ProbeCollection {
  const components = [
    '#header',
    '#footer',
    '#sidebar',
    '.menu-box',
    '.second-level-menu',
    '.lang-chooser',
    '.roundbox',
    '.sidebox',
    '.datatable',
    'table.standings',
    '.status-frame-datatable',
    '.problems',
    '.problem-statement',
    '.ttypography',
    '.topic',
    '.comment',
    '.userbox',
    '.info',
    '.pagination',
    '.spoiler',
    '.alert',
    '.notice',
    '.MathJax',
    '.MathJax_CHTML',
    '.mjx-chtml',
    '.ace_editor',
    '.prettyprint',
    '#facebox',
    '.ui-dialog',
    '.jGrowl',
    '#usersRatingGraphPlaceholder',
    '#userActivityGraph',
    '.roundbox-lt',
    'form',
    '#pageContent',
    '#body',
  ];
  const componentSelector = components.join(',');
  const textTags = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'OPTION']);
  const shapeTags = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan']);
  const presentationalAttrs = [
    'bgcolor',
    'color',
    'align',
    'valign',
    'border',
    'cellpadding',
    'cellspacing',
    'width',
    'height',
    'face',
    'size',
    'background',
    'nowrap',
    'frame',
    'rules',
    'bordercolor',
    'text',
    'link',
    'vlink',
  ];
  const keys = new Map<Element, string>();
  const elements: ProbeElement[] = [];
  const images: ProbeImage[] = [];
  const inlineStyles: ProbeCollection['inlineStyles'] = [];
  const presentational: ProbeCollection['presentational'] = [];
  const canvases: ProbeBox[] = [];
  const svgs: ProbeBox[] = [];
  const iframes: ProbeBox[] = [];
  const content: ProbeCollection['content'] = [];
  let total = 0;

  const keyOf = (el: Element): string => {
    const known = keys.get(el);
    if (known !== undefined) return known;
    const parent = el.parentElement ?? (el.parentNode instanceof ShadowRoot ? el.parentNode.host : null);
    const shadow = !el.parentElement && el.parentNode instanceof ShadowRoot ? '#shadow' : '';
    let index = 0;
    for (let sibling = el.previousElementSibling; sibling; sibling = sibling.previousElementSibling)
      if (sibling.tagName === el.tagName) index++;
    const key = `${parent ? keyOf(parent) : ''}${shadow}/${el.tagName.toLowerCase()}${index ? `[${index}]` : ''}`;
    keys.set(el, key);
    return key;
  };
  const ownSelector = (el: Element): string => {
    const tag = el.tagName.toLowerCase();
    if (el.id && !/\d{3,}/.test(el.id)) return `${tag}#${el.id}`;
    const classes = [...el.classList].filter((name) => !/\d{3,}/.test(name)).slice(0, 2);
    return tag + classes.map((name) => `.${name}`).join('');
  };
  const isOverclock = (el: Element): boolean => {
    for (let node: Element | null = el; node && node !== document.body; node = node.parentElement)
      if ([...node.classList].some((name) => name === 'oc' || name.startsWith('oc-'))) return true;
    return false;
  };
  const componentOf = (el: Element, overclock: boolean): string => {
    if (overclock) {
      for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
        const name = [...node.classList].find((value) => value === 'oc' || value.startsWith('oc-'));
        if (name && name !== 'oc') return `oc:${name}`;
      }
      return 'oc';
    }
    const host = el.closest(componentSelector);
    if (!host) return 'page';
    return components.find((selector) => host.matches(selector)) ?? 'page';
  };
  const selectorOf = (el: Element, component: string): string => {
    const own = ownSelector(el);
    const parent = el.parentElement;
    const parentPart = parent && parent !== document.body ? `${ownSelector(parent)} > ` : '';
    return `${component.startsWith('oc') ? '' : `${component} `}${parentPart}${own}`;
  };
  const transparent = (value: string): boolean =>
    value === 'transparent' || /rgba\(\d+, \d+, \d+, 0\)/.test(value) || value.endsWith('/ 0)');
  const pathOf = (url: string): string => {
    try {
      const parsed = new URL(url, location.href);
      return parsed.origin === location.origin ? parsed.pathname : `${parsed.origin}${parsed.pathname}`;
    } catch {
      return url.slice(0, 120);
    }
  };
  const urlsIn = (value: string): string[] =>
    [...value.matchAll(/url\("?([^")]+)"?\)/g)].map((match) => pathOf(match[1] ?? ''));
  const hasDirectText = (el: Element): boolean =>
    [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '');
  const boxColors = (style: CSSStyleDeclaration, prefix: string, v: Record<string, string>): void => {
    const bg = style.backgroundColor;
    if (!transparent(bg)) v[`${prefix}background-color`] = bg;
    if (style.backgroundImage.includes('gradient')) v[`${prefix}background-image`] = style.backgroundImage;
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const width = style.getPropertyValue(`border-${side}-width`);
      const lineStyle = style.getPropertyValue(`border-${side}-style`);
      const color = style.getPropertyValue(`border-${side}-color`);
      if (parseFloat(width) > 0 && lineStyle !== 'none' && lineStyle !== 'hidden' && !transparent(color))
        v[`${prefix}border-${side}-color`] = color;
    }
    if (style.boxShadow !== 'none') v[`${prefix}box-shadow`] = style.boxShadow;
    if (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 && !transparent(style.outlineColor))
      v[`${prefix}outline-color`] = style.outlineColor;
  };

  const walk = (root: Document | ShadowRoot): void => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) walk(el.shadowRoot);
      const tag = el.tagName;
      if (['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD', 'TITLE', 'NOSCRIPT', 'BR', 'TEMPLATE'].includes(tag)) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0 && tag !== 'HTML') continue;
      total++;
      const overclock = isOverclock(el);
      const component = componentOf(el, overclock);
      const selector = selectorOf(el, component);
      const style = getComputedStyle(el);
      const v: Record<string, string> = {};
      const svgShape = el instanceof SVGElement && shapeTags.has(el.tagName);
      const editable = textTags.has(tag) || (el as HTMLElement).isContentEditable;
      if (hasDirectText(el) || editable || (svgShape && tag.toLowerCase() === 'text')) {
        v.color = style.color;
        if (style.textDecorationLine !== 'none') v['text-decoration-color'] = style.textDecorationColor;
        const selection = getComputedStyle(el, '::selection');
        v['::selection color'] = selection.color;
        if (!transparent(selection.backgroundColor)) v['::selection background-color'] = selection.backgroundColor;
      }
      if (editable) v['caret-color'] = style.caretColor;
      if (tag === 'INPUT' && ['checkbox', 'radio', 'range'].includes((el as HTMLInputElement).type))
        v['accent-color'] = style.accentColor;
      boxColors(style, '', v);
      if (svgShape) {
        if (style.fill !== 'none') v.fill = style.fill;
        if (style.stroke !== 'none' && parseFloat(style.strokeWidth) > 0) v.stroke = style.stroke;
      }
      if (style.columnRuleStyle !== 'none' && style.columnCount !== 'auto')
        v['column-rule-color'] = style.columnRuleColor;
      const scrolls =
        (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(style.overflowY)) ||
        (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(style.overflowX));
      if (scrolls) v['scrollbar-color'] = style.scrollbarColor;
      for (const pseudo of ['::before', '::after'] as const) {
        const ps = getComputedStyle(el, pseudo);
        if (ps.content === 'none' || ps.content === 'normal' || ps.display === 'none') continue;
        if (ps.content !== '""' && ps.content !== "''") v[`${pseudo} color`] = ps.color;
        boxColors(ps, `${pseudo} `, v);
        for (const url of urlsIn(`${ps.backgroundImage} ${ps.content} ${ps.maskImage}`))
          images.push({ url, kind: 'background', s: `${selector}${pseudo}`, c: component, natural: '', shown: '' });
      }
      if (style.display === 'list-item' && style.listStyleType !== 'none' && style.listStyleImage === 'none')
        v['::marker color'] = getComputedStyle(el, '::marker').color;
      if ((tag === 'INPUT' || tag === 'TEXTAREA') && el.hasAttribute('placeholder'))
        v['::placeholder color'] = getComputedStyle(el, '::placeholder').color;
      if (Object.keys(v).length) {
        const inline = Object.keys(v).filter(
          (prop) => !prop.includes(':') && (el as HTMLElement).style.getPropertyValue(prop),
        );
        elements.push({
          k: keyOf(el),
          s: selector,
          c: component,
          o: overclock ? 1 : 0,
          v,
          ...(inline.length ? { i: inline } : {}),
        });
      }
      const shown = `${Math.round(rect.width)}x${Math.round(rect.height)}`;
      for (const url of urlsIn(`${style.backgroundImage} ${style.maskImage}`))
        images.push({ url, kind: 'background', s: selector, c: component, natural: '', shown });
      if (style.listStyleImage !== 'none')
        for (const url of urlsIn(style.listStyleImage))
          images.push({ url, kind: 'list', s: selector, c: component, natural: '', shown });
      if (el instanceof HTMLImageElement && el.currentSrc)
        images.push({
          url: pathOf(el.currentSrc),
          kind: 'img',
          s: selector,
          c: component,
          natural: `${el.naturalWidth}x${el.naturalHeight}`,
          shown,
        });
      if (el instanceof HTMLInputElement && el.type === 'image')
        images.push({ url: pathOf(el.src), kind: 'input', s: selector, c: component, natural: '', shown });
      if (el instanceof SVGImageElement)
        images.push({ url: pathOf(el.href.baseVal), kind: 'svg-image', s: selector, c: component, natural: '', shown });
      if (el instanceof HTMLCanvasElement) canvases.push({ s: selector, c: component, size: shown });
      if (el instanceof SVGSVGElement && !(el.parentElement instanceof SVGElement))
        svgs.push({ s: selector, c: component, size: shown });
      if (el instanceof HTMLIFrameElement)
        iframes.push({ s: selector, c: component, size: shown, src: pathOf(el.src) });
      if (!overclock) {
        const inlineStyle = (el as HTMLElement).style as CSSStyleDeclaration | undefined;
        if (inlineStyle)
          for (let index = 0; index < inlineStyle.length; index++) {
            const prop = inlineStyle.item(index);
            inlineStyles.push({ s: selector, c: component, prop, value: inlineStyle.getPropertyValue(prop) });
          }
        for (const attr of presentationalAttrs) {
          const value = el.getAttribute(attr);
          if (value === null) continue;
          if (
            (attr === 'width' || attr === 'height') &&
            ['IMG', 'CANVAS', 'IFRAME', 'svg', 'VIDEO', 'rect', 'image'].includes(tag)
          )
            continue;
          if (attr === 'size' && tag !== 'FONT') continue;
          if (attr === 'color' && tag !== 'FONT' && tag !== 'HR') continue;
          if (['text', 'link', 'vlink'].includes(attr) && tag !== 'BODY') continue;
          presentational.push({ s: selector, c: component, attr: `${tag.toLowerCase()}[${attr}]`, value });
        }
      }
    }
  };
  walk(document);

  for (const selector of options.contentSelectors)
    for (const el of document.querySelectorAll(selector)) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0)
        content.push({ x: rect.left + scrollX, y: rect.top + scrollY, w: rect.width, h: rect.height });
    }

  const html = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.body);
  return {
    size: { width: document.documentElement.clientWidth, height: document.documentElement.scrollHeight },
    elements,
    total,
    root: {
      'color-scheme': html.colorScheme,
      'scrollbar-color': html.scrollbarColor,
      'accent-color': html.accentColor,
      'html background-color': html.backgroundColor,
      'body background-color': body.backgroundColor,
      'body color': body.color,
      'meta color-scheme': document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') ?? '',
      'oc-theme': document.documentElement.dataset.ocTheme ?? '',
      'oc-mode': document.documentElement.dataset.ocMode ?? '',
    },
    images,
    inlineStyles,
    presentational,
    canvases,
    svgs,
    iframes,
    content,
  };
}
