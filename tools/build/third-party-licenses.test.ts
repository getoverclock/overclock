import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Plugin } from 'vite';

import { bundledLicenses, copiedPackages, licensesText, packageFolder, packagesIn } from './third-party-licenses';

const NODE_MODULES = join(import.meta.dirname, '..', '..', 'node_modules');

describe('the licenses of bundled packages', () => {
  it.each([
    [
      '/x/node_modules/.pnpm/crelt@1.0.7/node_modules/crelt/index.js',
      '/x/node_modules/.pnpm/crelt@1.0.7/node_modules/crelt',
    ],
    ['/x/node_modules/@codemirror/view/dist/index.js', '/x/node_modules/@codemirror/view'],
    ['/x/src/entrypoints/background.ts', null],
    ['\0virtual:wxt-plugins', join(NODE_MODULES, 'wxt')],
  ])('finds the package of %j', (id, folder) => {
    expect(packageFolder(id)).toBe(folder);
  });

  it('stops the build for a module of an unknown tool', () => {
    expect(() => packageFolder('\0new-tool/helper.js')).toThrow('The build holds "new-tool/helper.js".');
  });

  it('finds packages that a publisher copied into a script', () => {
    const code = [
      '//#region ../../node_modules/.bun/dequal@2.0.3/node_modules/dequal/lite/index.mjs',
      '//#region ../node_modules/.pnpm/@a+b@1.2.0-rc.1_c@3.0.0/node_modules/@a/b/index.js',
      '//#region ../node_modules/plain/index.js',
      '//#region src/index.ts',
    ].join('\n');
    expect(copiedPackages(code)).toEqual([
      { name: 'dequal', version: '2.0.3' },
      { name: '@a/b', version: '1.2.0-rc.1' },
      { name: 'plain', version: '' },
    ]);
  });

  it('takes the text of a package without a license file from this repository, and Vite without its build tools', () => {
    const [wxt] = packagesIn(join(NODE_MODULES, 'wxt'), []);
    expect(wxt).toMatchObject({ name: 'wxt', license: 'MIT' });
    expect(wxt?.text).toContain('Permission is hereby granted');
    const [vite] = packagesIn(join(NODE_MODULES, 'vite'), []);
    expect(vite?.text).toContain('Permission is hereby granted');
    expect(vite?.text.length).toBeLessThan(2_000);
  });

  it('stops the build for a package without a license text', () => {
    const folder = mkdtempSync(join(tmpdir(), 'oc-licenses-'));
    try {
      mkdirSync(join(folder, 'new-package'));
      writeFileSync(join(folder, 'new-package', 'package.json'), '{"name":"new-package","version":"1.0.0"}');
      expect(() => packagesIn(join(folder, 'new-package'), [])).toThrow('new-package, which ships no license text');
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  it('writes every package once, in the order of the names', () => {
    const [b, a] = ['b', 'a'].map((name) => ({ name, version: '1.0.0', license: 'MIT', text: `Text of ${name}` }));
    const text = licensesText([b!, a!, b!]);
    expect(text.match(/^\w \d.*$/gm)).toEqual(['a 1.0.0', 'b 1.0.0']);
    expect(text).toContain('b 1.0.0\nLicense: MIT\n\nText of b\n');
  });

  it('notes the packages of the scripts that a build wrote, and gives nothing before', () => {
    const licenses = bundledLicenses();
    expect(licenses.text()).toBeNull();
    const { generateBundle } = licenses.plugin() as Plugin & {
      generateBundle: (options: null, bundle: object) => void;
    };
    const storage = join(NODE_MODULES, 'wxt', 'dist', 'utils', 'storage.mjs?x');
    generateBundle(null, { 'a.js': { type: 'chunk', modules: { [storage]: {}, '/x/src/a.ts': {} } } });
    expect(licenses.text()).toMatch(/^wxt [\d.]+\nLicense: MIT$/m);
  });
});
