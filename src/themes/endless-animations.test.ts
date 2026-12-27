import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(import.meta.dirname, '..');
/** Each shows that something loads or is judged, and goes away with it. */
const SIGNS_OF_WORK = ['oc-spin', 'oc-shimmer', 'oc-verdict-spin', 'oc-palette-spin'];
/** The caret in the picture of the search on the welcome page still blinks for ever. */
const KNOWN = 'entrypoints/welcome/style.css: blink';

it('no animation is endless but the signs of work, so an open page comes to rest', () => {
  const endless = globSync('**/*.css', { cwd: SRC }).flatMap((file) =>
    [...readFileSync(join(SRC, file), 'utf8').matchAll(/animation:\s*([\w-]+)[^;]*\binfinite\b/g)].map(
      ([, name = '']) => ({ file, name }),
    ),
  );
  expect(endless.length).toBeGreaterThan(0);
  expect(
    endless.filter(({ name }) => !SIGNS_OF_WORK.includes(name)).map(({ file, name }) => `${file}: ${name}`),
  ).toEqual([KNOWN]);
});
