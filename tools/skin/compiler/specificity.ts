import selectorParser from 'postcss-selector-parser';

/** Ids, then classes with attributes and pseudo-classes, then tags with pseudo-elements. */
export type Specificity = readonly [ids: number, classes: number, types: number];

const LEGACY_PSEUDO_ELEMENTS = new Set([':before', ':after', ':first-line', ':first-letter']);

function compare(a: Specificity, b: Specificity): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function ofNodes(nodes: readonly selectorParser.Node[]): Specificity {
  let ids = 0;
  let classes = 0;
  let types = 0;
  for (const node of nodes) {
    if (node.type === 'id') ids++;
    else if (node.type === 'class' || node.type === 'attribute') classes++;
    else if (node.type === 'tag') types++;
    else if (node.type === 'pseudo') {
      const name = node.value.toLowerCase();
      if (name.startsWith('::') || LEGACY_PSEUDO_ELEMENTS.has(name)) {
        types++;
      } else if (name === ':where') {
        continue;
      } else if (name === ':is' || name === ':not' || name === ':has' || name === ':matches') {
        let best: Specificity = [0, 0, 0];
        for (const inner of node.nodes) {
          const value = ofNodes(inner.nodes);
          if (compare(value, best) > 0) best = value;
        }
        ids += best[0];
        classes += best[1];
        types += best[2];
      } else {
        classes++;
      }
    }
  }
  return [ids, classes, types];
}

/** The specificity of one complex selector. */
export function specificityOf(selector: string): Specificity {
  let result: Specificity = [0, 0, 0];
  selectorParser((root) => {
    const first = root.first;
    result = ofNodes(first.nodes);
  }).processSync(selector);
  return result;
}
