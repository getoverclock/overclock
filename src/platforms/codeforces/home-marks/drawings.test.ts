import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { colorsOfMark, findHomeMark, HOME_MARKS } from '@/themes/home-marks';

import type { HomeMarkForms } from './drawing';
import { finishDrawing, letterColor, symbolColor, WARM_SHARES, wholeMarkColor } from './paint';

const DIR = join(__dirname, 'drawings');
const readForms = (id: string): HomeMarkForms =>
  JSON.parse(readFileSync(join(DIR, `${id}.json`), 'utf8')) as HomeMarkForms;
const FORMS = ['m', 'short'] as const;
/** The plain word is a mark of the store build only (tools/build/store-logo.ts). */
const DRAWN = [...HOME_MARKS.map(({ id }) => id as string), 'word'];
/** The marks whose light comes from a render: a small grey picture inside the drawing. */
const WITH_LIGHT_MAP = ['plaque'];
const bytes = (text: string): number => new TextEncoder().encode(text).length;

describe('the drawings of the home marks', () => {
  it('has one drawing per mark and no other file', () => {
    expect(readdirSync(DIR).sort()).toEqual(DRAWN.map((id) => `${id}.json`).sort());
  });

  it.each(DRAWN)('draws %s in two forms with outlines of its own', (id) => {
    const forms = readForms(id);
    for (const form of FORMS) {
      expect(forms[form], form).not.toBe('');
      // What stands in the drawing itself is the one thing it may point at.
      const drawn = forms[form]
        .replaceAll(/url\(#oc-home-mark-[a-z-]+\)/g, '')
        .replaceAll(WITH_LIGHT_MAP.includes(id) ? /<image href="data:image\/webp;base64,[\w+/=]+"/g : /^$/g, '');
      expect(drawn).not.toMatch(/<text|font-family|href|url\(|<style|<script|<image|<use| on[a-z]+=/);
    }
    expect(forms.m).toMatch(/data-l="10"/);
    expect(forms.short).toMatch(/data-[ls]=|oc-brand__bar-1/);
  });

  it('has a short form of at most 22 px, the room beside a tab name in a bar of 360 px', () => {
    for (const id of DRAWN) {
      const tag = /<svg[^>]*>/.exec(readForms(id).short)?.[0] ?? '';
      const height = Number(/height:([\d.]+)px/.exec(tag)?.[1] ?? / height="(\d+)"/.exec(tag)?.[1]);
      const [, , boxWidth = 0, boxHeight = 1] = (/viewBox="([^"]+)"/.exec(tag)?.[1] ?? '').split(' ').map(Number);
      const zoom = Number(/zoom:([\d.]+)/.exec(tag)?.[1] ?? 1);
      const margin = Number(/--oc-mark-side:calc\([^*]+\*([\d.]+)px\)/.exec(tag)?.[1] ?? 0);
      expect(((height * boxWidth) / boxHeight + 2 * margin) * zoom, id).toBeLessThanOrEqual(22.3);
    }
  });

  it('stays small: 9,600 bytes for a mark with its short form, 23,000 with a light map, and 115,000 for all', () => {
    const sizes = DRAWN.map((id) => [id, bytes(readForms(id).m) + bytes(readForms(id).short)] as const);
    for (const [id, size] of sizes) expect(size, id).toBeLessThanOrEqual(WITH_LIGHT_MAP.includes(id) ? 23_000 : 9600);
    expect(sizes.reduce((sum, [, size]) => sum + size, 0)).toBeLessThanOrEqual(115_000);
  });
});

describe('the colours of a home mark', () => {
  const letters = Array.from({ length: 10 }, (_, index) => index + 1);

  it('are roles of the theme only', () => {
    for (const mark of HOME_MARKS) {
      for (const color of colorsOfMark(mark)) {
        const used = [wholeMarkColor(color), ...letters.flatMap((n) => [symbolColor(color, n), letterColor(color, n)])];
        for (const value of used) expect(value ?? '').not.toMatch(/#|rgb|hsl|oklch\(|oklab\(/);
      }
    }
  });

  it('are painted on every letter in Sunset and Ranks and leave no marker behind', () => {
    for (const mark of HOME_MARKS)
      for (const color of colorsOfMark(mark)) {
        const { full, short } = finishDrawing({ mark: mark.id, color, form: 'm' }, readForms(mark.id));
        expect(`${full}${short}`).not.toMatch(/data-[ls]=/);
        if (color === 'warm') for (const share of WARM_SHARES.slice(1)) expect(full).toContain(`${String(share)}%)`);
        if (color === 'rank') expect(full).toContain('var(--oc-rank-legendary)');
      }
  });

  it('reach the tones of a material in every preset, Plain too', () => {
    for (const id of ['fold', 'neon', 'plaque'] as const)
      for (const [color, role] of [
        ['plain', 'var(--site-text-2)'],
        ['accent', 'var(--site-accent-text)'],
      ] as const) {
        const { full } = finishDrawing({ mark: id, color, form: 'm' }, readForms(id));
        const bases = [...full.matchAll(/--c:([^;"]+)/g)].map(([, base]) => base);
        expect(bases.length, id).toBeGreaterThanOrEqual(10);
        expect(new Set(bases), id).toEqual(new Set([role]));
      }
  });

  it('scale the drawing for a low and for a high bar', () => {
    const forms = readForms('tile');
    const full = (form: 's' | 'm' | 'l'): string =>
      finishDrawing({ mark: 'tile', color: 'plain', form }, forms).full.split('>', 1)[0] ?? '';
    expect(full('s')).toBe('<span class="oc-home-mark__ink" style="zoom:0.82"');
    expect(full('l')).toBe('<span class="oc-home-mark__ink" style="zoom:1.28"');
    expect(full('m')).not.toContain('zoom');
  });

  it('never leave two style attributes on one element', () => {
    for (const mark of HOME_MARKS)
      for (const color of colorsOfMark(mark)) {
        const { full, short } = finishDrawing({ mark: mark.id, color, form: 'l' }, readForms(mark.id));
        for (const [tag] of `${full}${short}`.matchAll(/<[a-z][^>]*>/g))
          expect(tag.split(' style="').length, tag).toBeLessThanOrEqual(2);
      }
  });

  it('keep the bars of the logo in every preset', () => {
    for (const color of colorsOfMark(findHomeMark('logo')))
      expect(finishDrawing({ mark: 'logo', color, form: 'm' }, readForms('logo')).full).toContain('oc-brand__bar-1');
  });
});

describe('the files of the package', () => {
  it('ship no typeface for the marks: only the three of the pages and the one of the share picture', () => {
    const fonts = readdirSync(resolve(__dirname, '../../../../public'), { recursive: true, encoding: 'utf8' }).filter(
      (file) => /\.(?:woff2?|ttf|otf)$/.test(file),
    );
    expect(
      fonts.map((file) =>
        file
          .split('/')
          .at(-1)
          ?.replace(/[-.].*$/, ''),
      ),
    ).toMatchInlineSnapshot(`
      [
        "garamond",
        "garamond",
        "geist",
        "geist",
        "inter",
        "jetbrains",
      ]
    `);
  });
});
