import selectorParser from 'postcss-selector-parser';

import { type Catalog, ROOT_NAME } from './catalog';
import { type Specificity, specificityOf } from './specificity';
import { NAME_WEIGHT, type SkinScope, type WinStrategy } from './win';

/** Above this many combinations, names in ancestor position are matched with `:where()` instead of being multiplied out. */
const MAX_COMBINATIONS = 24;

interface Reference {
  /** Index of the compound the name sits in. */
  readonly compound: number;
  readonly alternatives: readonly string[];
}

function isName(node: selectorParser.Node): node is selectorParser.Pseudo {
  return node.type === 'pseudo' && node.value.startsWith(':--');
}

function alternativesOf(name: string, catalog: Catalog): readonly string[] {
  const entry = catalog.get(name);
  if (!entry) throw new Error(`unknown vocabulary name ${name}`);
  return entry.selectors;
}

function hasCombinator(selector: string): boolean {
  return selectorParser()
    .astSync(selector)
    .first.nodes.some((node) => node.type === 'combinator');
}

function padFor(alternative: string | null): Specificity {
  const own = alternative === null ? ([0, 0, 0] as const) : specificityOf(alternative);
  const pad: Specificity = [NAME_WEIGHT[0] - own[0], NAME_WEIGHT[1] - own[1], NAME_WEIGHT[2] - own[2]];
  if (pad.some((part) => part < 0)) {
    throw new Error(
      `catalog selector "${alternative ?? ''}" is too specific: at most ${NAME_WEIGHT.join(', ')} (ids, classes, tags)`,
    );
  }
  return pad;
}

/**
 * Compiles one selector written against the vocabulary into plain selectors that Chrome and Safari can index.
 *
 * Every vocabulary name is replaced by each of its raw selectors in turn. Raw selectors differ in specificity, so
 * the html compound that starts each result carries padding that brings every name to the same weight: a name
 * behaves like one very strong class, and kit rules order among themselves by what the author wrote.
 */
export function expandSelector(selector: string, catalog: Catalog, scope: SkinScope, win: WinStrategy): string[] {
  const root = selectorParser().astSync(selector);
  const complex = root.first;
  if (root.length !== 1) throw new Error(`expected one selector, got a list: ${selector}`);

  // Names inside :not(), :is(), :has() and similar are matched in place.
  complex.walkPseudos((pseudo) => {
    if (!isName(pseudo) || pseudo.parent === complex) return;
    if (pseudo.value === ROOT_NAME) throw new Error(`${ROOT_NAME} cannot be used inside another pseudo-class`);
    pseudo.value = `:where(${alternativesOf(pseudo.value, catalog).join(', ')})`;
  });

  const compounds: selectorParser.Node[][] = [[]];
  const combinators: string[] = [];
  for (const node of complex.nodes) {
    if (node.type === 'combinator') {
      combinators.push(node.value.trim() === '' ? ' ' : ` ${node.value.trim()} `);
      compounds.push([]);
    } else {
      compounds.at(-1)?.push(node);
    }
  }

  const first = compounds[0] ?? [];
  const startsAtRoot = first.some((node) => isName(node) && node.value === ROOT_NAME);
  if (compounds.slice(1).some((nodes) => nodes.some((node) => isName(node) && node.value === ROOT_NAME))) {
    throw new Error(`${ROOT_NAME} must be the first part of a selector: ${selector}`);
  }

  const references: Reference[] = [];
  const extraPad: Specificity[] = [];
  const subject = compounds.length - 1;
  compounds.forEach((nodes, index) => {
    let positional = false;
    for (const node of nodes) {
      if (!isName(node) || node.value === ROOT_NAME) continue;
      const alternatives = alternativesOf(node.value, catalog);
      if (positional) {
        node.value = `:where(${alternatives.join(', ')})`;
        extraPad.push(padFor(null));
        continue;
      }
      const combinator = combinators[index - 1]?.trim();
      const compound = combinator && alternatives.find((alternative) => hasCombinator(alternative));
      if (compound) {
        throw new Error(
          `"${combinator}" before ${node.value} would point at the first part of "${compound}", not at the element; define a name for the whole relation in the catalog`,
        );
      }
      if (nodes.some((other) => other.type === 'tag' || other.type === 'universal')) {
        throw new Error(`a vocabulary name cannot be combined with a tag: ${selector}`);
      }
      positional = true;
      references.push({ compound: index, alternatives });
    }
  });

  const combinations = references.reduce((count, reference) => count * reference.alternatives.length, 1);
  const multiplied = references.map((reference) => combinations <= MAX_COMBINATIONS || reference.compound === subject);

  const results: string[] = [];
  const choose = (at: number, chosen: (string | null)[]): void => {
    if (at === references.length) {
      results.push(render(chosen));
      return;
    }
    const reference = references[at];
    if (!reference) return;
    if (!multiplied[at]) {
      choose(at + 1, [...chosen, null]);
      return;
    }
    for (const alternative of reference.alternatives) choose(at + 1, [...chosen, alternative]);
  };

  const render = (chosen: readonly (string | null)[]): string => {
    const pad: [number, number, number] = [0, 0, 0];
    const add = (value: Specificity): void => {
      pad[0] += value[0];
      pad[1] += value[1];
      pad[2] += value[2];
    };
    extraPad.forEach(add);
    for (const alternative of chosen) add(padFor(alternative));
    const parts = compounds.map((nodes, index) => {
      const at = references.findIndex((reference) => reference.compound === index);
      const reference = references[at];
      let lead = '';
      let seen = false;
      const rest = nodes
        .filter((node) => {
          if (isName(node) && node.value === ROOT_NAME) return false;
          if (reference && !seen && isName(node)) {
            seen = true;
            return false;
          }
          return true;
        })
        .map((node) => node.toString().trim())
        .join('');
      if (reference) lead = chosen[at] ?? `:where(${reference.alternatives.join(', ')})`;
      return lead + rest;
    });
    const head = win.rootCompound(scope, pad);
    let text = startsAtRoot ? head + (parts[0] ?? '') : `${head} ${parts[0] ?? ''}`;
    for (let index = 1; index < parts.length; index++) text += (combinators[index - 1] ?? ' ') + (parts[index] ?? '');
    return text.trim();
  };

  choose(0, []);
  return results;
}
