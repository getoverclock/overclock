import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import { format, resolveConfig } from 'prettier';
import ts from 'typescript';

import { STORAGE_KEYS } from './storage-keys';
import { EXTENSION_DATA, PAGE_DATA, registeredKey, trimPageStorage } from './stored-data';

const SRC = join(import.meta.dirname, '../..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

const parsed = new Map<string, ts.SourceFile>();
function sourceOf(file: string): ts.SourceFile {
  const known = parsed.get(file);
  if (known) return known;
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  parsed.set(file, source);
  return source;
}

/** The value that `name` has at the top level of `file`, followed through imports. */
function definitionOf(
  name: string,
  file: string,
): { node: ts.Expression | ts.FunctionDeclaration; file: string } | null {
  for (const statement of sourceOf(file).statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return { node: statement, file };
    if (ts.isVariableStatement(statement)) {
      const declaration = statement.declarationList.declarations.find(
        (one) => ts.isIdentifier(one.name) && one.name.text === name,
      );
      if (declaration?.initializer) return { node: declaration.initializer, file };
    }
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    const imported = bindings.elements.find((element) => element.name.text === name);
    if (!imported) continue;
    const from = statement.moduleSpecifier.text;
    const path = `${from.startsWith('@/') ? join(SRC, from.slice(2)) : join(dirname(file), from)}.ts`;
    return existsSync(path) ? definitionOf((imported.propertyName ?? imported.name).text, path) : null;
  }
  return null;
}

/** The key as text, with `*` for a part that is known only at run time; null when no part of it can be read here. */
function keyText(node: ts.Node, file: string): string | null {
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) return keyText(node.expression, file);
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node))
    return (
      node.head.text +
      node.templateSpans.map((span) => (keyText(span.expression, file) ?? '*') + span.literal.text).join('')
    );
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = keyText(node.left, file);
    return left === null ? null : left + (keyText(node.right, file) ?? '*');
  }
  if (ts.isIdentifier(node)) {
    const local = localConstant(node);
    if (local) return keyText(local, file);
    const found = definitionOf(node.text, file);
    return found && keyText(found.node, found.file);
  }
  if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
    const table = definitionOf(node.expression.text, file);
    let object: ts.Node | undefined = table?.node;
    while (object && (ts.isAsExpression(object) || ts.isSatisfiesExpression(object))) object = object.expression;
    if (!table || !object || !ts.isObjectLiteralExpression(object)) return null;
    const member = object.properties.find((one) => one.name?.getText() === node.name.text);
    return member && ts.isPropertyAssignment(member) ? keyText(member.initializer, table.file) : null;
  }
  if (ts.isCallExpression(node)) return keyText(node.expression, file);
  if (ts.isArrowFunction(node)) return ts.isBlock(node.body) ? null : keyText(node.body, file);
  if (ts.isFunctionDeclaration(node)) {
    const only = node.body?.statements[0];
    return only && ts.isReturnStatement(only) && only.expression ? keyText(only.expression, file) : null;
  }
  return null;
}

/** The initializer of a constant declared in a block around `node`. */
function localConstant(node: ts.Identifier): ts.Expression | undefined {
  for (let block: ts.Node = node; !ts.isSourceFile(block); block = block.parent) {
    if (!ts.isBlock(block)) continue;
    for (const statement of block.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      const found = statement.declarationList.declarations.find(
        (one) => ts.isIdentifier(one.name) && one.name.text === node.text,
      );
      if (found?.initializer) return found.initializer;
    }
  }
  return undefined;
}

interface Write {
  readonly area: 'extension' | 'page';
  readonly key: string | null;
  readonly file: string;
  readonly place: string;
}

function writesIn(file: string): Write[] {
  const writes: Write[] = [];
  const source = sourceOf(file);
  const add = (area: Write['area'], key: ts.Node | undefined, call: ts.Node): void => {
    const line = source.getLineAndCharacterOfPosition(call.getStart()).line + 1;
    writes.push({
      area,
      key: key ? keyText(key, file) : null,
      file: relative(SRC, file),
      place: `${relative(SRC, file)}:${line.toString()}: ${key?.getText() ?? call.getText()}`,
    });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const called = node.expression.getText();
      const [first] = node.arguments;
      const helper = PAGE_HELPERS[relative(SRC, file)];
      if (helper ? called === helper : /\bsetItem$/.test(called)) add('page', first, node);
      else if (called === 'updateStoredValue') add('extension', first, node);
      else if (/\bstorage\.(?:local|session|sync)\.set$/.test(called)) {
        const properties = first && ts.isObjectLiteralExpression(first) ? first.properties : [undefined];
        for (const property of properties) {
          const name = property?.name;
          add('extension', name && ts.isComputedPropertyName(name) ? name.expression : name, node);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return writes;
}

/** Small helpers that write the key a caller gives them: here the calls count, not the line inside. */
const PAGE_HELPERS: Readonly<Record<string, string>> = {
  // Its four kinds are registered as oc-code-for-reload:*, oc-note-for-reload:*, oc-comment-for-reload:* and oc-timer-for-reload:*.
  'core/features/reload-text.ts': 'keepForReload',
  'platforms/codeforces/contest-clock.ts': 'remember',
  'platforms/codeforces/features/problem-lists/contest-page.ts': 'writeHint',
  'platforms/codeforces/problem-layout.ts': 'writeCopy',
  'platforms/codeforces/ui/side-sheet-resize.ts': 'keepCopy',
  'platforms/codeforces/skin/adapters/ratings/place-memory.ts': 'write',
  // Its one kind is registered as oc-popup-text:*.
  'platforms/codeforces/skin/adapters/popup-texts.ts': 'writeKept',
};

/** Writes whose key only runs know, each with the reason why no unregistered key can come from it. */
const READ_BY_EYE: Readonly<Record<string, string>> = {
  'core/availability/page-start.ts': 'oc-paused and oc-flags, see pageCopyOf',
  'core/storage/cache.ts': 'every key starts with cache:',
  'core/storage/stored-value.ts': 'the calls of updateStoredValue are read',
  'platforms/codeforces/backup.ts': 'only the keys that parseBackup knows',
  'platforms/codeforces/dev/dev-bridge.ts': 'development builds only',
  'platforms/codeforces/kept-comments.ts': 'olderComment: beside the key that is read',
  'platforms/codeforces/notes/saved-notes.ts': 'note: keys that were just deleted',
  'platforms/codeforces/problem-layout.ts': 'the keys in RATIOS',
  'platforms/codeforces/ratings/early-switch.ts': 'the names of its two callers, without data-',
  'platforms/codeforces/request-pace.ts': 'REST_KEY and BACKGROUND_AT_KEY',
  'platforms/codeforces/skin/adapters/popup-texts.ts': 'every key starts with PREFIX',
};

/** The file that writes a key which the reader above cannot tell. */
const WRITTEN_BY: Readonly<Record<string, string>> = {
  'cache:*': 'core/storage/cache.ts',
  'olderComment:*': 'platforms/codeforces/kept-comments.ts',
  'oc-paused': 'core/availability/page-start.ts',
  'oc-flags': 'core/availability/page-start.ts',
  'oc-timer-for-reload:*': 'core/features/reload-text.ts',
  'oc-code-for-reload:*': 'core/features/reload-text.ts',
  'oc-note-for-reload:*': 'core/features/reload-text.ts',
  'oc-comment-for-reload:*': 'core/features/reload-text.ts',
  'oc-request-rest': 'platforms/codeforces/request-pace.ts',
  'oc-background-at': 'platforms/codeforces/request-pace.ts',
  'oc-popup-text:*': 'platforms/codeforces/skin/adapters/popup-texts.ts',
  'oc-desk-ratio': 'platforms/codeforces/problem-layout.ts',
  'oc-bench-ratio': 'platforms/codeforces/problem-layout.ts',
  'oc-samples-ratio': 'platforms/codeforces/problem-layout.ts',
  'oc-place-pictures-off': 'platforms/codeforces/ratings/early-switch.ts',
  'oc-organization-card-off': 'platforms/codeforces/ratings/early-switch.ts',
};

/**
 * Whose data each key holds. Several people can use one browser, one after the other: what says something about one
 * account needs its handle, and its reader compares that handle with `currentHandle()` (D299).
 */
const WHOSE: Readonly<Record<string, readonly string[]>> = {
  'one account, handle in the key': [
    'timer:*',
    'draft:*',
    'acceptedDraft:*',
    'openSubmit:*',
    'rankRecord:*',
    'shareCardTurnedOn:*',
    'ability:*',
    'today2:*',
    'oc-code-for-reload:*',
    'oc-timer-for-reload:*',
  ],
  'one account, handle in the value': [
    // Whose the drafts of versions 1 and 2 are, which have no handle in their key.
    'draftOwner:*',
    'keptComment:*',
    'olderComment:*',
    'recent',
    'live',
    'lastFail',
    'unsentFavourite',
    'people',
    'peoplePictures',
    'oc-bar-handle',
    'oc-own-rating',
    'oc-replay-button-until',
    'oc-own-places',
    'oc-friend-list',
    'oc-registered-contests',
    'oc-new-entry-link',
    'oc-virtual-run-ends-at',
    'oc-contest-clock:*',
    'oc-contest-rank:*',
    'oc-contest-debrief:*',
    'oc-popup-text:*',
    'oc-comment-for-reload:*',
  ],
  // The keys of answers about a person hold the handle, such as cache:user3:<handle>. Ratings of places and round times are public.
  'public, or one account with its handle': ['cache:*', 'oc-ratings-places', 'oc-round-times'],
  // Written or chosen here on purpose. Another account in this browser sees it.
  'this browser, by its person': [
    'note:*',
    'noteReviews',
    'noteFolds',
    'kept:*',
    'userThemes',
    'settings',
    'practiceChoices',
    'practiceUi',
    'closedFriendGroups',
    'shareCard',
    'oc-friends-page',
    'oc-contest-grid',
    'oc-code-size',
    'oc-aside-open:*',
    'oc-note-for-reload:*',
    'editorSubmit',
    'editorSubmitWaiting',
  ],
  'this browser': [
    'seenPosts',
    'homeVisit',
    'submissionReads',
    'verdictSounds',
    'contestSounds',
    'homeMarkDrawing',
    'fullScreenHints',
    'leftZen',
    'cleanedAt',
    'telemetry',
    'pause',
    'remoteFlags',
    'picturePacks',
    'pictureOfferClosed',
    'verdictBadge',
    'verdictNotifications',
    'stateBeforeFullScreen:*',
    'oc-api-sent-at',
    'oc-request-rest',
    'oc-background-at',
    'oc-last-contest',
    'oc-has-ability',
    'oc-contest-ends-at',
    'oc-comment-posted',
    'oc-practice-scroll',
    'oc-import-result',
    'oc-dev-*',
  ],
  public: [
    'organizationIndex',
    'writerCards',
    'oc-contest-plans',
    'oc-ratings-countries',
    'oc-ratings-cities',
    'oc-contest-unrated:*',
  ],
};

/** A copy repeats a setting, which belongs to the browser. */
const whoseIs = (key: string, { kind }: { readonly kind: string }): string =>
  Object.keys(WHOSE).find((whose) => WHOSE[whose]?.includes(key)) ??
  (kind === 'copy' ? 'this browser, by its person' : '');

const DOC = join(import.meta.dirname, '../../../docs/stored-data.md');

/** docs/stored-data.md, made from the registry and the writes that were found. */
async function storedDataPage(writes: readonly Write[]): Promise<string> {
  const rows = (data: typeof EXTENSION_DATA, area: Write['area']): string[] =>
    Object.entries(data).map(([key, entry]) => {
      const files = writes
        .filter((write) => write.area === area && write.key !== null && registeredKey(data, write.key) === key)
        .map(({ file }) => file);
      const owner = WRITTEN_BY[key] ?? files.toSorted()[0] ?? '';
      const limit = entry.kind === 'work' ? 'Only the person deletes it' : entry.ends;
      return `| \`${key}\` | ${entry.kind} | ${whoseIs(key, entry)} | ${limit} | \`src/${owner}\` |`;
    });
  const HEAD = ['| Key | Kind | Whose | Limit and end | Written by |', '| --- | --- | --- | --- | --- |'];
  const page = [
    '# Everything that Overclock stores',
    'This page is made from `src/platforms/codeforces/stored-data.ts`. Do not edit it by hand. After a change there, run `pnpm vitest run src/platforms/codeforces/stored-data.test.ts -u`.',
    '**A new key needs a line in that file** with its kind, its limit and what ends it, and a place in `WHOSE` of `stored-data.test.ts`. Without them the test fails.',
    '**Several people can use one browser.** What says something about one account holds its handle, in the key or in the value, and only that account sees it (D299). Notes, themes and settings belong to the browser: every account in it sees them.',
    '- **work:** what a person made. No cleanup and no Clear button may touch it.\n- **cache:** can be read again from Codeforces. Clear cached data deletes it.\n- **state:** a small note of Overclock to itself.\n- **copy:** repeats a setting, for a page that draws before extension storage answers.',
    'What each key holds, in the words for people, is in [privacy.md](privacy.md). When the cleanup runs is in [architecture.md](architecture.md#storage-and-cache).',
    '## Storage of the extension',
    [...HEAD, ...rows(EXTENSION_DATA, 'extension')].join('\n'),
    "## Storage of the site\n\nCodeforces' own `localStorage` and `sessionStorage`. The 5 MB of `localStorage` are shared with Codeforces, so nothing here may grow for ever.",
    [...HEAD, ...rows(PAGE_DATA, 'page')].join('\n'),
  ].join('\n\n');
  return format(page, { ...(await resolveConfig(DOC)), parser: 'markdown' });
}

describe('stored data', () => {
  const writes = sourceFiles(SRC).flatMap(writesIn);

  it('is written only under registered keys', () => {
    const unknown = writes.filter(
      ({ area, key }) => key !== null && !registeredKey(area === 'page' ? PAGE_DATA : EXTENSION_DATA, key),
    );
    expect(unknown.map(({ place }) => place)).toEqual([]);
  });

  it('has no write whose key nobody checked', () => {
    const unread = writes.filter(({ key, file }) => key === null && !(file in READ_BY_EYE));
    expect(unread.map(({ place }) => place)).toEqual([]);
    const files = new Set(writes.filter(({ key }) => key === null).map(({ file }) => file));
    expect(Object.keys(READ_BY_EYE).filter((file) => !files.has(file))).toEqual([]);
  });

  it('is registered only while something writes it', () => {
    const used = new Set([
      ...Object.keys(WRITTEN_BY),
      ...writes.map(({ area, key }) => key && registeredKey(area === 'page' ? PAGE_DATA : EXTENSION_DATA, key)),
    ]);
    expect([...Object.keys(EXTENSION_DATA), ...Object.keys(PAGE_DATA)].filter((key) => !used.has(key))).toEqual([]);
  });

  it('says for each key whose data it holds', () => {
    const entries = Object.entries({ ...EXTENSION_DATA, ...PAGE_DATA });
    expect(entries.filter(([key, entry]) => !whoseIs(key, entry)).map(([key]) => key)).toEqual([]);
    const named = Object.values(WHOSE).flat();
    expect(new Set(named).size).toBe(named.length);
    expect(named.filter((key) => !entries.some(([known]) => known === key))).toEqual([]);
  });

  it('is listed in docs/stored-data.md with its limit, its end and the file that writes it', async () => {
    const page = await storedDataPage(writes);
    expect(page).not.toContain('`src/`');
    await expect(page).toMatchFileSnapshot(DOC);
  });

  it('knows every key of STORAGE_KEYS', () => {
    const keys = Object.entries(STORAGE_KEYS).map(([name, key]) =>
      typeof key === 'string'
        ? key
        : (key as (part: string | Date, other: string) => string)(name === 'todayPlan' ? new Date() : 'x', 'x'),
    );
    expect(keys.filter((key) => !registeredKey(EXTENSION_DATA, key))).toEqual([]);
  });
});

describe('trimPageStorage', () => {
  it('keeps the newest contests and every other key', () => {
    localStorage.clear();
    for (let id = 1; id <= 130; id++) localStorage.setItem(`oc-contest-unrated:${String(id)}`, '1');
    localStorage.setItem('csrf-of-the-site', 'x');
    localStorage.setItem('oc-theme', 'nord');
    trimPageStorage(localStorage);
    expect(localStorage).toHaveLength(102);
    expect(localStorage.getItem('oc-contest-unrated:30')).toBeNull();
    expect(localStorage.getItem('oc-contest-unrated:31')).toBe('1');
    expect(localStorage.getItem('csrf-of-the-site')).toBe('x');
    localStorage.clear();
  });
});
