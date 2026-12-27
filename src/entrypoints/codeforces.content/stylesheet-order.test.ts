import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const ENTRY = readFileSync(join(import.meta.dirname, 'index.ts'), 'utf8');
const REGISTRY = readFileSync(join(import.meta.dirname, '../../platforms/codeforces/features/index.ts'), 'utf8');
const PLATFORM_FOLDER = join(import.meta.dirname, '../../platforms/codeforces');

function featureFoldersInRegistryOrder(): string[] {
  const folderByName = new Map(
    [...REGISTRY.matchAll(/^import \{ (\w+) \} from '\.\/([\w-]+)';$/gm)].map(([, name, folder]) => [name, folder]),
  );
  const list = /CODEFORCES_FEATURES[^=]*= \[([^\]]*)\]/.exec(REGISTRY)?.[1] ?? '';
  return [...list.matchAll(/\w+/g)].map(([name]) => folderByName.get(name) ?? `unknown feature ${name}`);
}

// The sheets of ui/ and components/ are shared, not features: they keep their place.
function featureFoldersInStylesheetOrder(): string[] {
  return [...ENTRY.matchAll(/^import '@\/platforms\/codeforces\/features\/([\w-]+)\/[\w-]+\.css';$/gm)]
    .flatMap(([, folder]) => folder ?? [])
    .filter((folder, index, folders) => folder !== folders[index - 1]);
}

describe('Codeforces content entry stylesheets', () => {
  it('loads feature stylesheets in the order of the feature registry', () => {
    const styled = featureFoldersInStylesheetOrder();
    const registryOrder = featureFoldersInRegistryOrder().filter((folder) => styled.includes(folder));
    expect(styled.length).toBeGreaterThan(10);
    expect(styled).toEqual(registryOrder);
  });

  it('are the only stylesheet imports of Codeforces code, so no sheet loads after the theme sheets', () => {
    const codeImportingStylesheets = readdirSync(PLATFORM_FOLDER, { recursive: true, encoding: 'utf8' }).filter(
      (file) =>
        file.endsWith('.ts') && /^import '[^']+\.css';$/m.test(readFileSync(join(PLATFORM_FOLDER, file), 'utf8')),
    );
    expect(codeImportingStylesheets).toEqual([]);
  });
});
