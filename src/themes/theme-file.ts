/**
 * Theme files: one palette theme as a W3C Design Tokens (DTCG 2025.10) document, `<id>.tokens.json`. The file holds
 * only the base colors and optional role overrides; every other role is derived by the engine. The same parser
 * runs in the build, in the scripts, and in the browser for themes a user adds.
 */
import { OutsideTextError } from '../core/features/error-log';
import { luminance, parseHex, toHex } from './color';
import {
  BASE_COLOR_NAMES,
  type BaseColors,
  type DerivedOverrides,
  OVERRIDE_NAMES,
  type PaletteTheme,
  readableColors,
} from './theme-model';

/** The `$extensions` key that holds a theme's id, name, kind and attribution. */
export const THEME_EXTENSION_KEY = 'io.github.dipankar-kumar-singh.overclock';

const ROOT_KEYS = new Set(['$schema', '$description', '$extensions', 'base', 'override']);
const META_FIELDS = ['id', 'name', 'kind', 'author', 'source', 'license'] as const;

type JsonObject = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function readColor(token: unknown, path: string, errors: string[]): string | undefined {
  const value = isObject(token) ? token.$value : undefined;
  if (!isObject(token) || !isObject(value)) {
    errors.push(`${path}: expected a color token { "$value": { "colorSpace": "srgb", "components": [r, g, b] } }`);
    return undefined;
  }
  if (token.$type !== undefined && token.$type !== 'color') errors.push(`${path}.$type: must be "color"`);
  if (value.colorSpace !== 'srgb') errors.push(`${path}.$value.colorSpace: must be "srgb"`);
  if (value.alpha !== undefined && value.alpha !== 1)
    errors.push(`${path}.$value.alpha: themes take opaque colors only`);
  const { components, hex } = value;
  const channels =
    Array.isArray(components) &&
    components.length === 3 &&
    components.every((c): c is number => typeof c === 'number' && c >= 0 && c <= 1)
      ? components.map((c) => c * 255)
      : null;
  if (!channels) errors.push(`${path}.$value.components: must be three numbers from 0 to 1`);
  if (hex !== undefined && (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex))) {
    errors.push(`${path}.$value.hex: must be a 6 digit hex color, #rrggbb`);
    return undefined;
  }
  if (!channels) return undefined;
  if (hex !== undefined && parseHex(hex).some((channel, i) => Math.abs(channel - (channels[i] ?? 0)) > 1)) {
    errors.push(
      `${path}.$value: hex ${hex} and components [${(components as number[]).join(', ')}] are different colors`,
    );
  }
  return hex ?? toHex(channels as unknown as readonly [number, number, number]);
}

function readGroup(
  group: unknown,
  path: string,
  names: readonly string[],
  required: boolean,
  errors: string[],
): Record<string, string> {
  if (group === undefined && !required) return {};
  if (!isObject(group)) {
    errors.push(`${path}: expected a group of color tokens`);
    return {};
  }
  if (group.$type !== 'color') errors.push(`${path}.$type: must be "color"`);
  const colors: Record<string, string> = {};
  for (const [name, token] of Object.entries(group)) {
    if (name.startsWith('$')) continue;
    if (!names.includes(name)) {
      errors.push(`${path}.${name}: unknown token; ${path} takes ${names.join(', ')}`);
      continue;
    }
    const color = readColor(token, `${path}.${name}`, errors);
    if (color) colors[name] = color;
  }
  if (required) for (const name of names) if (!(name in group)) errors.push(`${path}.${name}: missing`);
  return colors;
}

/**
 * The palette theme in a parsed theme file. Throws one error that lists every problem as `<file>: <token path>:
 * <problem>`, including text colors the engine cannot repair to 4.5:1 contrast.
 */
export function parseThemeFile(json: unknown, file: string): PaletteTheme {
  const errors: string[] = [];
  if (!isObject(json)) throw new OutsideTextError(`${file}: expected a JSON object`);
  for (const key of Object.keys(json)) if (!ROOT_KEYS.has(key)) errors.push(`${key}: unknown top-level key`);
  const metaPath = `$extensions.${THEME_EXTENSION_KEY}`;
  const meta = isObject(json.$extensions) ? json.$extensions[THEME_EXTENSION_KEY] : undefined;
  if (!isObject(meta)) errors.push(`${metaPath}: missing theme id, name, kind, author, source and license`);
  const field = (name: (typeof META_FIELDS)[number]): string => {
    const value = isObject(meta) ? meta[name] : undefined;
    if (typeof value === 'string' && value.includes('*/')) errors.push(`${metaPath}.${name}: must not contain "*/"`);
    if (typeof value === 'string' && value.trim()) return value;
    if (isObject(meta)) errors.push(`${metaPath}.${name}: must be a non-empty string`);
    return '';
  };
  const [id, name, kind, author, source, license] = META_FIELDS.map(field) as [string, ...string[]];
  if (id && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) errors.push(`${metaPath}.id: must be lowercase kebab-case`);
  if (kind && kind !== 'light' && kind !== 'dark') errors.push(`${metaPath}.kind: must be "light" or "dark"`);
  const colors = readGroup(json.base, 'base', BASE_COLOR_NAMES, true, errors) as BaseColors;
  const overrides = readGroup(json.override, 'override', OVERRIDE_NAMES, false, errors) as DerivedOverrides;
  const theme: PaletteTheme = {
    id,
    name: name ?? '',
    kind: kind === 'light' ? 'light' : 'dark',
    author: author ?? '',
    source: source ?? '',
    license: license ?? '',
    colors,
    ...(Object.keys(overrides).length > 0 && { overrides }),
  };
  if (errors.length === 0 && luminance(colors.text) > luminance(colors.bg) !== (theme.kind === 'dark')) {
    errors.push(`${metaPath}.kind: "${theme.kind}" does not match base.bg ${colors.bg} and base.text ${colors.text}`);
  }
  if (errors.length === 0) {
    try {
      readableColors(theme);
    } catch (error) {
      errors.push(`contrast: ${(error as Error).message}`);
    }
  }
  if (errors.length > 0) throw new OutsideTextError(errors.map((error) => `${file}: ${error}`).join('\n'));
  return theme;
}

function colorToken(hex: string): JsonObject {
  const components = parseHex(hex).map((channel) => Math.round((channel / 255) * 10_000) / 10_000);
  return { $value: { colorSpace: 'srgb', components, hex } };
}

/** A theme as a theme file object, ready for `JSON.stringify`. `schema` is the `$schema` path from the file. */
export function themeFileJson(theme: PaletteTheme, schema: string): JsonObject {
  const { colors, overrides, ...meta } = theme;
  const tokens = (names: readonly string[], values: Readonly<Record<string, string | undefined>>): JsonObject =>
    Object.fromEntries<unknown>([
      ['$type', 'color'],
      ...names.flatMap((name): [string, JsonObject][] => {
        const value = values[name];
        return value ? [[name, colorToken(value)]] : [];
      }),
    ]);
  return {
    $schema: schema,
    $description: `${theme.name} by ${theme.author}, ${theme.license}: ${theme.source}`,
    $extensions: { [THEME_EXTENSION_KEY]: Object.fromEntries(META_FIELDS.map((key) => [key, meta[key]])) },
    base: tokens(BASE_COLOR_NAMES, colors),
    ...(overrides && { override: tokens(OVERRIDE_NAMES, overrides) }),
  };
}

/**
 * The palette themes in `files` (theme file name to parsed JSON), checked and ordered: Overclock's own themes
 * first, then by name. A file must be named after its theme id, which also keeps ids unique.
 */
export function loadThemeLibrary(files: Readonly<Record<string, unknown>>): PaletteTheme[] {
  const themes = Object.entries(files).map(([path, json]) => {
    const file = `src/themes/library/${path}`;
    const theme = parseThemeFile(json, file);
    if (!file.endsWith(`/${theme.id}.tokens.json`))
      throw new OutsideTextError(`${file}: file name must be ${theme.id}.tokens.json`);
    return theme;
  });
  const isOverclockLast = (theme: PaletteTheme): number => Number(!theme.id.startsWith('overclock-'));
  return themes.sort((a, b) => isOverclockLast(a) - isOverclockLast(b) || a.name.localeCompare(b.name, 'en'));
}
