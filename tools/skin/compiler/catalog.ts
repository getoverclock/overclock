import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';

import { CLASS_SUBSTRING_MESSAGE, expensiveSelectorShapes } from '../../selector-cost/selector-cost';
import { whyNothingMatches } from './unmatchable';

/** One vocabulary name: the semantic component, part or state, and the raw selectors that are that thing. */
export interface CatalogEntry {
  readonly name: string;
  /** The catalog file the name comes from, which is the component it belongs to. */
  readonly component: string;
  /** Raw selectors with every reference to another name already resolved. */
  readonly selectors: readonly string[];
}

export type Catalog = ReadonlyMap<string, CatalogEntry>;

export interface CatalogSource {
  readonly component: string;
  readonly css: string;
}

/** The html element in a skinned look. The compiler replaces it with the guard that also wins over the site. */
export const ROOT_NAME = ':--oc-root';

const NAME = /^:--oc-[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Splits a selector list at its top-level commas and trims each selector. */
export function splitSelectorList(list: string): string[] {
  const selectors: string[] = [];
  selectorParser((root) => {
    root.each((selector) => {
      selectors.push(selector.toString().trim().replaceAll(/\s+/g, ' '));
    });
  }).processSync(list);
  return selectors;
}

/** The vocabulary names a selector refers to. */
export function namesIn(selector: string): string[] {
  const names: string[] = [];
  selectorParser((root) => {
    root.walkPseudos((pseudo) => {
      if (pseudo.value.startsWith(':--')) names.push(pseudo.value);
    });
  }).processSync(selector);
  return names;
}

/**
 * Reads `@custom-selector :--oc-name selector, selector;` rules from the catalog files. A definition may refer to
 * other names; the result holds only raw selectors. Catalog files hold nothing but definitions and comments.
 */
export function parseCatalog(sources: readonly CatalogSource[]): Catalog {
  const raw = new Map<string, { component: string; selectors: string[] }>();
  for (const source of sources) {
    const root = postcss.parse(source.css, { from: `${source.component}.css` });
    for (const node of root.nodes) {
      if (node.type === 'comment') continue;
      if (node.type !== 'atrule' || node.name !== 'custom-selector') {
        throw new Error(`catalog/${source.component}.css: only @custom-selector rules are allowed in the catalog`);
      }
      const [name = '', ...rest] = node.params.trim().split(/\s+/);
      if (!NAME.test(name)) throw new Error(`catalog/${source.component}.css: bad vocabulary name "${name}"`);
      if (name === ROOT_NAME) throw new Error(`${ROOT_NAME} is built in and cannot be defined`);
      if (raw.has(name)) throw new Error(`catalog/${source.component}.css: ${name} is defined twice`);
      const selectors = splitSelectorList(rest.join(' '));
      if (/\.oc-theme-|\[data-oc-theme|\[data-oc-mode|\.oc-ui-dark/.test(node.params)) {
        throw new Error(
          `catalog/${source.component}.css: ${name} names a theme or a mode; the catalog says what an element is, never how it looks`,
        );
      }
      if (selectors.length === 0) throw new Error(`catalog/${source.component}.css: ${name} has no selector`);
      // Codeforces' newer pages use hashed module class names, which only a class prefix match can name.
      for (const selector of selectors) {
        const [shape] = expensiveSelectorShapes(selector).filter((message) => message !== CLASS_SUBSTRING_MESSAGE);
        if (shape) throw new Error(`catalog/${source.component}.css: ${name} "${selector}": ${shape}`);
        // Every compiled selector starts at html, so a name for html itself would compile to "html html".
        const dead = whyNothingMatches(`html ${selector}`);
        if (dead)
          throw new Error(
            `catalog/${source.component}.css: ${name} "${selector}" can never match: ${dead}; the html element is ${ROOT_NAME}`,
          );
      }
      raw.set(name, { component: source.component, selectors });
    }
  }

  const resolved = new Map<string, CatalogEntry>();
  const resolve = (name: string, path: readonly string[]): readonly string[] => {
    const done = resolved.get(name);
    if (done) return done.selectors;
    const entry = raw.get(name);
    if (!entry) throw new Error(`unknown vocabulary name ${name}`);
    if (path.includes(name))
      throw new Error(`vocabulary names refer to each other in a circle: ${[...path, name].join(' > ')}`);
    const selectors: string[] = [];
    for (const selector of entry.selectors) {
      const names = namesIn(selector);
      if (names.length === 0) {
        selectors.push(selector);
      } else if (names.length === 1 && selector === names[0]) {
        selectors.push(...resolve(selector, [...path, name]));
      } else {
        throw new Error(
          `${name}: a definition may list other names, but not combine them with raw selectors ("${selector}")`,
        );
      }
    }
    resolved.set(name, { name, component: entry.component, selectors: [...new Set(selectors)] });
    return selectors;
  };
  for (const name of raw.keys()) resolve(name, []);
  return resolved;
}
