// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { MOST_GROWTH, timeByLength } from '@@/tools/test-setup/time-growth';

import { markdownToHtml } from './clipboard';
import { createMarkdownEditor } from './markdown-editor';

const ID = 'dQw4w9WgXcQ';
const VIDEO = `https://www.youtube.com/watch?v=${ID}`;
/** CodeMirror puts empty images beside its widgets, for the caret. */
const PICTURE = 'img:not(.cm-widgetBuffer)';
const ALLOWED_ATTRIBUTES =
  /^(?:class|style|role|title|href|target|rel|type|src|alt|loading|decoding|referrerpolicy|draggable|tabindex|dir|name|id|spellcheck|autocorrect|autocapitalize|writingsuggestions|translate|contenteditable|language|width|height|viewbox|fill|stroke|stroke-.+|d|checked|aria-.+|data-.+)$/i;

function open(doc: string, { editable = false, full = true } = {}): { parent: HTMLElement; play: () => void } {
  const parent = document.createElement('div');
  document.body.replaceChildren(parent);
  createMarkdownEditor({
    parent,
    doc,
    label: 'Note',
    placeholder: '',
    onChange: () => undefined,
    onDone: () => undefined,
    editable,
    full,
  });
  return { parent, play: () => parent.querySelector<HTMLElement>('.cm-md-video button, .cm-md-video-row')?.click() };
}

const HOSTILE = `[click](javascript:alert(1)) and <img src=x onerror=alert(1)>

<script>alert(1)</script>

<iframe src="https://evil.example"></iframe>

![p](https://evil.example/p.png)

[data](data:text/html,<script>alert(1)</script>)

https://www.youtube.com/watch?v=${ID}"onload="alert(1)

https://youtu.be/aaaaaaaaaa"

| <img src=x onerror=alert(1)> | [x](javascript:alert(1)) |
| --- | --- |
| <script>alert(1)</script> | https://evil.example/a.png |

[<b onclick=alert(1)>b</b>](https://a.example/"onclick="alert(1))`;

describe('a hostile note', () => {
  it.each([
    { editable: true, full: true },
    { editable: false, full: true },
    { editable: false, full: false },
  ])('stays text, with editable $editable and full $full', (view) => {
    const { parent } = open(HOSTILE, view);
    expect(parent.querySelectorAll(`script, iframe, ${PICTURE}, object, embed, form, link, base`)).toHaveLength(0);
    for (const element of parent.querySelectorAll('*'))
      for (const { name, value } of element.attributes) {
        expect(name).toMatch(ALLOWED_ATTRIBUTES);
        if (/^(?:href|src|data-oc-href)$/.test(name)) expect(value).toMatch(/^https?:\/\//);
      }
    expect(parent.textContent).toContain('onerror=alert(1)');
  });

  it('copies as HTML without a script, an event or an unsafe address', () => {
    const html = markdownToHtml(HOSTILE);
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    expect(body.querySelectorAll('script, iframe, img')).toHaveLength(0);
    expect(body.querySelectorAll('[onerror], [onclick], [onload], [href^="javascript"], [href^="data"]')).toHaveLength(
      0,
    );
  });

  it.each([
    ['links', `${'[a](https://a.example) '.repeat(40)}\n\n`],
    ['one line whose marks never close', `**a [${VIDEO} `],
    ['videos and tables', `- x\n${VIDEO}\n\n| a |\n| - |\n| b |\n\n`],
  ])(
    'of 1 MB opens in time that follows the length: %s',
    (_name, piece) => {
      const { growth, ms } = timeByLength(1_000_000, (length) => {
        const doc = piece.repeat(Math.ceil(length / piece.length));
        return () => open(doc, { full: false });
      });
      expect(growth).toBeLessThan(MOST_GROWTH);
      expect(ms).toBeLessThan(5000);
    },
    60_000,
  );
});

describe('a video in a note', () => {
  it('asks YouTube for nothing in the short preview', () => {
    const { parent } = open(VIDEO, { full: false });
    expect(parent.querySelector('.cm-md-video-row')?.textContent).toContain('YouTube video');
    expect(parent.querySelectorAll(`iframe, ${PICTURE}`)).toHaveLength(0);
  });

  it('shows one picture, and the player only after a click', () => {
    const { parent, play } = open(`${VIDEO}&t=1m30s`);
    expect([...parent.querySelectorAll<HTMLImageElement>(PICTURE)].map((img) => img.src)).toEqual([
      `https://i.ytimg.com/vi/${ID}/hqdefault.jpg`,
    ]);
    expect(parent.querySelector('.cm-md-video-time')?.textContent).toBe('1:30');
    expect(parent.querySelector('iframe')).toBeNull();
    play();
    const frame = parent.querySelector('iframe');
    expect(frame?.getAttribute('src')).toBe(`https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&start=90`);
    expect(frame?.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
    expect(frame?.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(frame?.getAttribute('loading')).toBe('lazy');
  });

  it('inside a sentence is a name, with no picture', () => {
    const { parent } = open(`See ${VIDEO} first`);
    expect(parent.querySelector('.cm-md-chip')).not.toBeNull();
    expect(parent.querySelectorAll(`iframe, ${PICTURE}`)).toHaveLength(0);
  });
});
