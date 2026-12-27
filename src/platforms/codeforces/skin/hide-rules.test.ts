import { globSync, readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

import postcss, { type Rule } from 'postcss';
import selectorParser, { type Node } from 'postcss-selector-parser';

import { REPO_DIR } from '../../../../tools/lab/paths';
import { readCatalog } from '../../../../tools/skin/compiler/build';
import { splitSelectorList } from '../../../../tools/skin/compiler/catalog';

const PLATFORM = join(REPO_DIR, 'src', 'platforms', 'codeforces');
const { catalog } = readCatalog(join(PLATFORM, 'skin'));

const hides = (rule: Rule): boolean =>
  rule.nodes.some(
    (node) =>
      node.type === 'decl' &&
      ((node.prop === 'display' && node.value === 'none') ||
        (node.prop === 'visibility' && node.value === 'hidden') ||
        (node.prop === 'font-size' && /^0(?:px)?$/.test(node.value)) ||
        (node.prop === 'opacity' && node.value === '0')),
  );

/** The raw selectors behind a selector of the kit; a name in the middle of one is written out as `:is()`. */
const rawSelectors = (selector: string): string[] => {
  const whole = catalog.get(selector)?.selectors;
  if (whole) return [...whole];
  return [
    selector.replaceAll(/:--[\w-]+/g, (name) => {
      const raw = catalog.get(name)?.selectors;
      return raw ? `:is(${raw.join(', ')})` : name;
    }),
  ];
};

/** The last compound of a selector: the element that the rule hides. */
const subjectOf = (selector: string): Node[] => {
  const [first] = selectorParser().astSync(selector).nodes;
  const nodes = first?.nodes ?? [];
  return nodes.slice(nodes.findLastIndex((node) => node.type === 'combinator') + 1);
};

const NAMING = new Set(['class', 'id', 'attribute']);
/** An inline style tells how an element looks, not what it is: Codeforces centres a heading and a warning alike. */
const isStyle = (node: Node): boolean => node.type === 'attribute' && node.attribute === 'style';

/**
 * Whether the hidden element is found by its place or its tag alone. Such a rule hides whatever Codeforces puts in
 * that place next: a message, a warning, a button.
 */
const namesNothing = (selector: string): boolean => {
  const named = (node: Node): boolean =>
    (NAMING.has(node.type) && !isStyle(node)) ||
    (node.type === 'pseudo' &&
      (node.value.startsWith('::') ||
        (/^:(?:is|where)$/.test(node.value) && node.nodes.every((inner) => namedSubject(inner.toString())))));
  const namedSubject = (inner: string): boolean => subjectOf(inner).some(named);
  return !namedSubject(selector);
};

/** An element of ours: the element it stands in, or stands next to, has a class of ours. */
const isOwn = (selector: string): boolean => /\.oc-[\w-]+[^\s>+~]*(?:\s*[>+~]\s*|\s+)[^\s>+~]*$/.test(selector);

const isBound = (selector: string): boolean => selector.includes('[data-oc-rest]');

/** Rules that hide an element without a name, each with the reason why nothing of the site can be lost. */
const HARMLESS: readonly (readonly [selector: RegExp, reason: string])[] = [
  [
    /^#pageContent table\.table-form:not\(\.commentReplyForm \*\) > \* > tr > td:empty$/,
    'an empty cell, and no cell is a column on a phone',
  ],
  [/^\[data-oc-editor-waits\] > div$/, 'the edit of a comment until its text is there, at most 5 seconds'],
  [/(?:> |\s)w?br(?:\W.*)?$/, 'A line break holds nothing.'],
  [/> hr$/, 'A line holds nothing.'],
  [/\.compact-problemset > div\[style\^='border-top'\]$/, 'A line of 1em; the box around it is the whole of it.'],
  [
    /:not\(\[data-oc-heading='label'\]\)/,
    'page-heading marks every centred line that says more than the head row, and that line stays.',
  ],
  [/> div\[style\*='right:0'\]$/, 'Size 0 hides the spaces between the vote and the revisions, which have their size.'],
  [/\[data-oc-comment-head\] > span\[style\*='top: 2px'\]$/, 'The star, shown when its comment is under the pointer.'],
  [
    /\.previewBody > div:has\(\+ \.comment-content\)$/,
    'The words "Comment preview:"; an error has no preview after it.',
  ],
  [/\simg$/, 'An icon beside its own words, which stay; `lab lost` checks the tooltips of icons.'],
  [/\si$/, 'An empty element that draws an icon.'],
  [
    /#footer > div:nth-child\(4\):not\(\.smaller\)$/,
    'Size 0 hides the words between links in Desk; the parts have their own size.',
  ],
  [/\.topic\[data-oc-post-unfinished\] > div/, 'Only until the parser has read the whole post.'],
  [/^#footer\[data-oc-footer-unfinished\] > div$/, 'Only until the parser has read the whole footer.'],
  [
    /\.right-meta li:last-child > a:first-child:not\(:last-child\)$/,
    'The icon link; the same link with its count follows.',
  ],
  [/\.comment-no-indent span$/, 'The depth marks of a flat thread.'],
  [/\.avatar > div$/, 'The name under a picture; the same handle stands in the head of the comment.'],
  [
    /\.comment-table \.info (?:\.item > a|> span:not)/,
    'The tools of a comment, shown when it is under the pointer or holds the focus.',
  ],
  [/\.info\.reply > a:first-of-type:not\(:last-of-type\)$/, 'The arrow link; the same link in words follows it.'],
  [/data-oc-contest-all-in-hero/, 'Set only once every contest of the table stands in the large card.'],
  [
    /data-oc-contest-sub\] > a:nth-of-type\(n \+ 4\)/,
    'Writers after the third; the count of the others stands beside them.',
  ],
  [/tr:not\(\[data-contestid\]\)/, 'The head row of the table; every card names its own values.'],
  [
    /span:has\(> img\.delete-resource-link\)$/,
    'The holder of the cross, shown when its line is under the pointer or holds the focus.',
  ],
  [/div:has\(> a\.switchToMobile\)$/, 'Size 0 hides the separator before the link, which has its own size.'],
  [
    /_FilterByTagsFrame_difficulty'\] > label > span$/,
    'Size 0 hides the dash between the two fields, which have their own size.',
  ],
  [/div\.info > h2$/, 'The handle over the settings, which the bar and the head row name.'],
  [
    /data-oc-friends-(?:table|group)/,
    'The groups of friends draw the same people with head, number and star of their own.',
  ],
  [/\.top-contributed/, 'The box shows six people and opens on a press.'],
  [/\.recent-actions\[data-oc-short-list\] li:nth-child/, 'Later rows wait for "Show 15 more".'],
  [/p\.CaptionCont > label$/, 'The arrow of the select list, drawn by us.'],
  [
    /\.rtable:not\(\[data-oc-contest-box\]\) th\)?:nth-/,
    'The heads of a small table with several columns; the title of the box names what it lists.',
  ],
  [
    /\.bottom-links\)? td:first-child\)?$/,
    'Size 0 hides the bars between the links; native-line-rest keeps other words.',
  ],
  [
    /\.virtual-contests \.rtable td:nth-child\(3\)/,
    'The cross of a virtual contest, shown when its row is under the pointer or holds the focus.',
  ],
  [
    /data-oc-submit-part='(?:message-row|source)'\] > (?:td|div):first-child$/,
    'The empty cell before a message and the empty holder of the editor.',
  ],
  [
    /div\.notice\[data-oc-problem-limits\] > div$/,
    'The line for standard input and output; problem-limits-line shows it when a problem uses files.',
  ],
  [/\.problems td\.act > span$/, 'The tools of a problem row, shown when it is under the pointer or holds the focus.'],
  [
    /\.oc-check__place > form > \w+:not\(\[data-oc-check\]\)$/,
    'The form around the check of the site: the submit box beside it has every field.',
  ],
  [/\.oc-contest-handles > a/, 'Writers after the third; the count of the others stands beside them.'],
  [/\[data-oc-(?:row-tags|tags-shown='\d')\] > a/, 'The tags that do not fit; the "+2" of the row opens them all.'],
  [/\.usertalks \.avatar > a:not\(\.rated-user\)$/, 'The picture of a person whose handle stands beside it.'],
  [/\.usertalks tr:has\(> th\)$/, 'The heads of a talk that is drawn as messages.'],
  [/table\.problems\[data-oc-problem-columns\] tr:first-child > th/, 'The heads of columns that ours replace.'],
];

const rules = globSync('{skin/kit,features,components,ui}/**/*.css', { cwd: PLATFORM }).flatMap((file) => {
  const found: { selector: string; file: string }[] = [];
  postcss.parse(readFileSync(join(PLATFORM, file), 'utf8')).walkRules((rule) => {
    const isStepOfAnimation =
      rule.parent?.type === 'atrule' && 'name' in rule.parent && rule.parent.name.endsWith('keyframes');
    if (!hides(rule) || isStepOfAnimation) return;
    for (const selector of splitSelectorList(rule.selector).flatMap(rawSelectors))
      found.push({ selector, file: relative(PLATFORM, join(PLATFORM, file)) });
  });
  return found;
});

describe('rules that hide a part of Codeforces', () => {
  it('are found at all', () => {
    expect(rules.length).toBeGreaterThan(200);
    expect(basename(rules[0]?.file ?? '')).toMatch(/\.css$/);
  });

  it('name what they hide, or hide it only while the native-rest adapter finds nothing more in it', () => {
    const catchAll = rules.filter(
      ({ selector }) =>
        namesNothing(selector) &&
        !isBound(selector) &&
        !isOwn(selector) &&
        !HARMLESS.some(([known]) => known.test(selector)),
    );
    expect(catchAll.map(({ selector, file }) => `${file}: ${selector}`)).toEqual([]);
  });

  it('has no harmless entry that no rule needs', () => {
    const idle = HARMLESS.filter(
      ([known]) => !rules.some(({ selector }) => namesNothing(selector) && known.test(selector)),
    );
    expect(idle).toEqual([]);
  });
});
