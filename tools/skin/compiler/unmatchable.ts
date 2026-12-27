import selectorParser from 'postcss-selector-parser';

interface Compound {
  readonly nodes: selectorParser.Node[];
  /** The combinator before this compound; null for the first one. */
  readonly combinator: string | null;
}

function compoundsOf(selector: selectorParser.Selector): Compound[] {
  const compounds: { nodes: selectorParser.Node[]; combinator: string | null }[] = [{ nodes: [], combinator: null }];
  for (const node of selector.nodes) {
    if (node.type === 'combinator') compounds.push({ nodes: [], combinator: node.value.trim() });
    else if (node.type !== 'comment') compounds.at(-1)?.nodes.push(node);
  }
  return compounds;
}

const isAncestorStep = (combinator: string | null): boolean => combinator === '' || combinator === '>';

function tagOf({ nodes }: Compound): string | null {
  for (const node of nodes) {
    if (node.type === 'tag') return node.value.toLowerCase();
    if (node.type === 'pseudo' && node.value === ':root') return 'html';
  }
  return null;
}

const idsOf = ({ nodes }: Compound): string[] => nodes.flatMap((node) => (node.type === 'id' ? [node.value] : []));

/** Selector arguments of `:is()` and `:where()`, which the element itself has to match. */
function matchedArguments({ nodes }: Compound): selectorParser.Selector[][] {
  return nodes.flatMap((node) =>
    node.type === 'pseudo' && /^:(?:is|where|matches)$/.test(node.value) ? [node.nodes] : [],
  );
}

/**
 * Why no element of any page can match a selector, or null when one can. It knows what holds in every document: html
 * is the root, so it stands under nothing and beside nothing; body and head are children of html; an element has one
 * id and one tag; and an id is used once, so it never stands under itself.
 */
export function whyNothingMatches(selector: string): string | null {
  const root = selectorParser().astSync(selector);
  const reasons = root.nodes.map((complex) => whyDead(complex, []));
  return reasons.every((reason) => reason !== null) ? (reasons[0] ?? null) : null;
}

/** `above` holds the compounds known to be ancestors of the subject of `complex` (for an argument of `:is()`). */
function whyDead(complex: selectorParser.Selector, above: readonly Compound[]): string | null {
  const compounds = compoundsOf(complex);
  for (const [index, compound] of compounds.entries()) {
    const ancestors: Compound[] = [];
    for (let at = index; at > 0; at--) {
      const previous = compounds[at - 1];
      if (previous && isAncestorStep(compounds[at]?.combinator ?? null)) ancestors.push(previous);
    }
    if (index === compounds.length - 1) ancestors.push(...above);
    const reason = whyCompoundIsDead(compound, ancestors);
    if (reason) return reason;
  }
  return null;
}

function whyCompoundIsDead(compound: Compound, ancestors: readonly Compound[]): string | null {
  const tag = tagOf(compound);
  const beside = compound.combinator === '+' || compound.combinator === '~';
  if (tag === 'html' && (ancestors.length > 0 || beside)) return 'html has no parent and no sibling';
  if ((tag === 'body' || tag === 'head') && ancestors.some((ancestor) => (tagOf(ancestor) ?? 'html') !== 'html'))
    return `${tag} stands directly under html`;
  if ((tag === 'body' || tag === 'head') && ancestors.length > 1) return `${tag} stands directly under html`;
  const ids = idsOf(compound);
  if (new Set(ids).size > 1) return `one element cannot have the ids ${ids.join(' and ')}`;
  const repeated = ids.find((id) => ancestors.some((ancestor) => idsOf(ancestor).includes(id)));
  if (repeated) return `#${repeated} cannot stand under itself`;
  for (const list of matchedArguments(compound)) {
    const reasons = list.map((argument) => whyDead(argument, ancestors));
    if (reasons.length > 0 && reasons.every((reason) => reason !== null)) return reasons[0] ?? null;
  }
  return null;
}
