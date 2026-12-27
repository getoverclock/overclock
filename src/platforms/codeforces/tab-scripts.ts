import { browser } from 'wxt/browser';

/**
 * Scripts that a tab loads only when the user opens what they draw, each built from the entrypoint of its name in
 * `src/entrypoints`.
 */
const TAB_SCRIPTS = {
  'comment-answers': '/comment-answers.js',
  'comment-editor': '/comment-editor.js',
  'home-mark-picker': '/home-mark-picker.js',
  'note-editor': '/note-editor.js',
  'notes-view': '/notes-view.js',
  'practice-view': '/practice-view.js',
  'rank-up': '/rank-up.js',
  'renew-check': '/renew-check.js',
  'rich-editor': '/rich-editor.js',
  'share-card': '/share-card.js',
  'talk-window': '/talk-window.js',
  ...(import.meta.env.OC_EDITOR_SUBMIT && ({ 'editor-request-card': '/editor-request-card.js' } as const)),
} as const;
export type TabScript = keyof typeof TAB_SCRIPTS;

/** The stylesheet a script's entrypoint imports, which the tab needs before the script draws. */
const TAB_STYLES: Partial<Record<TabScript, string>> = {
  'comment-editor': '/assets/comment-editor.css',
  'home-mark-picker': '/assets/home-mark-picker.css',
  'note-editor': '/assets/note-editor.css',
  'rich-editor': '/assets/rich-editor.css',
  'share-card': '/assets/share-card.css',
  'talk-window': '/assets/talk-window.css',
  ...(import.meta.env.OC_EDITOR_SUBMIT && { 'editor-request-card': '/assets/editor-request-card.css' }),
};

/** Scripts that run in the page's own world, beside Codeforces' scripts, and so without any extension API. */
const PAGE_WORLD_SCRIPTS: ReadonlySet<string> = new Set<TabScript>(['comment-answers', 'renew-check']);

const LOAD_MESSAGE = 'oc-tab-script-load';

interface LoadMessage {
  readonly type?: string;
  readonly script?: string;
}

/** Asks the background to run `script` in this tab; resolves once it has run. */
export async function loadTabScript(script: TabScript): Promise<void> {
  await browser.runtime.sendMessage({ type: LOAD_MESSAGE, script });
}

/** Background side: runs the script in the frame that asks. */
export function startTabScriptLoader(): void {
  browser.runtime.onMessage.addListener(
    (message: LoadMessage | null, sender, sendResponse: (loaded: boolean) => void) => {
      const tabId = sender.tab?.id;
      const script = message?.script ?? '';
      const file = Object.hasOwn(TAB_SCRIPTS, script) ? TAB_SCRIPTS[script as TabScript] : undefined;
      if (message?.type !== LOAD_MESSAGE || tabId === undefined || !file) return undefined;
      const target = { tabId, frameIds: [sender.frameId ?? 0] };
      const style = TAB_STYLES[script as TabScript];
      Promise.resolve(style && browser.scripting.insertCSS({ target, files: [style] }))
        .then(() =>
          browser.scripting.executeScript({
            target,
            files: [file],
            world: PAGE_WORLD_SCRIPTS.has(script) ? 'MAIN' : 'ISOLATED',
            // Without this Chrome waits for the page to be idle, and a page that starts at My practice shows it late.
            injectImmediately: true,
          }),
        )
        .then(
          () => {
            sendResponse(true);
          },
          (error: unknown) => {
            console.error(`[Overclock] ${script} did not load`, error);
            sendResponse(false);
          },
        );
      return true;
    },
  );
}
