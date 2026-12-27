import { contrast, mix } from '../src/themes/color';
import { parseThemeFile, themeFileJson } from '../src/themes/theme-file';
import { fromBase16, fromVsCode, type ImportedTheme, stripJsonc, themeId } from './import-theme';

const LEGACY_BASE16 = `
scheme: "Tomorrow Night"
author: "Chris Kempson (http://chriskempson.com)"
base00: "1d1f21"
base01: "282a2e"
base02: "373b41"
base03: "969896" # comments
base04: "b4b7b4"
base05: "c5c8c6"
base06: "e0e0e0"
base07: "ffffff"
base08: "cc6666"
base09: "de935f"
base0A: "f0c674"
base0B: "b5bd68"
base0C: "8abeb7"
base0D: "81a2be"
base0E: "b294bb"
base0F: "a3685a"
`;

const LIGHT_BASE24 = `
system: "base24"
name: "One Light"
author: "FredHappyface"
variant: "light"
palette:
  base00: "#e7e7e9"
  base01: "#dfdfe1"
  base02: "#cacace"
  base03: "#a0a1a7"
  base04: "#696c77"
  base05: "#383a42"
  base06: "#202227"
  base07: "#090a0b"
  base08: "#ca1243"
  base09: "#c18401"
  base0A: "#febb2a"
  base0B: "#50a14f"
  base0C: "#0184bc"
  base0D: "#4078f2"
  base0E: "#a626a4"
  base0F: "#986801"
  base10: "#f0f0f1"
  base11: "#fafafa"
  base12: "#ec2258"
  base13: "#f4a701"
  base14: "#6db76c"
  base15: "#01a7ef"
  base16: "#709af5"
  base17: "#d02fcd"
`;

const VSCODE_JSONC = `{
  // A theme with comments, trailing commas and alpha colors.
  "name": "Test Night // not a comment",
  "type": "dark",
  "colors": {
    "editor.background": "#101020",
    "editor.foreground": "#e0e0f0",
    /* block comment */
    "editorWidget.background": "#181830",
    "descriptionForeground": "#e0e0f0b3",
    "button.background": "#7aa2f7",
    "textLink.foreground": "#89b4fa",
    "terminal.ansiGreen": "#9ece6a",
    "editorError.foreground": "#f7768e",
    "terminal.ansiYellow": "#e0af68",
  },
  "tokenColors": [
    { "scope": "comment.block", "settings": { "foreground": "#565f89" } },
    { "scope": ["comment", "punctuation.definition.comment"], "settings": { "foreground": "#6a7099" } },
    { "scope": "storage.type, keyword.control", "settings": { "foreground": "#bb9af7" } },
    { "scope": "string", "settings": { "fontStyle": "italic" } },
    { "scope": "string.quoted", "settings": { "foreground": "#9ece6a" } },
    { "scope": "entity.name.function", "settings": { "foreground": "#7aa2f7" } },
    { "scope": "support.type", "settings": { "foreground": "#2ac3de" } },
  ],
}`;

function assertValidThemeFile(imported: ImportedTheme): void {
  const theme = { ...imported, id: themeId(imported.name), source: 'https://example.com', license: 'MIT' };
  expect(() => parseThemeFile(themeFileJson(theme, './theme.schema.json'), 'x')).not.toThrow();
}

describe('fromBase16', () => {
  it('reads the legacy flat format, hex without #, and picks dark from base00', () => {
    const theme = fromBase16(LEGACY_BASE16);
    expect(theme).toMatchObject({ name: 'Tomorrow Night', kind: 'dark' });
    expect(theme.colors).toMatchObject({
      bg: '#1d1f21',
      surface: '#282a2e',
      text: '#c5c8c6',
      line: '#373b41',
      accent: '#81a2be',
      bad: '#cc6666',
      number: '#de935f',
      keyword: '#b294bb',
      comment: '#969896',
    });
    expect(theme.colors.onAccent).toBe('#1d1f21');
    assertValidThemeFile(theme);
  });

  it('reads the nested palette format and swaps bg and surface for a light variant', () => {
    const theme = fromBase16(LIGHT_BASE24);
    expect(theme).toMatchObject({ name: 'One Light', author: 'FredHappyface', kind: 'light' });
    expect(theme.colors).toMatchObject({ bg: '#dfdfe1', surface: '#e7e7e9', text: '#383a42', type: '#febb2a' });
    expect(theme.repairs.some((repair) => repair.startsWith('text3'))).toBe(true);
    expect(contrast(theme.colors.text3, theme.colors.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(theme.colors.onAccent, theme.colors.accent)).toBeGreaterThanOrEqual(4.5);
    assertValidThemeFile(theme);
  });
});

describe('fromVsCode', () => {
  it('strips comments and trailing commas outside strings only', () => {
    expect(JSON.parse(stripJsonc('{ "a": "x // y", /* c */ "b": [1, 2,], }'))).toEqual({ a: 'x // y', b: [1, 2] });
  });

  it('maps workbench keys, composites alpha over bg and reads syntax from tokenColors', () => {
    const theme = fromVsCode(VSCODE_JSONC);
    expect(theme).toMatchObject({ name: 'Test Night // not a comment', author: 'unknown', kind: 'dark' });
    expect(theme.colors).toMatchObject({
      bg: '#101020',
      surface: '#181830',
      text2: mix('#e0e0f0', (0xb3 / 255) * 100, '#101020'),
      line: mix('#e0e0f0', 15, '#101020'),
      accent: '#7aa2f7',
      link: '#89b4fa',
      ok: '#9ece6a',
      comment: '#6a7099',
      keyword: '#bb9af7',
      string: '#9ece6a',
      number: '#e0e0f0',
      function: '#7aa2f7',
      type: '#2ac3de',
    });
    expect(theme.repairs).toContain('onAccent missing -> #101020');
    assertValidThemeFile(theme);
  });
});
