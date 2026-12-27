/**
 * Selector reading shared by the stylesheet guards: whether a selector's subject is an element Overclock creates,
 * and the full selectors of a nested rule.
 */
import type { Rule } from 'postcss';
import type { Node, Selector } from 'postcss-selector-parser';

interface Compound {
  /** The combinator before this compound, trimmed: `''` for a descendant or the first compound, `>`, `+` or `~`. */
  readonly combinator: string;
  readonly nodes: Node[];
}

/** The compounds of a selector, split at its combinators; pseudo arguments such as `:has(...)` stay inside. */
export function compounds(selector: Selector): Compound[] {
  const parts: Compound[] = [{ combinator: '', nodes: [] }];
  for (const node of selector.nodes) {
    if (node.type === 'combinator') parts.push({ combinator: node.value.trim(), nodes: [] });
    else parts[parts.length - 1]?.nodes.push(node);
  }
  return parts;
}

/**
 * The compound matches an element Overclock creates: class `oc`, a class or an id starting with `oc-`, also when
 * written inside `:is()` or `:where()`.
 */
const ownElement = (compound: Node[]): boolean =>
  compound.some((node) => {
    if (node.type === 'class' || node.type === 'id') return /^oc(-|$)/.test(node.value) && node.value !== 'oc-skin';
    if (node.type === 'attribute') return node.attribute === 'class' && (node.value ?? '').startsWith('oc-');
    if (node.type === 'pseudo' && (node.value === ':is' || node.value === ':where'))
      return node.nodes.every((inner) => subjectIsOwn(compounds(inner)));
    return false;
  });

/**
 * The subject (the last compound) is an element Overclock creates or sits inside one. A descendant or child
 * combinator after an own compound keeps the subject inside it; a sibling combinator (`+`, `~`) leads out of it.
 */
export const subjectIsOwn = (parts: readonly Compound[]): boolean =>
  parts.some((part, index) => {
    const next = parts[index + 1];
    return ownElement(part.nodes) && (!next || next.combinator === '' || next.combinator === '>');
  });

/**
 * The selectors a rule matches, with CSS nesting resolved against its parent rules. A leading `&` becomes the parent
 * selector itself, so a guard still finds the root compound of `html.oc-skin { & .x {} }`.
 */
export function fullSelectors(rule: Rule): string[] {
  const own = rule.selectors;
  const parent = rule.parent;
  if (parent?.type !== 'rule') return own;
  return fullSelectors(parent).flatMap((outer) =>
    own.map((inner) =>
      inner.includes('&')
        ? inner.replace(/^&(?![\w-])/, () => outer).replaceAll('&', `:is(${outer})`)
        : `${outer} ${inner}`,
    ),
  );
}
