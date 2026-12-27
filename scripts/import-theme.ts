/**
 * Imports a Base16 or Base24 scheme (`.yaml`, `.yml`) or a VS Code color theme (`.json`, `.jsonc`) as a palette
 * theme file in src/themes/library/. Run with
 * `pnpm theme:import <file> --source <url> --license <spdx> [--id <id>] [--author <name>]`.
 *
 * The YAML reader takes only `key: "value"` lines, with or without one `palette:` nesting level, which is all a
 * tinted-theming scheme holds; it is not a YAML parser.
 *
 * Mapping:
 * - Base16 and Base24: kind from `variant`, else dark when base00 is darker than 0.18 luminance. Dark themes take
 *   bg base00 and surface base01; light themes swap them so cards are lighter than the page. The other slots are in
 *   BASE16_SLOTS. Base24 uses the same slots.
 * - VS Code: each base color takes the first workbench key in VSCODE_SLOTS that the theme sets, any alpha
 *   composited over bg. text2, text3 and line fall back to a mix of text into bg (line also when the theme's border
 *   equals bg or surface, so it shows on cards), surface to bg, link to accent.
 *   Syntax colors take the first tokenColors rule whose scope equals, then starts with, each scope in
 *   VSCODE_SYNTAX_SCOPES, and fall back to text. kind from `type`, else from bg luminance.
 * - Repairs: text2 and text3 move to the nearest shade that reaches 4.5:1 on bg, surface and surface2. When
 *   onAccent is missing or under 4.5:1 on accent, it becomes bg or text, whichever contrasts more with accent, and
 *   accent moves to a shade that reaches 4.5:1 against it if needed. Link, status and syntax colors stay as the
 *   source has them, because the engine repairs those itself.
 */
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { contrast, luminance, mix, shadeForContrast } from '../src/themes/color';
import { type BaseColors, DERIVED_MIXES, type PaletteTheme } from '../src/themes/theme-model';
import { writeThemeFile } from './theme-files';

type ColorName = keyof BaseColors;

/** A converted theme before attribution, with the repairs the importer made. */
export interface ImportedTheme {
  readonly name: string;
  readonly author: string;
  readonly kind: PaletteTheme['kind'];
  readonly colors: BaseColors;
  readonly repairs: readonly string[];
}

const MIN_TEXT_CONTRAST = 4.5;

const BASE16_SLOTS: Readonly<Record<Exclude<ColorName, 'bg' | 'surface' | 'onAccent'>, string>> = {
  text: 'base05',
  text2: 'base04',
  text3: 'base03',
  line: 'base02',
  accent: 'base0D',
  link: 'base0D',
  ok: 'base0B',
  bad: 'base08',
  warn: 'base0A',
  comment: 'base03',
  keyword: 'base0E',
  string: 'base0B',
  number: 'base09',
  function: 'base0D',
  type: 'base0A',
};

const VSCODE_SLOTS: Readonly<Partial<Record<ColorName, readonly string[]>>> = {
  bg: ['editor.background'],
  surface: ['editorWidget.background', 'sideBar.background'],
  text: ['editor.foreground', 'foreground'],
  text2: ['descriptionForeground'],
  text3: ['editorLineNumber.activeForeground', 'editorLineNumber.foreground'],
  line: ['editorGroup.border', 'panel.border', 'editorWidget.border'],
  accent: ['button.background', 'focusBorder', 'textLink.foreground'],
  onAccent: ['button.foreground'],
  link: ['textLink.foreground'],
  ok: ['terminal.ansiGreen', 'gitDecoration.addedResourceForeground'],
  bad: ['editorError.foreground', 'errorForeground', 'terminal.ansiRed'],
  warn: ['editorWarning.foreground', 'terminal.ansiYellow'],
};

/** Percent of text mixed into bg when a VS Code theme leaves the color out. */
const VSCODE_TEXT_MIXES: Readonly<Partial<Record<ColorName, number>>> = { text2: 75, text3: 60, line: 15 };

const VSCODE_SYNTAX_SCOPES: Readonly<Partial<Record<ColorName, readonly string[]>>> = {
  comment: ['comment'],
  keyword: ['keyword', 'storage'],
  string: ['string'],
  number: ['constant.numeric'],
  function: ['entity.name.function', 'support.function'],
  type: ['entity.name.type', 'support.type', 'entity.name.class'],
};

/** `#rrggbb` from `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`, with or without `#`; alpha is composited over `under`. */
function opaqueHex(value: string, under?: string): string {
  const body = value.trim().replace(/^#/, '').toLowerCase();
  const full = body.length <= 4 ? body.replace(/./g, '$&$&') : body;
  if (!/^(?:[0-9a-f]{6}|[0-9a-f]{8})$/.test(full)) throw new Error(`Not a hex color: ${value}`);
  const rgb = `#${full.slice(0, 6)}`;
  if (full.length === 6 || !under) return rgb;
  return mix(rgb, (Number.parseInt(full.slice(6), 16) / 255) * 100, under);
}

function repairTextAndAccent(colors: Record<ColorName, string>): string[] {
  const repairs: string[] = [];
  const backgrounds = [colors.bg, colors.surface, mix(colors.text, DERIVED_MIXES.surface2[1], colors.surface)];
  for (const role of ['text2', 'text3'] as const) {
    const readable = shadeForContrast(colors[role], backgrounds, MIN_TEXT_CONTRAST);
    if (!readable) throw new Error(`no shade of ${role} ${colors[role]} reaches ${MIN_TEXT_CONTRAST}:1`);
    if (readable !== colors[role]) repairs.push(`${role} ${colors[role]} -> ${readable}`);
    colors[role] = readable;
  }
  const { accent } = colors;
  if (colors.onAccent && contrast(colors.onAccent, accent) >= MIN_TEXT_CONTRAST) return repairs;
  const onAccent = contrast(colors.bg, accent) >= contrast(colors.text, accent) ? colors.bg : colors.text;
  repairs.push(`onAccent ${colors.onAccent || 'missing'} -> ${onAccent}`);
  colors.onAccent = onAccent;
  if (contrast(onAccent, accent) >= MIN_TEXT_CONTRAST) return repairs;
  const readableAccent = shadeForContrast(accent, [onAccent], MIN_TEXT_CONTRAST);
  if (!readableAccent) throw new Error(`no shade of accent ${accent} reaches ${MIN_TEXT_CONTRAST}:1 on ${onAccent}`);
  repairs.push(`accent ${accent} -> ${readableAccent}`);
  colors.accent = readableAccent;
  return repairs;
}

/** Converts a Base16 or Base24 scheme in either the current (`palette:`) or the legacy flat format. */
export function fromBase16(text: string): ImportedTheme {
  const fields: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const match = /^\s*([\w-]+):\s*(?:"([^"]*)"|'([^']*)'|([^#]*?))\s*(?:#.*)?$/.exec(line);
    if (match?.[1]) fields[match[1]] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  const slot = (key: string): string => {
    const value = fields[key];
    if (!value) throw new Error(`Base16 scheme has no ${key}`);
    return opaqueHex(value);
  };
  const variant = fields.variant;
  const kind =
    variant === 'light' || variant === 'dark' ? variant : luminance(slot('base00')) < 0.18 ? 'dark' : 'light';
  const [bg, surface] = kind === 'dark' ? ['base00', 'base01'] : ['base01', 'base00'];
  const colors = {
    bg: slot(bg),
    surface: slot(surface),
    onAccent: '',
    ...Object.fromEntries(Object.entries(BASE16_SLOTS).map(([role, key]) => [role, slot(key)])),
  } as Record<ColorName, string>;
  return {
    name: fields.name ?? fields.scheme ?? 'Untitled',
    author: fields.author ?? 'unknown',
    kind,
    repairs: repairTextAndAccent(colors),
    colors,
  };
}

/** The JSON in JSONC text: comments and trailing commas outside strings removed. */
export function stripJsonc(text: string): string {
  const string = String.raw`"(?:[^"\\]|\\.)*"`;
  return text
    .replace(new RegExp(String.raw`${string}|\/\/[^\n]*|\/\*[\s\S]*?\*\/`, 'g'), (m) => (m.startsWith('"') ? m : ''))
    .replace(new RegExp(String.raw`${string}|,(?=\s*[}\]])`, 'g'), (m) => (m.startsWith('"') ? m : ''));
}

interface VsCodeTheme {
  name?: string;
  author?: string;
  type?: string;
  colors?: Record<string, string>;
  tokenColors?: { scope?: string | string[]; settings?: { foreground?: string } }[];
}

/** Converts a VS Code color theme, JSON or JSONC. */
export function fromVsCode(text: string): ImportedTheme {
  const theme = JSON.parse(stripJsonc(text)) as VsCodeTheme;
  const workbench = theme.colors ?? {};
  const first = (keys: readonly string[] = []): string | undefined =>
    keys.map((key) => workbench[key]).find((value) => value !== undefined);
  const bgValue = first(VSCODE_SLOTS.bg);
  if (!bgValue) throw new Error('VS Code theme has no editor.background');
  const bg = opaqueHex(bgValue);
  const colors = { bg } as Record<ColorName, string>;
  for (const role of Object.keys(VSCODE_SLOTS) as ColorName[]) {
    const value = first(VSCODE_SLOTS[role]);
    if (value) colors[role] = opaqueHex(value, bg);
  }
  if (!colors.text) throw new Error('VS Code theme has no editor.foreground or foreground');
  colors.surface ||= bg;
  if (colors.line === colors.surface || colors.line === bg) colors.line = '';
  for (const [role, percent] of Object.entries(VSCODE_TEXT_MIXES) as [ColorName, number][])
    colors[role] ||= mix(colors.text, percent, bg);
  colors.link ||= colors.accent;
  colors.onAccent ||= '';
  const rules = (theme.tokenColors ?? []).flatMap((rule) => {
    const scopes = typeof rule.scope === 'string' ? rule.scope.split(',') : (rule.scope ?? []);
    const foreground = rule.settings?.foreground;
    return foreground ? [{ scopes: scopes.map((scope) => scope.trim()), foreground }] : [];
  });
  const syntaxColor = (scopes: readonly string[]): string | undefined => {
    for (const scope of scopes) {
      const rule =
        rules.find((r) => r.scopes.includes(scope)) ??
        rules.find((r) => r.scopes.some((s) => s.startsWith(`${scope}.`)));
      if (rule) return opaqueHex(rule.foreground, bg);
    }
    return undefined;
  };
  for (const [role, scopes] of Object.entries(VSCODE_SYNTAX_SCOPES) as [ColorName, string[]][])
    colors[role] = syntaxColor(scopes) ?? colors.text;
  const missing = (['accent', 'ok', 'bad', 'warn'] as const).filter((role) => !colors[role]);
  if (missing.length) throw new Error(`VS Code theme sets none of the keys for ${missing.join(', ')}`);
  const kind = theme.type ? (theme.type.includes('light') ? 'light' : 'dark') : luminance(bg) < 0.18 ? 'dark' : 'light';
  return {
    name: theme.name ?? 'Untitled',
    author: theme.author ?? 'unknown',
    kind,
    repairs: repairTextAndAccent(colors),
    colors,
  };
}

/** Lowercase kebab-case id from a theme name. */
export function themeId(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      id: { type: 'string' },
      source: { type: 'string' },
      license: { type: 'string' },
      author: { type: 'string' },
    },
  });
  const [file] = positionals;
  if (!file || !values.source || !values.license)
    throw new Error('usage: import-theme <file> --source <url> --license <spdx> [--id <id>] [--author <name>]');
  const extension = extname(file).toLowerCase();
  const text = readFileSync(file, 'utf8');
  const imported = ['.yaml', '.yml'].includes(extension)
    ? fromBase16(text)
    : ['.json', '.jsonc'].includes(extension)
      ? fromVsCode(text)
      : undefined;
  if (!imported) throw new Error(`Unknown theme format ${extension}: use .yaml, .yml, .json or .jsonc`);
  const path = await writeThemeFile({
    id: values.id ?? themeId(imported.name),
    name: imported.name,
    kind: imported.kind,
    author: values.author ?? imported.author,
    source: values.source,
    license: values.license,
    colors: imported.colors,
  });
  console.log(`wrote ${path} (${imported.kind})`);
  for (const repair of imported.repairs) console.log(`  repaired ${repair}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
