import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

const ROOT = join(import.meta.dirname, '../../../..');
const SHEET = 'src/platforms/codeforces/themes/print.css';
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

function filesUnder(dir: string, ending: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(path, ending);
    return entry.name.endsWith(ending) ? [path] : [];
  });
}

describe('the print sheet', () => {
  const sheet = postcss.parse(read(SHEET));

  it('is part of the content script, so paper is black on white in every look but Classic', () => {
    expect(read('src/entrypoints/codeforces.content/index.ts')).toContain("codeforces/themes/print.css'");
  });

  it('holds only rules for paper, so it cannot change the screen', () => {
    const outside = sheet.nodes.filter((node) => node.type !== 'comment');
    expect(outside.map((node) => (node.type === 'atrule' ? `@${node.name} ${node.params}` : node.toString()))).toEqual([
      '@media print',
    ]);
  });

  it('leaves Classic alone: every selector asks for a look', () => {
    const selectors: string[] = [];
    sheet.walkRules((rule) => void selectors.push(...rule.selectors));
    expect(selectors.length).toBeGreaterThan(0);
    expect(selectors.filter((selector) => !selector.startsWith('html[data-oc-ds]'))).toEqual([]);
  });

  it('is heavier than every rule of the skin, which the build raises to six ids', () => {
    const light: string[] = [];
    sheet.walkRules((rule) => {
      light.push(...rule.selectors.filter((selector) => (/:not\(((?:#o)+)\)/.exec(selector)?.[1]?.length ?? 0) < 14));
    });
    expect(light).toEqual([]);
  });

  it('is the only place that treats paper: no build step wraps the rules of the looks', () => {
    const build = ['wxt.config.ts', ...filesUnder('tools/build', '.ts')].filter((path) => !path.endsWith('.test.ts'));
    expect(build.filter((path) => /@media (?:screen|print)|params: '(?:screen|print)'/.test(read(path)))).toEqual([]);
  });
});
