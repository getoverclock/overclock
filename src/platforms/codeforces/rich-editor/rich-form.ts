import { IS_MAC } from '@/core/dom/keyboard';
import { logError } from '@/core/features/error-log';

import { RichActions } from './rich-actions';
import { buildRichTools } from './rich-tools';
import { WritingFrame } from './writing-frame';

const DRESSED = 'data-oc-rich-form';
const SOURCE = 'data-oc-rich-source';
/** The site writes the frame in its own time after it made the box around it. */
const LOOK_AGAIN_MS = 100;
const LOOKS = 100;

export type StopRichForm = () => void;
/** Gives the font rule of a look; the skin owns it. */
type FontRule = (system: string) => string;

declare global {
  interface Window {
    /** Set by the rich editor script. */
    ocDressRichEditor?: (editor: HTMLElement, fontRule: FontRule) => StopRichForm;
  }
}

/**
 * Our tools and colours on the site's rich text editor (`div.wysiwyg` with its frame), on any form but the one of Talks,
 * which has a window of its own. The editor stays the owner of the text and of what is sent.
 */
export function dressRichEditor(editor: HTMLElement, fontRule: FontRule): StopRichForm {
  let undress: StopRichForm | null = null;
  let looks = 0;
  const giveBack = (error: unknown): void => {
    logError('rich-form', error);
    const undo = undress;
    undress = null;
    try {
      undo?.();
    } catch (failure) {
      logError('rich-form', failure);
    }
  };
  const look = (): void => {
    looks += 1;
    if (looks > LOOKS || !editor.isConnected) {
      window.clearInterval(timer);
      return;
    }
    const frame = editor.querySelector('iframe');
    if (!frame?.contentDocument?.body.matches('.wysiwyg')) return;
    window.clearInterval(timer);
    try {
      undress = dress(editor, frame, frame.contentDocument, fontRule, giveBack);
    } catch (error) {
      giveBack(error);
    }
  };
  const timer = window.setInterval(look, LOOK_AGAIN_MS);
  look();
  return () => {
    window.clearInterval(timer);
    undress?.();
    undress = null;
  };
}

function dress(
  editor: HTMLElement,
  frame: HTMLIFrameElement,
  page: Document,
  fontRule: FontRule,
  giveBack: (error: unknown) => void,
): StopRichForm {
  const native = editor.querySelector<HTMLElement>('ul.toolbar');
  const textarea = editor.nextElementSibling;
  if (!native || !(textarea instanceof HTMLTextAreaElement)) return () => undefined;
  const life = new AbortController();
  const { signal } = life;
  const guard = (work: () => void): void => {
    try {
      work();
    } catch (error) {
      giveBack(error);
    }
  };
  const isSource = (): boolean => native.querySelector('li.html.active') !== null;
  const focus = (): void => {
    if (isSource()) {
      textarea.focus();
      return;
    }
    frame.contentWindow?.focus();
    page.body.focus();
  };
  // The frame is in design mode, where Tab stays in the text for good.
  const nextField = (): HTMLElement | undefined =>
    [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')].find(
      (node) =>
        node.tabIndex >= 0 &&
        !node.matches(':disabled') &&
        node.compareDocumentPosition(editor) === Node.DOCUMENT_POSITION_PRECEDING &&
        node.checkVisibility({ visibilityProperty: true }),
    );
  const sync = (): void => {
    guard(() => {
      const isHtml = isSource();
      editor.setAttribute(DRESSED, isHtml ? 'source' : 'text');
      textarea.toggleAttribute(SOURCE, isHtml);
      tools.sync(page, isHtml);
    });
  };
  const tools = buildRichTools(native, (name, item) => {
    guard(() => {
      actions.use(name, item);
    });
  });
  const actions = new RichActions({ page, textarea, panelAfter: tools.root, focus, onChange: sync });

  const styles = [editor, frame].map((node) => ({ node, width: node.style.width, minHeight: node.style.minHeight }));
  // The site copies the size of the text area as it was before our styles.
  for (const { node } of styles) node.style.width = node.style.minHeight = '';
  native.before(tools.root);
  editor.setAttribute(DRESSED, 'text');
  const writing = new WritingFrame(frame, page, fontRule);
  sync();

  for (const type of ['input', 'selectionchange', 'click']) page.addEventListener(type, sync, { signal });
  const onKey = (event: KeyboardEvent, isInFrame: boolean): void => {
    if (event.isComposing) return;
    const isMod = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (event.key === 'Escape' && (isInFrame || actions.holds(event.target))) {
      if (!actions.close()) return;
    } else if (isInFrame && isMod && !event.shiftKey && !event.altKey && event.code === 'KeyK') {
      if (!native.querySelector(':scope > li.createLink')) return;
      actions.openLink();
    } else if (isInFrame && event.key === 'Tab' && !isMod && !event.altKey) {
      if (event.shiftKey) tools.focus();
      else nextField()?.focus();
    } else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  page.addEventListener(
    'keydown',
    (event) => {
      guard(() => {
        onKey(event, true);
      });
    },
    { signal, capture: true },
  );
  window.addEventListener(
    'keydown',
    (event) => {
      guard(() => {
        onKey(event, false);
      });
    },
    { signal, capture: true },
  );
  const paint = new MutationObserver(() => {
    guard(() => {
      writing.paint();
    });
  });
  paint.observe(document.documentElement, { attributeFilter: ['data-oc-ds', 'data-oc-theme', 'data-oc-mode'] });

  return () => {
    life.abort();
    paint.disconnect();
    actions.remove();
    writing.remove();
    tools.root.remove();
    editor.removeAttribute(DRESSED);
    textarea.removeAttribute(SOURCE);
    for (const { node, width, minHeight } of styles) Object.assign(node.style, { width, minHeight });
  };
}
