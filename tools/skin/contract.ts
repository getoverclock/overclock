/**
 * The contract between the design mock and the skin engine: every custom property the mock's kit stylesheets read
 * must be defined by the engine, as a design token (`--oc-*`, skin/systems), a color role (color-roles.generated.css)
 * or theme data (palette-themes.generated.css). `mock-contract.json` is the list read from the mock, kept in the
 * repo so the check also runs where the mock folder does not exist.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_DIR } from '../lab/paths';
import { compileSkin } from './compiler/build';

/** The mock's kit stylesheets: `kit.css` and every `kit-<part>.css` next to it. The mock still grows new ones. */
const mockKitFiles = (mockDir: string): string[] =>
  readdirSync(mockDir)
    .filter((name) => /^kit(?:-[\w-]+)?\.css$/.test(name))
    .toSorted();

export const CONTRACT_FILE = join(REPO_DIR, 'tools', 'skin', 'mock-contract.json');

export interface MockContract {
  /** Every custom property the mock's kit reads with `var()`. */
  readonly used: readonly string[];
  /** Properties the mock's kit declares itself: variables local to one component, such as `--_h` or `--rank`. */
  readonly local: readonly string[];
  /** Properties a script or an inline style sets at run time, with who sets them. */
  readonly runtime: Readonly<Record<string, string>>;
}

/** Names set outside any stylesheet. The port that owns the element sets them the same way. */
const RUNTIME: Readonly<Record<string, string>> = {
  '--oc-nav-x': 'the dock script: left edge of the current navigation item',
  '--oc-nav-w': 'the dock script: width of the current navigation item',
  '--oc-nav-mx': 'the dock script: pointer position over the navigation',
  '--oc-problems': 'the standings script: the number of problem columns',
  '--cap': 'inline style on a chart bar: its height limit',
  '--v': 'inline style on a chart bar or meter: its value',
};

const withoutComments = (css: string): string => css.replaceAll(/\/\*[\s\S]*?\*\//g, '');

/** The custom properties a stylesheet reads with `var()` and the ones it declares. */
export function propertiesIn(css: string): { used: Set<string>; declared: Set<string> } {
  const text = withoutComments(css);
  return {
    used: new Set([...text.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1] ?? '')),
    declared: new Set([...text.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)].map((match) => match[1] ?? '')),
  };
}

/**
 * `css` without its `@layer ds { ... }` blocks. A mock kit file may declare its own tokens in such a block: those
 * are design system tokens that the engine must define, not variables local to a component.
 */
function withoutDesignSystemLayer(css: string): string {
  let rest = withoutComments(css);
  for (;;) {
    const start = rest.search(/@layer\s+ds\s*\{/);
    if (start === -1) return rest;
    let depth = 0;
    let end = rest.indexOf('{', start);
    do {
      if (rest[end] === '{') depth++;
      else if (rest[end] === '}') depth--;
      end++;
    } while (depth > 0 && end < rest.length);
    rest = rest.slice(0, start) + rest.slice(end);
  }
}

/** Reads the contract from the mock's kit files in `mockDir`. */
export function readMockContract(mockDir: string): MockContract {
  const used = new Set<string>();
  const declared = new Set<string>();
  for (const file of mockKitFiles(mockDir)) {
    const css = readFileSync(join(mockDir, file), 'utf8');
    for (const name of propertiesIn(css).used) used.add(name);
    for (const name of propertiesIn(withoutDesignSystemLayer(css)).declared) declared.add(name);
  }
  return {
    used: [...used].toSorted(),
    local: [...declared].filter((name) => used.has(name)).toSorted(),
    runtime: Object.fromEntries(Object.entries(RUNTIME).filter(([name]) => used.has(name))),
  };
}

/** The contract kept in the repo. */
export function savedContract(): MockContract {
  return JSON.parse(readFileSync(CONTRACT_FILE, 'utf8')) as MockContract;
}

const THEMES_DIR = join(REPO_DIR, 'src', 'platforms', 'codeforces', 'themes');

/**
 * Every custom property the engine defines for a page in design system `system`: the compiled kit and system
 * stylesheets, the derived color roles, and the theme blocks.
 */
export function engineProperties(system: string): Set<string> {
  const build = compileSkin(join(REPO_DIR, 'src', 'platforms', 'codeforces', 'skin'));
  const sheets = [
    build.files.get('skin/kit.css') ?? '',
    build.files.get(`skin/ds-${system}.css`) ?? '',
    readFileSync(join(THEMES_DIR, 'color-roles.generated.css'), 'utf8'),
    readFileSync(join(THEMES_DIR, 'palette-themes.generated.css'), 'utf8'),
  ];
  return new Set(sheets.flatMap((css) => [...propertiesIn(css).declared]));
}

export interface ContractResult {
  readonly system: string;
  readonly missingTokens: readonly string[];
  readonly missingRoles: readonly string[];
}

/** What the mock reads and the engine does not define, per design system. Tokens are `--oc-*`; the rest are roles. */
export function checkContract(contract: MockContract): ContractResult[] {
  const systems = compileSkin(join(REPO_DIR, 'src', 'platforms', 'codeforces', 'skin')).systems;
  const excused = new Set([...contract.local, ...Object.keys(contract.runtime)]);
  return systems.map((system) => {
    const defined = engineProperties(system);
    const missing = contract.used.filter((name) => !excused.has(name) && !defined.has(name));
    return {
      system,
      missingTokens: missing.filter((name) => name.startsWith('--oc-')),
      missingRoles: missing.filter((name) => !name.startsWith('--oc-')),
    };
  });
}

/** The mock folder on this machine, when it exists: `OC_MOCK_DIR`, or `.local/design-v2` in this checkout. */
export function findMockDir(): string | null {
  const dir = process.env.OC_MOCK_DIR ?? join(REPO_DIR, '.local', 'design-v2');
  return existsSync(join(dir, 'kit.css')) ? dir : null;
}
