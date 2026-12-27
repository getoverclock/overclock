import selectorParser from 'postcss-selector-parser';

/** Ids of the containers that hold most of a Codeforces page. */
const PAGE_CONTAINER_IDS = new Set(['body', 'pageContent', 'sidebar', 'header', 'footer']);
/** Class and attributes that only `<html>` carries, so a compound with one is the page root without the `html` tag. */
const PAGE_ROOT_CLASS = 'oc-skin';
const PAGE_ROOT_ATTRIBUTES = new Set(['data-oc-ds', 'data-oc-theme', 'data-oc-mode']);
const LIST_PSEUDOS = new Set([':is', ':where', ':not', ':matches', ':-webkit-any']);

export const ROOT_HAS_MESSAGE =
  ':has() on html, body or a page container (#body, #pageContent, #sidebar, #header, #footer), or with one of them inside it, restyles the whole page on every DOM change. Set a data-oc-<fact> attribute once from a skin adapter (src/platforms/codeforces/skin/adapters/structure-markers.ts) and select it on a keyed element, such as #pageContent[data-oc-tab-row].';
export const LIST_SUBJECT_MESSAGE =
  'The subject exists only inside :is(), :where() or :not(), so Chrome tests this rule on every element in every style recalculation. Write each alternative as its own selector in a list (".a .x, .a .y") so the subject has a class, id or tag of its own.';
export const LARGE_CONTAINER_HAS_MESSAGE =
  ':has() on a table, a table part or a bare div, span, p, a or li makes every such element re-check its children on each DOM change: one div:has(> form#locationSelect) cost 55,000 element restyles on a long blog entry. Set a data-oc-<fact> attribute once from a skin adapter (src/platforms/codeforces/skin/adapters/structure-markers.ts) and select it, or add the selector to LARGE_CONTAINER_HAS_ALLOWED with the reason it is cheap.';
export const STYLE_ABOVE_SUBJECT_MESSAGE =
  'A test of the style attribute above the subject or inside :has() makes Chrome restyle what the rule names on every inline style change anywhere on the page (MathJax, jQuery): 38 such kit rules doubled the element restyles of a long blog entry. Mark the element once with a data-oc-<fact> attribute (CHILD_MARKERS in src/platforms/codeforces/skin/adapters/structure-markers.ts) and select that, or add the selector to STYLE_ABOVE_SUBJECT_ALLOWED with the reason it is cheap.';
export const CLASS_SUBSTRING_MESSAGE =
  'An attribute substring match on class ([class*=], [class^=], [class$=], [class|=]) scans the class string of every candidate element. Select a class (.oc-x), or mark the elements with one class.';
export const UNIVERSAL_SUBJECT_MESSAGE =
  'The subject has no tag, class, id or attribute (`.a > *`, `* + *`, a bare pseudo-class), so Chrome tests the rule on every element in every style recalculation of every page: 8 such Zen and profile rules in the content stylesheet cost about 3 ms of style recalculation per problemset load, on pages that never show them. Name the elements with a class or a tag, or add the selector to UNIVERSAL_SUBJECT_ALLOWED with the reason it stays.';
export const POSITION_ABOVE_NESTING_MESSAGE =
  'A rule nested in a rule with :nth-child() or a sibling of it: Chrome tests the outer selector on every element, because it can not reject a nested rule early by an ancestor such as #footer. A test of div:nth-child() marks the parent of every div, and then each box a script adds to <body> restyles every link, span and div of the page. One such rule cost 13 to 47 ms per load on four page types. Write the inner rule beside the outer one with the whole selector ("#footer > div:nth-child(3)::before").';

/** Whether a rule nested in rules with these selectors makes Chrome test a position on every element of the page. */
export function isNestedUnderPosition(outerSelectors: readonly string[]): boolean {
  return outerSelectors.some((selector) => /:nth-(?:last-)?(?:child|of-type)\(/u.test(selector));
}

export const NESTING_WITHOUT_KEY_MESSAGE =
  'The subject is only "&" with a state such as :hover, and the outer rule is a list or its subject starts with :is(). Chrome finds no tag, class or id to look this rule up by, so it tests the rule on every element in every style recalculation. Write the rule beside the outer one with the whole selector.';

/** Whether a nested rule about `&` itself has no key, because the outer rule `outer` gives Chrome none. */
export function isNestingWithoutKey(selector: string, outer: string): boolean {
  const subjectsOf = (list: string): (Compound | undefined)[] =>
    selectorParser()
      .astSync(list)
      .nodes.map((complex) => compoundsOf(complex).at(-1));
  const outerSubjects = subjectsOf(outer);
  const first = outerSubjects[0]?.[0];
  const isOuterKeyed = outerSubjects.length === 1 && !(first?.type === 'pseudo' && LIST_PSEUDOS.has(first.value));
  return (
    !isOuterKeyed &&
    subjectsOf(selector).some(
      (subject) =>
        subject?.some((node) => node.type === 'nesting') &&
        !subject.some((node) => node.type === 'class' || node.type === 'id' || node.type === 'attribute'),
    )
  );
}

type Compound = selectorParser.Node[];

const TABLE_TAGS = new Set(['table', 'thead', 'tbody', 'tr', 'td', 'th']);
const TABLE_CLASSES = new Set(['datatable', 'problems', 'rtable', 'standings', 'status-frame-datatable']);
const COMMON_TAGS = new Set(['div', 'span', 'p', 'a', 'li', '*']);

/** Selectors that keep a `:has()` on a large container, each with the measured reason it stays cheap. */
export const LARGE_CONTAINER_HAS_ALLOWED: ReadonlyMap<string, string> = new Map([
  [
    '.usertalks tr:has(> th)',
    'Only the rows of the one short talks table are subjects, and the argument is a direct child.',
  ],
  [
    "td.status-verdict-cell[waiting='true']:not(:has(span))",
    'The verdict cell fills while the judge runs, so a marker set once would go stale; only waiting verdict cells are subjects.',
  ],
]);

/** Selectors whose subject has no key, each with the reason it stays. */
export const UNIVERSAL_SUBJECT_ALLOWED: ReadonlyMap<string, string> = new Map([
  ['.oc *', "The box sizing reset of Overclock's own elements, which can be any tag."],
  ['.oc *::before', "The box sizing reset of Overclock's own elements, which can be any tag."],
  ['.oc *::after', "The box sizing reset of Overclock's own elements, which can be any tag."],
  ['.oc :focus-visible', "The focus ring of every focusable element inside Overclock's own markup."],
  ['.topic .ttypography > *', 'The blocks of a blog post are any tag the author wrote.'],
  ['table.problems .oc-crow > *', 'Kept from before the guard; a class on the row parts would replace it.'],
  ['.problem-statement > .header > .oc-facts > *', 'Kept from before the guard; .oc-facts__item would replace it.'],
]);

/** Selectors that keep a style attribute test above their subject, each with the reason it stays cheap. */
export const STYLE_ABOVE_SUBJECT_ALLOWED: ReadonlyMap<string, string> = new Map<string, string>();

function testsStyleAttribute(node: selectorParser.Node): boolean {
  let found = false;
  const walk = (inner: selectorParser.Node): void => {
    if (inner.type === 'attribute' && inner.attribute === 'style') found = true;
    if ('nodes' in inner && Array.isArray(inner.nodes)) for (const child of inner.nodes) walk(child);
  };
  walk(node);
  return found;
}

function isKeyed(compound: Compound): boolean {
  return compound.some(
    (node) =>
      node.type === 'class' ||
      node.type === 'id' ||
      node.type === 'attribute' ||
      node.type === 'nesting' ||
      (node.type === 'pseudo' && node.value.startsWith(':--')),
  );
}

/**
 * A table or table part, or a bare common tag with no class, id or attribute anywhere in the selector: Chrome rejects
 * a rule early only on a key its ancestors lack, so such a subject runs its :has() on every element of the kind.
 */
function isLargeContainer(compound: Compound, compounds: readonly Compound[]): boolean {
  if (compound.some((node) => node.type === 'tag' && TABLE_TAGS.has(node.value.toLowerCase()))) return true;
  if (compound.some((node) => node.type === 'class' && TABLE_CLASSES.has(node.value))) return true;
  const tag = compound.find((node) => node.type === 'tag' || node.type === 'universal');
  return (tag === undefined || COMMON_TAGS.has(tag.value.toLowerCase())) && !compounds.some(isKeyed);
}

function compoundsOf(selector: selectorParser.Selector): Compound[] {
  const compounds: Compound[] = [[]];
  for (const node of selector.nodes) {
    if (node.type === 'combinator') compounds.push([]);
    else compounds[compounds.length - 1]?.push(node);
  }
  return compounds.filter((compound) => compound.length > 0);
}

function isPageContainer(compound: Compound): boolean {
  return compound.some(
    (node) =>
      (node.type === 'tag' && ['html', 'body'].includes(node.value.toLowerCase())) ||
      (node.type === 'pseudo' && node.value === ':root') ||
      (node.type === 'class' && node.value === PAGE_ROOT_CLASS) ||
      (node.type === 'attribute' && PAGE_ROOT_ATTRIBUTES.has(node.attribute)) ||
      (node.type === 'id' && PAGE_CONTAINER_IDS.has(node.value)),
  );
}

function containsHas(node: selectorParser.Node): boolean {
  if (node.type !== 'pseudo') return false;
  if (node.value === ':has') return true;
  return node.nodes.some((inner) => inner.nodes.some(containsHas));
}

function hasOwnKey(compound: Compound): boolean {
  return compound.some(
    (node) =>
      (node.type === 'tag' && node.value !== '*') ||
      node.type === 'class' ||
      node.type === 'id' ||
      node.type === 'attribute' ||
      node.type === 'nesting' ||
      (node.type === 'pseudo' && node.value === ':root'),
  );
}

/**
 * The selector shapes that measured expensive on Codeforces pages (docs/lab.md, `lab perf --selectors`), one
 * message per shape found in `selector`, which may be a list.
 */
export function expensiveSelectorShapes(selector: string): string[] {
  const found = new Set<string>();
  const root = selectorParser().astSync(selector);
  root.walkAttributes((attribute) => {
    if (attribute.attribute === 'class' && ['*=', '^=', '$=', '|='].includes(attribute.operator ?? '')) {
      found.add(CLASS_SUBSTRING_MESSAGE);
    }
  });
  for (const complex of root.nodes) {
    const compounds = compoundsOf(complex);
    if (compounds.some((compound) => isPageContainer(compound) && compound.some(containsHas))) {
      found.add(ROOT_HAS_MESSAGE);
    } else if (
      compounds.some((compound) => isLargeContainer(compound, compounds) && compound.some(containsHas)) &&
      !LARGE_CONTAINER_HAS_ALLOWED.has(complex.toString().trim())
    ) {
      found.add(LARGE_CONTAINER_HAS_MESSAGE);
    }
    complex.walkPseudos((pseudo) => {
      if (pseudo.value !== ':has') return;
      pseudo.walk((inner) => {
        if (inner.type === 'id' && PAGE_CONTAINER_IDS.has(inner.value)) found.add(ROOT_HAS_MESSAGE);
      });
    });
    const testsStyleAboveSubject =
      compounds.slice(0, -1).some((compound) => compound.some(testsStyleAttribute)) ||
      (compounds.at(-1) ?? []).some(
        (node) => node.type === 'pseudo' && node.value === ':has' && testsStyleAttribute(node),
      );
    if (testsStyleAboveSubject && !STYLE_ABOVE_SUBJECT_ALLOWED.has(complex.toString().trim())) {
      found.add(STYLE_ABOVE_SUBJECT_MESSAGE);
    }
    const subject = compounds.at(-1)?.filter((node) => !(node.type === 'pseudo' && node.value.startsWith('::'))) ?? [];
    const inList = subject.some((node) => node.type === 'pseudo' && LIST_PSEUDOS.has(node.value));
    if (inList && !hasOwnKey(subject)) found.add(LIST_SUBJECT_MESSAGE);
    else if (
      !hasOwnKey(subject) &&
      !subject.some((node) => node.type === 'pseudo' && node.value.startsWith(':--')) &&
      !UNIVERSAL_SUBJECT_ALLOWED.has(complex.toString().trim())
    ) {
      found.add(UNIVERSAL_SUBJECT_MESSAGE);
    }
  }
  return [...found];
}
