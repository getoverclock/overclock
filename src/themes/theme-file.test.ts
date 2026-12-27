import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { THEME_FILES } from './library/index.generated';
import { PALETTE_THEMES } from './palette-themes';
import { loadThemeLibrary, parseThemeFile, THEME_EXTENSION_KEY, themeFileJson } from './theme-file';
import { BASE_COLOR_NAMES, OVERRIDE_NAMES, type PaletteTheme } from './theme-model';

const LIBRARY = join(import.meta.dirname, 'library');
const schema = JSON.parse(readFileSync(join(LIBRARY, 'theme.schema.json'), 'utf8')) as {
  properties: Record<string, { required: string[]; properties: Record<string, unknown> }>;
};
const tokyo = PALETTE_THEMES.find((theme) => theme.id === 'tokyo-night')!;
const fileOf = (theme: PaletteTheme): Record<string, unknown> =>
  JSON.parse(JSON.stringify(themeFileJson(theme, './theme.schema.json'))) as Record<string, unknown>;
const errorOf = (json: unknown): string => {
  try {
    parseThemeFile(json, 'mine.tokens.json');
  } catch (error) {
    return (error as Error).message;
  }
  return '';
};

describe('theme files', () => {
  it('ships the themes that the theme files parse to, so the build-time copy never drifts from the files', () => {
    expect(PALETTE_THEMES).toEqual(loadThemeLibrary(THEME_FILES));
  });

  it('are every file in the library, each pointing at the schema', () => {
    const files = readdirSync(LIBRARY).filter((name) => name.endsWith('.tokens.json'));
    expect(files.toSorted()).toEqual(PALETTE_THEMES.map((theme) => `${theme.id}.tokens.json`).toSorted());
    for (const file of files)
      expect(JSON.parse(readFileSync(join(LIBRARY, file), 'utf8'))).toMatchObject({ $schema: './theme.schema.json' });
  });

  it('match the JSON Schema: the same required base colors and the same overridable roles as the engine', () => {
    expect(schema.properties.base?.required).toEqual(['$type', ...BASE_COLOR_NAMES]);
    expect(Object.keys(schema.properties.override?.properties ?? {})).toEqual([
      '$type',
      '$description',
      ...OVERRIDE_NAMES,
    ]);
  });

  it('round-trip a theme through the file format unchanged', () => {
    expect(parseThemeFile(fileOf(tokyo), 'tokyo-night.tokens.json')).toEqual(tokyo);
  });

  it('take components alone when hex is left out', () => {
    const json = fileOf(tokyo) as { base: Record<string, { $value: Record<string, unknown> }> };
    delete json.base.bg?.$value.hex;
    expect(parseThemeFile(json, 'x').colors.bg).toBe(tokyo.colors.bg);
  });

  it('name the file and the token for each problem', () => {
    const json = fileOf(tokyo) as {
      base: Record<string, unknown>;
      override?: Record<string, unknown>;
      $extensions: Record<string, Record<string, unknown>>;
    };
    delete json.base.warn;
    json.base.link = { $value: { colorSpace: 'srgb', components: [1, 0, 0], hex: '#00ff00' } };
    json.base.ok = { $value: { colorSpace: 'display-p3', components: [0, 1, 0] } };
    json.override = { $type: 'color', hover: json.base.bg };
    const meta = json.$extensions[THEME_EXTENSION_KEY] ?? {};
    meta.kind = 'dim';
    expect(errorOf(json).split('\n')).toEqual([
      expect.stringMatching(/^mine\.tokens\.json: \$extensions\..+\.kind: must be "light" or "dark"$/),
      'mine.tokens.json: base.link.$value: hex #00ff00 and components [1, 0, 0] are different colors',
      'mine.tokens.json: base.ok.$value.colorSpace: must be "srgb"',
      'mine.tokens.json: base.warn: missing',
      expect.stringMatching(/^mine\.tokens\.json: override\.hover: unknown token; override takes surface2, lineStrong/),
    ]);
  });

  it('reject text the engine cannot repair, a kind that does not match the colors, and a wrong file name', () => {
    const json = fileOf({ ...tokyo, colors: { ...tokyo.colors, text3: tokyo.colors.surface } });
    expect(errorOf(json)).toMatch(/^mine\.tokens\.json: contrast: .*text3/);
    expect(errorOf(fileOf({ ...tokyo, kind: 'light' }))).toMatch(/kind: "light" does not match base\.bg/);
    expect(() => loadThemeLibrary({ 'other.tokens.json': fileOf(tokyo) })).toThrow(
      'src/themes/library/other.tokens.json: file name must be tokyo-night.tokens.json',
    );
  });

  it('reject attribution text that would end the stylesheet comment it is printed in', () => {
    const json = fileOf({ ...tokyo, name: 'x */ body { display: none } /*', source: 'https://x.test/*/' });
    expect(errorOf(json).split('\n')).toEqual([
      `mine.tokens.json: $extensions.${THEME_EXTENSION_KEY}.name: must not contain "*/"`,
      `mine.tokens.json: $extensions.${THEME_EXTENSION_KEY}.source: must not contain "*/"`,
    ]);
  });
});
