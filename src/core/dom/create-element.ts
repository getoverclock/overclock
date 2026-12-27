import { keepUntranslated } from './untranslated';

/** A child accepted by {@link el} and {@link svg}. Empty values are skipped. */
export type Child = Node | string | number | null | undefined | false;
export type Children = Child | readonly Children[];

/** Inline styles. Keys starting with `--` set custom properties. */
export type StyleMap = Readonly<Record<string, string | number | null | undefined>>;

type AttributeValue = string | number | boolean | null | undefined;

type EventHandlers = {
  [K in keyof HTMLElementEventMap as `on${K}`]?: (event: HTMLElementEventMap[K]) => void;
};

/**
 * Attributes for {@link el}. `on<event>` keys add listeners, `style` takes a
 * {@link StyleMap}, and `true` sets an empty attribute.
 */
export interface ElementAttributes extends EventHandlers {
  readonly style?: StyleMap | null;
  readonly [attribute: string]: AttributeValue | StyleMap | ((event: never) => void);
}

/** Attributes for {@link svg}: plain attributes and `on<event>` listeners. */
export type SvgAttributes = EventHandlers & Readonly<Record<string, AttributeValue | ((event: never) => void)>>;

/** Elements that hold code, a text to copy or a key as it is. */
const EXACT_TEXT_TAGS: ReadonlySet<string> = new Set(['code', 'kbd', 'pre', 'textarea']);

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

function isChildList(children: Children): children is readonly Children[] {
  return Array.isArray(children);
}

function appendChildren(node: Element, children: Children): void {
  if (children === null || children === undefined || children === false) return;
  if (isChildList(children)) {
    for (const child of children) appendChildren(node, child);
    return;
  }
  node.append(children instanceof Node ? children : String(children));
}

function setAttributes(node: Element, attributes: Readonly<Record<string, unknown>>): void {
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on') && typeof value === 'function') {
      node.addEventListener(name.slice(2), value as EventListener);
    } else if (name === 'style' && typeof value === 'object' && node instanceof HTMLElement) {
      for (const [property, styleValue] of Object.entries(value as StyleMap)) {
        if (styleValue === undefined || styleValue === null) continue;
        node.style.setProperty(property.startsWith('--') ? property : toKebabCase(property), String(styleValue));
      }
    } else if (value === true) {
      node.setAttribute(name, '');
    } else if (typeof value === 'string' || typeof value === 'number') {
      node.setAttribute(name, String(value));
    }
  }
}

function toKebabCase(property: string): string {
  return property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** Creates an HTML element with attributes and children. Code, keys and text areas stay untranslated. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes?: ElementAttributes | null,
  children?: Children,
): HTMLElementTagNameMap[K];
export function el(tag: string, attributes?: ElementAttributes | null, children?: Children): HTMLElement;
export function el(tag: string, attributes?: ElementAttributes | null, children?: Children): HTMLElement {
  const node = document.createElement(tag);
  if (attributes) setAttributes(node, attributes);
  if (EXACT_TEXT_TAGS.has(tag)) keepUntranslated(node);
  appendChildren(node, children);
  return node;
}

/** Creates an SVG element with attributes and children. */
export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes?: SvgAttributes | null,
  children?: Children,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NAMESPACE, tag);
  if (attributes) setAttributes(node, attributes);
  appendChildren(node, children);
  return node;
}
