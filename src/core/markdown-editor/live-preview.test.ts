import { EditorSelection, EditorState } from '@codemirror/state';
import type { Decoration, DecorationSet } from '@codemirror/view';
import { describe, expect, it } from 'vitest';

import { safeLinkHref } from './link-text';
import { activeLineNumbers, buildPreviewDecorations } from './live-preview';
import { noteMarkdown } from './markdown-editor';

function stateOf(doc: string, caret = 0): EditorState {
  return EditorState.create({
    doc,
    selection: EditorSelection.cursor(caret),
    extensions: [noteMarkdown('cpp')],
  });
}

const DRAWING = { describe: () => null, short: false, playing: new Set<string>(), typing: false };

/** Each decoration as `from-to kind` (`hide`, a widget's class name, or the mark or line class), sorted. */
function describeDecorations(set: DecorationSet, doc: string): string[] {
  const out: string[] = [];
  set.between(0, doc.length, (from, to, value: Decoration) => {
    const spec = value.spec as { class?: string; widget?: object; attributes?: Record<string, string> };
    const kind = spec.widget
      ? spec.widget.constructor.name
      : (spec.class ?? (spec.attributes?.dir ? `dir=${spec.attributes.dir}` : 'hide'));
    const detail =
      spec.attributes?.['data-oc-href'] ?? (spec.attributes?.style?.startsWith('--oc-li') ? spec.attributes.style : '');
    out.push(`${String(from)}-${String(to)} ${kind}${detail ? ` ${detail}` : ''}`);
  });
  return out.sort();
}

function preview(doc: string, activeLines: number[] = []): string[] {
  return describeDecorations(buildPreviewDecorations(stateOf(doc), new Set(activeLines), DRAWING), doc);
}

describe('buildPreviewDecorations', () => {
  it('hides emphasis and code marks on lines away from the caret', () => {
    expect(preview('a **b** `c`')).toEqual(['10-11 hide', '2-4 hide', '5-7 hide', '8-11 cm-md-code', '8-9 hide']);
  });

  it('keeps the raw syntax on the line the caret is on', () => {
    expect(preview('a **b** `c`', [1])).toEqual(['8-11 cm-md-code']);
  });

  it('shows an address at the caret only while it is typed', () => {
    const doc = 'https://a.example/x';
    const draw = (typing: boolean) =>
      describeDecorations(
        buildPreviewDecorations(stateOf(doc, doc.length), new Set([1]), { ...DRAWING, typing }),
        doc,
      ).join();
    expect(draw(true)).not.toContain('LinkWidget');
    expect(draw(false)).toContain('LinkWidget');
  });

  it('hides a heading mark with its space and styles the line', () => {
    expect(preview('## Plan')).toEqual(['0-0 cm-md-h2', '0-3 hide']);
  });

  it('draws bullets and task boxes in a marker column with a hanging indent', () => {
    expect(preview('- item\n- [x] done')).toEqual([
      '0-0 cm-md-li --oc-li: 24px',
      '0-2 ListMarkerWidget',
      '13-17 cm-md-task-done',
      '7-13 ListMarkerWidget',
      '7-7 cm-md-li --oc-li: 24px',
    ]);
  });

  it('nests columns by depth and makes room for wide numbers', () => {
    const doc =
      '1. a\n2. b\n   - c\n'.repeat(1) + Array.from({ length: 9 }, (_, i) => `${String(i + 3)}. x`).join('\n');
    const lines = preview(doc).filter((d) => d.includes('cm-md-li'));
    expect(lines[0]).toBe('0-0 cm-md-li --oc-li: 32px');
    expect(lines).toContain('10-10 cm-md-li --oc-li: 56px');
  });

  it('keeps a list marker drawn while the caret is in the item text, and raw while it is in the marker', () => {
    const state = (caret: number) =>
      EditorState.create({
        doc: '- item',
        selection: EditorSelection.cursor(caret),
        extensions: [noteMarkdown('cpp')],
      });
    const kinds = (caret: number) =>
      describeDecorations(buildPreviewDecorations(state(caret), new Set([1]), DRAWING), '- item');
    expect(kinds(4)).toContain('0-2 ListMarkerWidget');
    expect(kinds(2)).toContain('0-2 ListMarkerWidget');
    expect(kinds(1)).toEqual([]);
  });

  it('marks ==highlights== and hides their marks', () => {
    expect(preview('a ==b== c')).toEqual(['2-4 hide', '2-7 cm-md-highlight', '5-7 hide']);
    expect(preview('a == b')).toEqual([]);
  });

  it('turns a link into its text with a safe target, and drops unsafe targets', () => {
    expect(preview('a [ed](https://codeforces.com/blog/1)')).toEqual([
      '2-3 hide',
      '3-5 cm-md-link https://codeforces.com/blog/1',
      '5-37 hide',
    ]);
    expect(preview('[x](javascript:alert(1))')).toContain('1-2 cm-md-link');
    expect(preview('a[i] + b[j][k]')).toEqual([]);
  });

  it('colours a span with a safe colour and hides its tags', () => {
    const doc = 'a <span style="color: orange">b</span>';
    expect(preview(doc)).toEqual(['2-30 hide', '30-31 cm-md-color oc-ink', '31-38 hide']);
    expect(preview('<span style="color: red;background:url(x)">b</span>')).toEqual([]);
  });

  it('colours a [text]{.name} span and hides its marks away from the caret', () => {
    const shown = preview('a [b **c**]{.red} d');
    expect(shown).toContain('2-3 hide');
    expect(shown).toContain('3-10 cm-md-color oc-ink');
    expect(shown).toContain('10-17 hide');
    expect(preview('a [b]{.red} d', [1])).toEqual(['3-4 cm-md-color oc-ink']);
    expect(preview('[b]{.zz} c')).toEqual([]);
  });

  it('draws $…$ maths off the caret line and leaves prices alone', () => {
    expect(preview('cost $O(n \\log n)$ here')).toEqual(['5-18 MathWidget']);
    expect(preview('cost $O(n)$ here', [1])).toEqual(['5-11 cm-md-math-source']);
    expect(preview('$5 and $10')).toEqual([]);
    expect(preview('$a_i + b_i$')).toEqual(['0-11 MathWidget']);
  });

  it('marks blank lines as gaps, except the caret line, an empty note and lines inside code', () => {
    expect(preview('a\n\nb')).toEqual(['2-2 cm-md-blank']);
    expect(preview('a\n\nb', [2])).toEqual([]);
    expect(preview('')).toEqual([]);
    expect(preview('```\na\n\nb\n```').filter((d) => d.includes('blank'))).toEqual([]);
  });

  it('gives right-to-left lines their own direction', () => {
    expect(preview('abc\nשלום')).toEqual(['4-4 dir=auto']);
  });

  it('hides the fences of a code block the caret is not in', () => {
    const doc = 'x\n```go\nfunc main() {}\n```';
    expect(preview(doc)).toEqual([
      '2-2 cm-md-codeblock cm-md-codeblock-first',
      '2-2 cm-md-fence',
      '2-7 hide',
      '23-23 cm-md-codeblock cm-md-codeblock-last',
      '23-23 cm-md-fence',
      '23-26 hide',
      '7-7 CopyCodeWidget',
      '8-8 cm-md-codeblock',
    ]);
    expect(preview(doc, [3]).filter((d) => d.endsWith('hide'))).toEqual([]);
  });
});

describe('activeLineNumbers', () => {
  it('lists every line a selection touches, and none without focus', () => {
    const state = EditorState.create({ doc: 'a\nb\nc', selection: EditorSelection.range(0, 3) });
    expect([...activeLineNumbers(state, true)]).toEqual([1, 2]);
    expect(activeLineNumbers(state, false).size).toBe(0);
  });
});

describe('safeLinkHref', () => {
  it('allows http and https, and makes www addresses https', () => {
    expect(safeLinkHref('www.example.com')).toBe('https://www.example.com/');
    expect(safeLinkHref('https://codeforces.com/blog/entry/1')).toBe('https://codeforces.com/blog/entry/1');
    expect(safeLinkHref('javascript:alert(1)')).toBeNull();
    expect(safeLinkHref('data:text/html,x')).toBeNull();
  });

  it('resolves a relative link against the page it is written on', () => {
    history.replaceState(null, '', '/contest/1/problem/A');
    expect(safeLinkHref('/problemset')).toBe(`${location.origin}/problemset`);
    expect(safeLinkHref('B')).toBe(`${location.origin}/contest/1/problem/B`);
  });
});
