import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PROBE_THEMES, probeStylesheet } from '../../tools/lab/probe-themes';
import { PALETTE_THEMES } from './palette-themes';
import { type BaseColors, readableColors } from './theme-model';

const SRC_DIR = join(import.meta.dirname, '..');
const probes = Object.values(PROBE_THEMES).flatMap((sides) => Object.values(sides));

function shippedFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return shippedFiles(path);
    return /\.(ts|css|html|json)$/.test(entry.name) && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

describe('lab probe themes', () => {
  it('are not in the theme registry', () => {
    const ids = new Set(PALETTE_THEMES.map((theme) => theme.id));
    expect(probes.filter((probe) => ids.has(probe.id))).toEqual([]);
  });

  it('are not reachable from any shipped source file', () => {
    const offenders = shippedFiles(SRC_DIR).filter((file) => {
      const text = readFileSync(file, 'utf8');
      return text.includes('tools/lab') || /probe-[ab]-(light|dark)|oc-lab-probe/.test(text);
    });
    expect(offenders).toEqual([]);
  });

  it('give every base role a different color on side A and side B', () => {
    for (const sides of Object.values(PROBE_THEMES)) {
      const same = (Object.keys(sides.a.colors) as (keyof BaseColors)[]).filter(
        (role) => sides.a.colors[role].toLowerCase() === sides.b.colors[role].toLowerCase(),
      );
      expect(same).toEqual([]);
    }
  });

  it('pass the contrast rules of the theme generator and override every role as important', () => {
    for (const probe of probes) expect(() => readableColors(probe)).not.toThrow();
    const css = probeStylesheet('a');
    expect(css).toContain("html[data-oc-theme][data-oc-mode='dark']");
    expect(css).toMatch(/--site-surface-2: #[0-9a-f]{6} !important;/);
  });
});
