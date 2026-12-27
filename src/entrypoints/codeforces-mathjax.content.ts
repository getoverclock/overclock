import { defineContentScript } from 'wxt/utils/define-content-script';

import { MATHJAX_TYPESET_MESSAGE } from '@/platforms/codeforces/mathjax-bridge';
import { CODEFORCES_PAGES } from '@/platforms/codeforces/site-pages';

interface MathJaxHub {
  // eslint-disable-next-line @typescript-eslint/naming-convention -- MathJax 2 API name.
  readonly Queue: (command: readonly [string, MathJaxHub, Element]) => void;
}

declare global {
  interface Window {
    MathJax?: { Hub?: MathJaxHub };
  }
}

/**
 * Runs in the page's own JavaScript world, where Codeforces' MathJax lives, and typesets statements that
 * Overclock inserts (peek panels, debrief). The isolated content script asks for it with `requestTypeset`.
 */
export default defineContentScript({
  matches: CODEFORCES_PAGES,
  world: 'MAIN',
  runAt: 'document_idle',
  main() {
    // Set on every page where Overclock runs, in every look; a paused page does not have it.
    if (!document.documentElement.hasAttribute('data-oc-mode')) return;
    window.addEventListener('message', (event: MessageEvent<{ type?: string; id?: string }>) => {
      if (event.source !== window || event.data.type !== MATHJAX_TYPESET_MESSAGE || !event.data.id) return;
      const node = document.querySelector(`#${CSS.escape(event.data.id)}`);
      const hub = window.MathJax?.Hub;
      if (node && hub) hub.Queue(['Typeset', hub, node]);
    });
  },
});
