import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(import.meta.dirname, '..');
const HEX = /(?<=['"`(\s,:])#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})(?=['"`,)\s])/i;
const COLOR_FUNCTION = /\b(?:rgba?|hsla?|oklch)\(|color\(display-p3/;
const LINE_MARKER = '// color-literal-ok:';

/** Files and folders that may hold color literals, each with the reason. Paths are relative to src/. */
const EXEMPT: Readonly<Record<string, string>> = {
  'themes/vivid.ts': 'color math: builds `color(display-p3 ...)` values from numbers',
  'themes/contrast-guard.ts': 'color math: writes the readable color it computed as `rgb()`',
  'platforms/codeforces/ranks.ts': 'Codeforces rank colors, which Classic keeps as they are',
  'platforms/codeforces/themes/palette-css.ts': 'generates the theme CSS, shadows included',
  'platforms/codeforces/dev/design-audit.ts': 'dev-only audit overlay that must stand out from every theme',
  'platforms/codeforces/features/live-verdict/verdict-signals.ts':
    'status colors for the toolbar badge and the tab icon, which the browser draws outside every page theme',
  'platforms/codeforces/promotion/moment-colors.ts':
    'all colors of the rank up moment, which is the same dark room or white paper under every theme',
  'platforms/codeforces/features/share-card/posters/drawing/color.ts':
    'colors of the share card, a picture that looks the same under every theme',
  'entrypoints/popup/': 'the extension popup is not drawn on Codeforces and has its own styles',
  'entrypoints/welcome/':
    'the welcome page is not drawn on Codeforces, and its small Classic picture has the colors of Codeforces',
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

function colorLiterals(file: string): string[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line, i) =>
      !isComment(line) && !line.includes(LINE_MARKER) && (HEX.test(line) || COLOR_FUNCTION.test(line))
        ? [`src/${relative(SRC, file)}:${i + 1}: ${line.trim()}`]
        : [],
    );
}

const isExempt = (file: string): boolean =>
  Object.keys(EXEMPT).some((path) => relative(SRC, file) === path || relative(SRC, file).startsWith(path));

describe('color literals', () => {
  it('appear in no TypeScript file that draws on Codeforces: colors come from CSS role variables', () => {
    const hits = sourceFiles(SRC)
      .filter((file) => !isExempt(file))
      .flatMap(colorLiterals);
    expect(hits).toEqual([]);
  });

  it('keeps every exempt file on the list only while it still needs it', () => {
    const stale = Object.keys(EXEMPT).filter(
      (path) => !path.endsWith('/') && (!existsSync(join(SRC, path)) || colorLiterals(join(SRC, path)).length === 0),
    );
    expect(stale).toEqual([]);
  });

  it('finds hex and color functions but not ids, selectors or comments', () => {
    const hits = (line: string): boolean => !isComment(line) && (HEX.test(line) || COLOR_FUNCTION.test(line));
    expect(hits("fill: '#ef4444',")).toBe(true);
    expect(hits('`#abc`')).toBe(true);
    expect(hits("const shadow = 'rgb(0 0 0 / 40%)';")).toBe(true);
    expect(hits("querySelector('#pageContent')")).toBe(false);
    expect(hits("querySelector('#bad-row')")).toBe(false);
    expect(hits('const url = `${base}#section`;')).toBe(false);
    expect(hits(' * such as 2297B, 1915F1 or #1915.')).toBe(false);
    expect(hits('const parsed = parseRgb(value);')).toBe(false);
  });
});
