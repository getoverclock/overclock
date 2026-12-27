// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { savedPages } from './server';

const dir = mkdtempSync(join(tmpdir(), 'oc-saved-pages-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function writeIndex(...names: string[]): void {
  const pages = Object.fromEntries(
    names.map((name) => [name, { path: `/${name}`, file: `${name}.html`, status: 200 }]),
  );
  for (const name of names) writeFileSync(join(dir, `${name}.html`), '');
  writeFileSync(join(dir, 'index.json'), JSON.stringify({ vars: {}, pages }));
}

describe('savedPages', () => {
  it('finds a page saved after the mirror started', () => {
    writeIndex('home');
    const find = savedPages(dir);
    expect(find('/profile')).toBeUndefined();
    writeIndex('home', 'profile');
    expect(find('/profile')).toBe(join(dir, 'profile.html'));
    expect(find('/home')).toBe(join(dir, 'home.html'));
  });

  it('does not find a page whose file is gone, which would stop the mirror', () => {
    writeIndex('home');
    rmSync(join(dir, 'home.html'));
    expect(savedPages(dir)('/home')).toBeUndefined();
  });
});
