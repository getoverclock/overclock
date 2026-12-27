import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { PNG } from 'pngjs';

import { REPO_DIR } from '../lab/paths';
import { ICON_FILE, ICON_SIZE, LOGO_DIR, LOGO_FILE, TOOLBAR_ICONS } from './pack';

const icons = dirname(ICON_FILE);
/** The first numbers of the ring in the logo that D255 replaced. */
const OLD_RING = 'M772 495.6';

describe('the icons (D255)', () => {
  it.each([...TOOLBAR_ICONS, ['128', ICON_SIZE] as const])('%s.png has its size', (name, size) => {
    const { width, height } = PNG.sync.read(readFileSync(join(icons, `${name}.png`)));
    expect([width, height]).toEqual([size, size]);
  });

  it.each(TOOLBAR_ICONS)('%s has a drawing made for its size', (name, size) => {
    const drawing = readFileSync(join(LOGO_DIR, `${name}.svg`), 'utf8');
    expect(drawing).toContain(`viewBox="0 0 ${String(size)} ${String(size)}"`);
  });

  it('are all drawn by icon.mts', () => {
    const drawn = [...TOOLBAR_ICONS.map(([name]) => name), '128'].map((name) => `${name}.png`);
    expect(readdirSync(icons).toSorted()).toEqual(drawn.toSorted());
  });

  it('leave the old logo nowhere', () => {
    const drawings = [LOGO_FILE, join(REPO_DIR, 'tools', 'store', 'compose.mts')];
    for (const page of ['welcome', 'popup']) drawings.push(join(REPO_DIR, 'src', 'entrypoints', page, 'index.html'));
    for (const file of drawings) expect(readFileSync(file, 'utf8'), file).not.toContain(OLD_RING);
  });
});
