import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

import { contrast } from '@/themes/color';
import { PALETTE_THEMES } from '@/themes/palette-themes';
import { readableColors } from '@/themes/theme-model';
import { fakeEditCommands } from '@@/tools/test-setup/native-edit-commands';
import { translatePage } from '@@/tools/test-setup/page-translator';

import { type CodeEditor, createCodeEditor } from './code-editor';

const nothing = { onEscape: vi.fn(), onSubmit: vi.fn(), onRunSamples: vi.fn() };

function mount(compiler = 'GNU G++23'): CodeEditor {
  CSS.highlights.clear();
  const editor = createCodeEditor('4A', nothing);
  const body = document.createElement('div');
  body.append(editor.root);
  document.body.replaceChildren(body);
  editor.setLanguage(compiler);
  return editor;
}

function write(editor: CodeEditor, code: string): void {
  editor.textarea.value = code;
  editor.textarea.dispatchEvent(new Event('input'));
}

const drawnLines = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.oc-editor__line')];
const drawnText = (): string[] => drawnLines().map((line) => line.textContent);
/** Every highlighted range of the page with the last word of its highlight's name. */
const marks = (): [string, AbstractRange][] =>
  [...CSS.highlights].flatMap(([name, highlight]) =>
    [...highlight].map((range): [string, AbstractRange] => [name.replace('oc-code-', ''), range]),
  );
/** happy-dom drops the text of a composition event. */
const composing = (type: string, data: string): Event => Object.assign(new Event(type), { data });
const colored = (): string[] =>
  drawnLines().flatMap((line) =>
    marks()
      .filter(([, range]) => range.startContainer === line.firstChild)
      .sort(([, a], [, b]) => a.startOffset - b.startOffset)
      .map(([name, { startOffset, endOffset }]) => `${name}:${line.textContent.slice(startOffset, endOffset)}`),
  );

describe('a page that Chrome translates', () => {
  it('keeps the drawn code equal to the code that Submit sends, also for what is typed later', () => {
    const editor = mount();
    write(editor, 'int main() {\n  return 0;\n}');
    translatePage(document.body);
    expect(drawnLines().map((line) => line.textContent)).toEqual(editor.textarea.value.split('\n'));
    write(editor, 'int main() { // typed later\n  return 0;\n}');
    expect(drawnLines().map((line) => line.textContent)).toEqual(editor.textarea.value.split('\n'));
  });
});

describe('the colors of the code box', () => {
  it('adds nothing while the box is empty and leaves nothing when it is empty again', () => {
    const editor = mount();
    editor.updateGutter();
    const empty = editor.textarea.parentElement?.innerHTML;
    expect(empty).not.toContain('oc-editor__layer');
    write(editor, 'int a;');
    expect(document.querySelector('.oc-editor__layer')).not.toBeNull();
    write(editor, '');
    expect(document.querySelector('.oc-editor__layer')).toBeNull();
  });

  it('draws the text at once, hidden from readers and from search', () => {
    const editor = mount();
    write(editor, 'int a = 1;\n\n\t"b" ');
    expect(drawnText()).toEqual(['int a = 1;', '', '\t"b" ']);
    expect(colored()).toEqual(['keyword:int', 'number:1', 'string:"b"']);
    const layer = document.querySelector('.oc-editor__layer');
    expect(layer?.getAttribute('aria-hidden')).toBe('true');
    expect(layer?.hasAttribute('inert')).toBe(true);
    expect(layer?.nextElementSibling).toBe(editor.textarea);
  });

  it('never changes the class of the text area with its text: the browser would lay out all of it again', () => {
    const editor = mount();
    const { className } = editor.textarea;
    expect(className).toContain('oc-editor__text--painted');
    write(editor, 'int a;');
    expect(editor.textarea.className).toBe(className);
    write(editor, '');
    expect(editor.textarea.className).toBe(className);
  });

  it('colors again when the language changes', () => {
    const editor = mount();
    write(editor, 'def f(): # x');
    expect(colored()).toEqual([]);
    editor.setLanguage('PyPy 3.10 (7.3.15, 64bit)');
    expect(colored()).toEqual(['keyword:def', 'comment:# x']);
  });

  it('changes the elements of the edited lines only', () => {
    const editor = mount();
    const lines = ['int a;', '/* one', 'two', 'three */', 'int b;', 'int c;'];
    write(editor, lines.join('\n'));
    const before = drawnLines();
    const texts = before.map((line) => line.firstChild);
    write(editor, lines.with(2, 'two */').join('\n'));
    // Also the text nodes: a new one makes the browser restyle every drawn line, about 2.5 ms per key.
    expect(drawnLines().every((line, i) => line === before[i] && line.firstChild === texts[i])).toBe(true);
    expect(colored().slice(0, 4)).toEqual(['keyword:int', 'comment:/* one', 'comment:two */', 'keyword:int']);
    write(editor, ['int a;', 'int new;', ...lines.slice(1)].join('\n'));
    expect(drawnLines()[5]).toBe(before[4]);
    expect(drawnText()).toEqual(['int a;', 'int new;', ...lines.slice(1)]);
  });

  it('draws only the lines around the view of a long file', () => {
    const editor = mount();
    const lines = Array.from({ length: 2000 }, (_, i) => `int x${i};`);
    write(editor, lines.join('\n'));
    expect(drawnText()).toEqual(lines.slice(0, 43));
    editor.textarea.scrollTop = 1000 * 20;
    editor.textarea.dispatchEvent(new Event('scroll'));
    expect(drawnText()).toEqual(lines.slice(989, 1042));
    expect(document.querySelector('.oc-editor__layer')?.scrollTop).toBe(20_000);
  });

  it('keeps the text right through many random edits', () => {
    const editor = mount();
    let lines = Array.from({ length: 300 }, (_, i) => `int x${i}; /* ${i} */`);
    for (let i = 0; i < 300; i++) {
      const at = (i * 37) % lines.length;
      lines = lines.toSpliced(at, i % 4, ...Array.from({ length: (i * 7) % 5 }, (_, k) => `${i}/${k} /*`));
      if (i % 9 === 0) editor.textarea.scrollTop = ((i * 53) % lines.length) * 20;
      write(editor, lines.join('\n'));
      const from = Math.max(0, Math.floor(editor.textarea.scrollTop / 20) - 11);
      expect(drawnText()).toEqual(lines.slice(from, from + drawnLines().length));
    }
  });

  it('underlines what an input method is composing', () => {
    const editor = mount();
    write(editor, 'int a;\n// x');
    editor.textarea.setSelectionRange(10, 10);
    editor.textarea.dispatchEvent(composing('compositionstart', ''));
    editor.textarea.dispatchEvent(composing('compositionupdate', 'にほ'));
    write(editor, 'int a;\n// にほx');
    expect(colored()).toContain('composed:にほ');
    editor.textarea.dispatchEvent(composing('compositionend', 'にほ'));
    expect(colored()).toEqual(['keyword:int', 'comment:// にほx']);
  });

  it('gives the plain box when switched off, and the colors when switched on again', () => {
    const editor = mount();
    write(editor, 'int a;');
    editor.setColors(false);
    expect(marks()).toEqual([]);
    expect(document.querySelector('.oc-editor__layer')).toBeNull();
    write(editor, 'int b;');
    expect(document.querySelector('.oc-editor__layer')).toBeNull();
    editor.setColors(true);
    expect(drawnText()).toEqual(['int b;']);
  });
});

describe('the styles of the layer', () => {
  const declarations = (file: string, selector: string): Map<string, string> => {
    const found = new Map<string, string>();
    postcss.parse(readFileSync(join(import.meta.dirname, file), 'utf8')).walkRules((rule) => {
      if (rule.parent?.type === 'atrule' || !rule.selectors.includes(selector)) return;
      rule.each((node) => {
        if (node.type === 'decl') found.set(node.prop, node.value);
      });
    });
    return found;
  };

  it('repeat what places the text in the text area', () => {
    const text = declarations('problem-page.css', '.oc-editor__text');
    const layer = declarations('code-layer.css', '.oc-editor__layer');
    for (const property of [
      'font',
      'font-size',
      'font-variant-ligatures',
      'line-height',
      'white-space',
      'tab-size',
      'color',
    ])
      expect([property, layer.get(property)]).toEqual([property, text.get(property)]);
  });
});

describe('the width of the layer', () => {
  it('is the scroll width of the text area, wider and narrower again', () => {
    const editor = mount();
    let scrollWidth = 900;
    Object.defineProperty(editor.textarea, 'clientWidth', { get: () => 900 });
    Object.defineProperty(editor.textarea, 'scrollWidth', { get: () => scrollWidth });
    const width = (): string | undefined => document.querySelector<HTMLElement>('.oc-editor__sheet')?.style.width;
    write(editor, 'int a;');
    expect(width()).toBe('');
    scrollWidth = 1560;
    write(editor, `int a;\n${'x'.repeat(200)}`);
    expect(width()).toBe('1560px');
    scrollWidth = 1580;
    document.fonts.dispatchEvent(new Event('loadingdone'));
    expect(width()).toBe('1580px');
    scrollWidth = 900;
    write(editor, 'int a;');
    expect(width()).toBe('');
  });
});

describe('the line number column', () => {
  it('has the width of its digits, not of the font that draws them', () => {
    const editor = mount();
    const digits = (): string => editor.gutter.style.getPropertyValue('--oc-editor-digits');
    write(editor, 'a\n'.repeat(8));
    expect(digits()).toBe('1');
    write(editor, 'a\n'.repeat(9));
    expect(digits()).toBe('2');
    write(editor, 'a\n'.repeat(99));
    expect(digits()).toBe('3');
  });
});

describe('the text size', () => {
  const height = (editor: CodeEditor): number => parseFloat(editor.textarea.style.height);
  const style = (editor: CodeEditor, name: string): string => editor.root.style.getPropertyValue(name);

  it('writes nothing while it is the usual one', () => {
    const editor = mount();
    editor.setTextSize(13);
    write(editor, 'int a;');
    expect(editor.root.getAttribute('style')).toBeNull();
    expect(height(editor)).toBe(224);
  });

  it.each([
    [12, 18],
    [18, 28],
    [24, 37],
  ])('of %i px gives every part a line of %i px', (size, line) => {
    const editor = mount();
    const lines = Array.from({ length: 2000 }, (_, i) => `int x${i};`);
    write(editor, lines.join('\n'));
    editor.setTextSize(size);
    expect(style(editor, '--oc-editor-text-size')).toBe(`${size}px`);
    expect(style(editor, '--oc-editor-line-height')).toBe(`${line}px`);
    // The room of 32 usual lines, which is also where the stylesheet ends the gutter.
    expect(height(editor)).toBe(664);
    write(editor, 'int a;\n'.repeat(12));
    expect(height(editor)).toBe(14 * line + 24);
    write(editor, lines.join('\n'));
    editor.textarea.scrollTop = 1000 * line;
    editor.textarea.dispatchEvent(new Event('scroll'));
    expect(drawnText()[0]).toBe('int x989;');
    const sheet = document.querySelector<HTMLElement>('.oc-editor__sheet');
    expect(sheet?.style.paddingTop).toContain(`${989 * line}px`);
    expect(sheet?.style.height).toContain(`${2000 * line}px`);
  });

  it('draws every line of a box taller than usual, as in Desk, also when smaller text brings more lines', () => {
    let tellSize = (): void => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        constructor(tell: () => void) {
          tellSize = tell;
        }
      },
    );
    const editor = mount();
    Object.defineProperty(editor.textarea, 'clientHeight', { get: () => 1200 });
    write(editor, 'int a;\n'.repeat(500));
    tellSize();
    editor.setTextSize(12);
    expect(drawnLines().length).toBeGreaterThanOrEqual(1200 / 18);
    vi.unstubAllGlobals();
  });

  it('keeps the line of the caret in its place', () => {
    const editor = mount();
    Object.defineProperty(editor.root, 'clientHeight', { get: () => 664 });
    write(editor, 'int a;\n'.repeat(500));
    editor.textarea.setSelectionRange(7 * 100, 7 * 100);
    editor.textarea.scrollTop = 100 * 20 - 200;
    editor.setTextSize(24);
    expect(100 * 37 - editor.textarea.scrollTop).toBe(200);
    expect(editor.gutter.scrollTop).toBe(editor.textarea.scrollTop);
    expect(editor.textarea.selectionStart).toBe(700);
  });
});

describe('one look for code', () => {
  /** The color of each kind of token: the rules of the solution viewer, or the ones of the code box. */
  const colorsIn = (file: string, selector: RegExp): Record<string, string> => {
    const found: Record<string, string> = {};
    postcss.parse(readFileSync(join(import.meta.dirname, file), 'utf8')).walkDecls('color', ({ parent, value }) => {
      const kind = parent?.type === 'rule' ? selector.exec(parent.selector)?.[1] : undefined;
      if (kind) found[kind] = value;
    });
    return found;
  };

  it('gives every token the color it has in the solution viewer', () => {
    const viewer = colorsIn('../../../../styles/components.css', /^& \.t-(\w)$/);
    const editor = colorsIn('code-layer.css', /::highlight\(oc-code-(\w+)\)$/);
    expect(editor).toEqual({
      keyword: viewer.k,
      type: viewer.t,
      function: viewer.p,
      string: viewer.s,
      number: viewer.n,
      comment: viewer.c,
    });
  });
});

describe('contrast on the editor card', () => {
  const readRoles = (): Record<string, string> => {
    const css = readFileSync(join(import.meta.dirname, '../../themes/site-tokens.css'), 'utf8');
    return Object.fromEntries(
      [...css.matchAll(/--site-([\w-]+): (#[\da-f]+);/g)].map(([, k, v]) => [k ?? '', v ?? '']),
    );
  };
  const classic = readRoles();
  const looks = [
    [
      'classic',
      classic.surface ?? '',
      Object.fromEntries(
        ['comment', 'keyword', 'string', 'number', 'function', 'type'].map((r) => [r, classic[`syntax-${r}`] ?? '']),
      ),
    ] as const,
    ...PALETTE_THEMES.map((theme) => [theme.id, theme.colors.surface, readableColors(theme)] as const),
  ];

  it.each(looks)('%s: text tokens reach 4.5 to 1 and comments 3 to 1', (_, surface, roles) => {
    for (const role of ['keyword', 'string', 'number', 'function', 'type', 'comment'] as const) {
      const floor = role === 'comment' ? 3 : 4.5;
      expect([role, contrast(roles[role], surface) >= floor]).toEqual([role, true]);
    }
  });
});

describe('the keys of the editor while text is composed', () => {
  it.each([{ isComposing: true }, { keyCode: 229 }])('do nothing of ours: %o', (state) => {
    const undo = fakeEditCommands();
    const editor = mount();
    write(editor, 'int a;');
    editor.textarea.focus();
    for (const key of [
      { key: 'Enter' },
      { key: 'Enter', ctrlKey: true },
      { key: "'", ctrlKey: true },
      { key: 'Tab' },
      { key: 'Escape' },
    ]) {
      const event = new KeyboardEvent('keydown', { ...key, bubbles: true, cancelable: true });
      for (const [name, value] of Object.entries(state)) Object.defineProperty(event, name, { value });
      editor.textarea.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(nothing.onSubmit).not.toHaveBeenCalled();
    expect(nothing.onRunSamples).not.toHaveBeenCalled();
    expect(nothing.onEscape).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(editor.textarea);
    expect(undo).toThrow('Nothing to undo');
  });
});
