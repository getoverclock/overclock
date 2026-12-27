import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

/**
 * Every character a WOFF2 file maps to a glyph. Reads only what a character map needs: the table directory (W3C WOFF2,
 * section 5) and the `cmap` subtables of format 4 and 12.
 */
function charactersOf(file: string): Set<number> {
  const font = readFileSync(file);
  let at = 48;
  const readLength = (): number => {
    let value = 0;
    for (;;) {
      const byte = font.readUInt8(at++);
      value = value * 128 + (byte & 127);
      if (byte < 128) return value;
    }
  };
  let offset = 0;
  let cmapOffset = -1;
  for (let table = 0; table < font.readUInt16BE(12); table++) {
    const flags = font.readUInt8(at++);
    const tag = flags & 63;
    if (tag === 63) at += 4;
    const length = readLength();
    const isGlyphTable = tag === 10 || tag === 11;
    const transformed = isGlyphTable ? flags >> 6 !== 3 : flags >> 6 !== 0;
    if (tag === 0) cmapOffset = offset;
    offset += transformed ? readLength() : length;
  }
  const cmap = brotliDecompressSync(font.subarray(at, at + font.readUInt32BE(20))).subarray(cmapOffset);
  const characters = new Set<number>();
  for (let index = 0; index < cmap.readUInt16BE(2); index++) {
    const table = cmap.subarray(cmap.readUInt32BE(8 + index * 8));
    const format = table.readUInt16BE(0);
    if (format === 12) {
      for (let group = 0; group < table.readUInt32BE(12); group++) {
        const last = table.readUInt32BE(20 + group * 12);
        for (let code = table.readUInt32BE(16 + group * 12); code <= last; code++) characters.add(code);
      }
    } else if (format === 4) {
      const width = table.readUInt16BE(6);
      for (let segment = 0; segment < width; segment += 2) {
        const first = table.readUInt16BE(16 + width + segment);
        const last = Math.min(table.readUInt16BE(14 + segment), 0xfffe);
        const rangeAt = 16 + width * 3 + segment;
        const range = table.readUInt16BE(rangeAt);
        const delta = table.readUInt16BE(16 + width * 2 + segment);
        for (let code = first; code <= last; code++) {
          const glyph = range ? table.readUInt16BE(rangeAt + range + (code - first) * 2) : (code + delta) & 0xffff;
          if (glyph) characters.add(code);
        }
      }
    } else if (format !== 0 && format !== 6 && format !== 14) {
      throw new Error(`cmap format ${String(format)} is not read here`);
    }
  }
  return characters;
}

const tokens = readFileSync(join(process.cwd(), 'src', 'styles', 'tokens.css'), 'utf8');

function unicodeRange(file: string): Set<number> {
  const rule = tokens.split('@font-face').find((text) => text.includes(`/fonts/${file}`)) ?? '';
  const list = /unicode-range:([^;]+);/.exec(rule)?.[1] ?? '';
  return new Set(
    list.split(',').flatMap((part) => {
      const [first = 0, last = first] = part
        .trim()
        .slice(2)
        .split('-')
        .map((hex) => parseInt(hex, 16));
      return Array.from({ length: last - first + 1 }, (_, step) => first + step);
    }),
  );
}

const FILES = ['inter-var.woff2', 'jetbrains-mono-var.woff2', 'geist-var.woff2', 'geist-mono-var.woff2'];

describe('the hint in an empty code editor', () => {
  it('is drawn with the text font, because the code font has no key signs', () => {
    const page = ['src', 'platforms', 'codeforces', 'features', 'problem-page', 'problem-page.css'];
    const css = readFileSync(join(process.cwd(), ...page), 'utf8');
    expect(unicodeRange('jetbrains-mono-var.woff2').has(0x21b5)).toBe(false);
    expect(/\.oc-editor__text::placeholder \{([^}]*)\}/.exec(css)?.[1]).toContain('font-family: var(--oc-font-sans);');
  });
});

describe('the font of the tabs in the top bar', () => {
  it('has the letters of the menu of Codeforces in English and in Russian', () => {
    const characters = charactersOf(join(process.cwd(), 'src', 'platforms', 'codeforces', 'skin', 'tab-font.woff2'));
    const printable = Array.from({ length: 0x7e - 0x20 + 1 }, (_, step) => 0x20 + step);
    const russian = [...Array.from({ length: 64 }, (_, step) => 0x410 + step), 0x401, 0x451];
    expect([...printable, ...russian].filter((code) => !characters.has(code))).toEqual([]);
  });
});

describe('the unicode-range of each font', () => {
  it.each(FILES)('of %s lists exactly the characters the file has', (file) => {
    const characters = charactersOf(join(process.cwd(), 'public', 'fonts', file));
    // Text on a page holds neither: the parser replaces U+0 and turns U+D into a line break.
    characters.delete(0);
    characters.delete(0xd);
    expect(characters.size).toBeGreaterThan(200);
    expect([...unicodeRange(file)].sort((a, b) => a - b)).toEqual([...characters].sort((a, b) => a - b));
  });
});
