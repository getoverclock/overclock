import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(import.meta.dirname, '..', '..', '..', '..');
const COMPONENT_DIR = 'platforms/codeforces/components/user-handle/';

const PROFILE_HREF_FROM_TEMPLATE = /[`'"]\/profile\/\$\{/;
const PROFILE_HREF_FROM_CONCAT = /['"]\/profile\/['"]\s*\+/;
const RATED_USER_CLASS = /class[^\n]*['"`][^'"`]*\brated-user\b/;
const RANK_CLASS_FROM_TEMPLATE = /['"`]user-\$\{/;
const HAND_BUILT_HANDLE = [
  PROFILE_HREF_FROM_TEMPLATE,
  PROFILE_HREF_FROM_CONCAT,
  RATED_USER_CLASS,
  RANK_CLASS_FROM_TEMPLATE,
];

const SELECTOR_CALL_ARGUMENT =
  /\b(?:querySelectorAll|querySelector|closest|matches)\s*(?:<[^>]*>)?\(\s*(['"`])(?:(?!\1).)*\1/g;
const SELECTOR_PROPERTY = /\bselector:\s*(['"`])(?:(?!\1).)*\1/g;

/** Files whose profile links are not handles, each with the reason. Paths are relative to src/. */
const ALLOWED: Readonly<Record<string, string>> = {
  'platforms/codeforces/features/site-header/user-menu.ts':
    'the "Profile" item of the account menu: an icon and a fixed label, not a handle',
  'platforms/codeforces/features/command-palette/commands.ts':
    'palette commands that open sections of the own profile, with fixed titles',
  'platforms/codeforces/people/ratings-page.fixture.ts': 'a page of Codeforces for tests, with invented people',
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

function isComment(line: string): boolean {
  const text = line.trim();
  return text.startsWith('//') || text.startsWith('/*') || text.startsWith('*');
}

function buildsHandleByHand(line: string): boolean {
  if (isComment(line)) return false;
  const written = line.replace(SELECTOR_CALL_ARGUMENT, '').replace(SELECTOR_PROPERTY, '');
  return HAND_BUILT_HANDLE.some((pattern) => pattern.test(written));
}

function handBuiltHandles(file: string): string[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line, i) => (buildsHandleByHand(line) ? [`src/${relative(SRC, file)}:${i + 1}: ${line.trim()}`] : []));
}

const isAllowed = (file: string): boolean => relative(SRC, file) in ALLOWED;

describe('user handles', () => {
  it('are printed only through renderUserHandle: no other file builds a profile link or a rank class by hand', () => {
    const hits = sourceFiles(SRC)
      .filter((file) => !relative(SRC, file).startsWith(COMPONENT_DIR) && !isAllowed(file))
      .flatMap(handBuiltHandles);
    expect(hits).toEqual([]);
  });

  it('keeps every allowed file on the list only while it still links to a profile', () => {
    const stale = Object.keys(ALLOWED).filter(
      (path) => !existsSync(join(SRC, path)) || handBuiltHandles(join(SRC, path)).length === 0,
    );
    expect(stale).toEqual([]);
  });

  it('finds links and rank classes an element gets, but not selectors that read native handles', () => {
    expect(buildsHandleByHand('href: `/profile/${row.handle}`,')).toBe(true);
    expect(buildsHandleByHand("const href = '/profile/' + handle;")).toBe(true);
    expect(buildsHandleByHand("el('a', { class: 'rated-user user-red' }, handle)")).toBe(true);
    expect(buildsHandleByHand('class: `user-${rank}`,')).toBe(true);
    expect(buildsHandleByHand("row.querySelector('.status-party-cell a.rated-user')")).toBe(false);
    expect(buildsHandleByHand('chooser?.querySelector<HTMLAnchorElement>(\'a[href^="/profile/"]\')')).toBe(false);
    expect(buildsHandleByHand("link.closest('a.rated-user')")).toBe(false);
    expect(buildsHandleByHand('  selector: "#sidebar a.rated-user[href^=\'/profile/\']",')).toBe(false);
    expect(buildsHandleByHand(' * Prints `/profile/${handle}` as a link.')).toBe(false);
  });
});
