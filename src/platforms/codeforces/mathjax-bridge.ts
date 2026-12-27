/** Message type the MathJax content script listens for in the page's main world. */
export const MATHJAX_TYPESET_MESSAGE = 'oc-typeset';

/**
 * Asks Codeforces' MathJax to render the formulas inside the element with `id`. MathJax lives in the page's own
 * JavaScript world, so the request goes through `postMessage` to `codeforces-mathjax.content.ts`.
 */
export function requestTypeset(id: string): void {
  window.postMessage({ type: MATHJAX_TYPESET_MESSAGE, id }, '*');
}
