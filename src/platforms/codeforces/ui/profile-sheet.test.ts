import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { cornerClearOf, sheetLeft } from './profile-sheet';

const CODEFORCES = join(import.meta.dirname, '..');
const read = (file: string): string => readFileSync(join(CODEFORCES, file), 'utf8');

/** A window of `width` by `height`; happy-dom has no layout. */
function windowOf(width: number, height: number): void {
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(width);
  vi.stubGlobal('innerHeight', height);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('one frame for the three profile sheets', () => {
  it.each(['features/profile-insights/customize-sheet.ts', 'ui/profile-sheet.ts'])(
    '%s takes its head, body and foot from sheetParts',
    (file) => {
      expect(read(file)).toMatch(/\bsheetParts\(/);
      expect(read(file)).toContain('oc-popover ${PROFILE_SHEET_CLASS}');
    },
  );

  it.each(['features/profile-card/card-picker.ts'])('%s is a stylePicker with no sheet of its own', (file) => {
    expect(read(file)).toMatch(/\bstylePicker</);
    expect(read(file)).not.toContain('oc-popover');
  });

  it.each(['skin/kit/profile.css', 'skin/kit/chart.css', 'features/profile-insights/profile-insights.css'])(
    '%s sets no frame or check mark of its own',
    (file) => {
      expect(read(file)).not.toMatch(/#?oc-card-style(?:-(?:head|foot|option|check|done|title))?[ .[{]/);
      expect(read(file)).not.toMatch(/\.oc-profile-sheet__(?:head|title|option|check|name|preview)/);
    },
  );
});

describe('where a sheet goes', () => {
  const size = { width: 420, height: 300 };

  it('ends at the block, and is centred in a window with little room beside it', () => {
    windowOf(1440, 900);
    expect(sheetLeft(420, 1340)).toBe(920);
    expect(sheetLeft(420, 1500)).toBe(1440 - 8 - 420);
    windowOf(360, 800);
    expect(sheetLeft(328, 336)).toBe(16);
  });

  it.each([
    ['on its first side when both have room', new DOMRect(100, 400, 1000, 100), 'above', { left: 680, top: 92 }],
    ['on the other side when the first has none', new DOMRect(100, 100, 1000, 200), 'above', { left: 680, top: 308 }],
    ['beside a tall narrow block', new DOMRect(100, 100, 600, 700), 'below', { left: 708, top: 100 }],
    ['before a tall block at the right edge', new DOMRect(800, 100, 600, 700), 'below', { left: 372, top: 100 }],
    [
      'over the end with the most room when none fits',
      new DOMRect(100, 60, 1200, 700),
      'above',
      { left: 880, top: 592 },
    ],
    [
      'over the start when the block runs past the window',
      new DOMRect(100, 250, 1200, 900),
      'below',
      { left: 880, top: 8 },
    ],
  ] as const)('goes %s', (_, block, first, corner) => {
    windowOf(1440, 900);
    expect(cornerClearOf(block, size, first)).toEqual(corner);
  });
});
