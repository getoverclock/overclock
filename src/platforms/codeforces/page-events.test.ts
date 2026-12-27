import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { emitPageEvent, onPageEvent } from './page-events';

const PLATFORM = import.meta.dirname;
/** Hears the site's own requests from the page's world. It carries no order: a call name, a status and an id. */
const FROM_THE_PAGE = 'features/comment-editor/comment-answers.ts';
const RAW_PAGE_EVENT = [
  /new\s+CustomEvent\(/,
  /(?:window|document)\.(?:add|remove)EventListener\(\s*(?:['"`]oc-|[A-Z][A-Z\d_]*\s*,)/,
  /(?:window|document)\.dispatchEvent\(\s*new\s+Event\(\s*(?:['"`]oc-|[A-Z][A-Z\d_]*\s*[,)])/,
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

describe('page events', () => {
  it('are the only window events the platform code sends itself: no file but this module sends or hears one by hand', () => {
    const hits = sourceFiles(PLATFORM).filter(
      (file) =>
        !['page-events.ts', FROM_THE_PAGE].includes(relative(PLATFORM, file)) &&
        RAW_PAGE_EVENT.some((pattern) => pattern.test(readFileSync(file, 'utf8'))),
    );
    expect(hits.map((file) => relative(PLATFORM, file))).toEqual([]);
  });

  it('hands the listener what the sender sent', () => {
    const received: unknown[] = [];
    onPageEvent('oc-open-test', (detail) => received.push(detail));
    emitPageEvent('oc-open-test', { id: 42 });
    expect(received).toEqual([{ id: 42 }]);
  });

  it('never leave the content script: the page hears none of them and can send none', () => {
    const listener = vi.fn();
    const pageListener = vi.fn();
    onPageEvent('oc-open-settings', listener);
    window.addEventListener('oc-open-settings', pageListener);
    window.dispatchEvent(new CustomEvent('oc-open-settings'));
    expect(listener).not.toHaveBeenCalled();
    pageListener.mockClear();
    emitPageEvent('oc-open-settings');
    expect(listener).toHaveBeenCalledOnce();
    expect(pageListener).not.toHaveBeenCalled();
  });

  it('tells the sender when a listener handled the event', () => {
    expect(emitPageEvent('oc-toggle-full-screen')).toBe(true);
    onPageEvent('oc-toggle-full-screen', (_detail, event) => {
      event.preventDefault();
    });
    expect(emitPageEvent('oc-toggle-full-screen')).toBe(false);
  });
});
