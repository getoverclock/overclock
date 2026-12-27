import { keepUntranslated } from './untranslated';

/** Elements a copy keeps. Of any other element only the text and the kept elements inside it remain. */
const KEPT_TAGS = new Set(
  (
    'a b blockquote br caption center code col colgroup dd del div dl dt em font h1 h2 h3 h4 h5 h6 hr i img ins li ' +
    'ol p pre s small span strike strong sub sup table tbody td tfoot th thead tr tt u ul'
  ).split(' '),
);

/** Elements dropped with everything in them: code, frames, forms, and markup with its own parsing rules. */
const DROPPED_TAGS = new Set(
  (
    'applet audio base button embed form frame frameset iframe input link math meta noembed noframes noscript object ' +
    'option script select style svg template textarea title video xmp'
  ).split(' '),
);

const KEPT_ATTRIBUTES = new Set(
  (
    'align alt border cellpadding cellspacing class color colspan data-content dir face height lang rowspan size ' +
    'start title valign width'
  ).split(' '),
);

/** Styles of text and boxes. Nothing here moves an element out of its place or loads an address. */
const KEPT_STYLES =
  /^(?:(?:max-|min-)?(?:width|height)|color|background-color|display|float|clear|white-space|line-height|(?:margin|padding|border|font|list-style|text|vertical-align)(?:-[a-z-]+)?)$/;

/** `address` against `base` when it is an http or https one, or null for any other scheme such as `javascript:`. */
function webAddress(address: string | null, base: string): string | null {
  if (address === null || !URL.canParse(address, base)) return null;
  const url = new URL(address, base);
  return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
}

function copyInto(target: HTMLElement, source: Node, base: string): void {
  for (const node of source.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      target.append(node.nodeValue ?? '');
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const tag = (node as Element).localName;
    if (DROPPED_TAGS.has(tag)) continue;
    if (KEPT_TAGS.has(tag)) target.append(copyElement(node as HTMLElement, tag, base));
    else copyInto(target, node, base);
  }
}

function copyElement(source: HTMLElement, tag: string, base: string): HTMLElement {
  const copy = document.createElement(tag);
  for (const { name, value } of source.attributes) if (KEPT_ATTRIBUTES.has(name)) copy.setAttribute(name, value);
  if (tag === 'pre' || tag === 'code') keepUntranslated(copy);
  for (const property of Array.from(source.style)) {
    const value = source.style.getPropertyValue(property);
    if (KEPT_STYLES.test(property) && !/url\(|image/i.test(value)) copy.style.setProperty(property, value);
  }
  const address = tag === 'a' ? 'href' : tag === 'img' ? 'src' : null;
  const safe = address && webAddress(source.getAttribute(address), base);
  if (safe) copy.setAttribute(address, safe);
  copyInto(copy, source, base);
  return copy;
}

/**
 * A copy of markup from a parsed, inert document that is safe to show on the page: built element by element from a
 * list of what prose needs, so scripts, event handler attributes, `javascript:` addresses, forms and frames have no
 * way in. Relative addresses resolve against `base`.
 */
export function inertCopy(source: Element, base: string): HTMLElement {
  return copyElement(source as HTMLElement, KEPT_TAGS.has(source.localName) ? source.localName : 'div', base);
}
