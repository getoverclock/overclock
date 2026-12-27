import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import postcss from 'postcss';
import ts from 'typescript';

const SRC = join(import.meta.dirname, '../..');

/** Classes with the code font, or of one kind of an element with it, that hold no code and no exact name, or that stand inside a marked element. */
const NEEDS_NO_MARK: Readonly<Record<string, string>> = {
  'oc-editor__layer': 'stands in the root of the code box, which is marked',
  'oc-lc': 'a line of highlightSource, whose holder is a pre',
  'oc-contest-hero__count': 'digits of a countdown',
  'oc-contest-next__count': 'digits of a countdown',
  'oc-contest-grid__numbers': 'numbers',
  'oc-run__time': 'time and memory',
  'oc-practice__open-facts': 'a date and a count in words',
  'oc-pi-whose': 'words around a handle',
  'oc-card-cell-note': 'a date in words',
  'oc-late-note': 'a date in words',
  'oc-pagestate__meta': 'the address of a page that was not found',
  'oc-zen-paste': 'a button with words',
  'oc-zen-letter': 'stands in the row of letters, which is marked',
  'oc-notes__plain': 'stands in the body of a note, which is marked',
  'oc-mark--key': 'a mark of the legend, without a letter',
  'oc-contest-grid__cell': 'shows numbers only',
};

/** Tags that `el` marks by itself. */
const EXACT_TAGS = new Set(['code', 'kbd', 'pre', 'textarea']);

const filesOf = (ending: string): string[] =>
  readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith(ending) && !/\.test\.ts$|\.generated\./.test(name))
    // The welcome page and the popup are pages of the extension, which Chrome does not translate.
    .filter((name) => !name.startsWith('entrypoints'))
    .map((name) => join(SRC, name));

/** Our classes that a stylesheet gives the code font or the line breaks of code. Tags in {@link EXACT_TAGS} are out. */
function codeClasses(css: string): string[] {
  const classes: string[] = [];
  postcss.parse(css).walkDecls(({ prop, value, parent }) => {
    const isCode =
      (prop.startsWith('font') && value.includes('mono')) ||
      (prop === 'white-space' && /^(pre|pre-wrap|break-spaces)$/.test(value));
    if (!isCode || !(parent instanceof postcss.Rule)) return;
    for (const selector of parent.selectors) {
      const last = selector.split(/[\s>+~]+/).at(-1) ?? '';
      if (!EXACT_TAGS.has(/^[a-z]*/.exec(last)?.[0] ?? ''))
        classes.push(...(last.match(/(?<=\.)oc-[\w-]+/g)?.slice(-1) ?? []));
    }
  });
  return classes;
}

/** The places of `source` that make an element of class `name` without the mark. */
function unmarkedPlaces(source: ts.SourceFile, name: string): number[] {
  const hasClass = new RegExp(String.raw`(?<![\w-])${name}(?![\w-])`);
  const needsNoMark = new RegExp(String.raw`(?<![\w-])(${Object.keys(NEEDS_NO_MARK).join('|')})(?![\w-])`);
  const places: number[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'el') {
      const [tag, attributes] = node.arguments;
      const classOf =
        attributes && ts.isObjectLiteralExpression(attributes)
          ? attributes.properties.find((property) => property.name?.getText(source) === 'class')
          : undefined;
      const isMarked =
        (tag !== undefined && ts.isStringLiteral(tag) && EXACT_TAGS.has(tag.text)) ||
        (ts.isCallExpression(node.parent) && node.parent.expression.getText(source) === 'keepUntranslated');
      const names = classOf?.getText(source) ?? '';
      if (hasClass.test(names) && !needsNoMark.test(names) && !isMarked)
        places.push(source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return places;
}

const parse = (file: string, text: string): ts.SourceFile =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);

describe('code and exact text on a page that Chrome translates', () => {
  const classes = [...new Set(filesOf('.css').flatMap((file) => codeClasses(readFileSync(file, 'utf8'))))];
  const sources = filesOf('.ts').map((file) => ({ file, text: readFileSync(file, 'utf8') }));

  it('sees a new code surface that has no mark', () => {
    expect(
      codeClasses('.oc-a { & .oc-new { font: var(--oc-text-mono); } } .oc-diff pre { white-space: pre; }'),
    ).toEqual(['oc-new']);
    const planted = (code: string): number[] => unmarkedPlaces(parse('new.ts', code), 'oc-new');
    expect(planted("el('div', { class: 'oc oc-new' }, code);")).toEqual([1]);
    expect(planted("keepUntranslated(el('div', { class: `oc-new ${look}` }, code));")).toEqual([]);
    expect(planted("el('pre', { class: 'oc-new' }, code);")).toEqual([]);
    expect(classes).toEqual(
      expect.arrayContaining(['oc-test-field__text', 'oc-from-editor__code', 'oc-editor__layer']),
    );
  });

  it.each(classes.filter((name) => !(name in NEEDS_NO_MARK)))('%s is made with keepUntranslated', (name) => {
    const places = sources
      .filter(({ text }) => text.includes(name))
      .flatMap(({ file, text }) =>
        unmarkedPlaces(parse(file, text), name).map((line) => `${relative(SRC, file)}:${line}`),
      );
    expect(places, 'Wrap the element in keepUntranslated, or name its class here with the reason.').toEqual([]);
  });

  it('makes no code element past el, which marks it', () => {
    const makers = sources
      .filter(({ text }) =>
        /createElement\(\s*['"](pre|code|textarea)['"]|<(pre|code|textarea)[\s>]/.test(
          text.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''),
        ),
      )
      .map(({ file }) => relative(SRC, file));
    expect(makers).toEqual([
      'core/markdown-editor/clipboard.ts',
      'platforms/codeforces/features/comment-editor/native-form.ts',
    ]);
  });

  it('names no class that is gone', () => {
    expect(Object.keys(NEEDS_NO_MARK).filter((name) => !sources.some(({ text }) => text.includes(name)))).toEqual([]);
  });
});
