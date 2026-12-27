/** Resolves once the DOM is parsed. Content scripts start before that, at `document_start`. */
export function whenDocumentReady(): Promise<void> {
  return new Promise((resolve) => {
    if (document.readyState === 'loading') {
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          resolve();
        },
        { once: true },
      );
    } else {
      resolve();
    }
  });
}

/**
 * Resolves as soon as `selector` matches, or once the DOM is parsed when it never does. Code that changes
 * elements parsed before that element can then run before the first paint, so nothing on screen jumps.
 */
export function whenElementParsed(selector: string): Promise<void> {
  return new Promise((resolve) => {
    if (document.readyState !== 'loading' || document.querySelector(selector)) {
      resolve();
      return;
    }
    const observer = new MutationObserver(() => {
      if (!document.querySelector(selector)) return;
      observer.disconnect();
      resolve();
    });
    observer.observe(document, { childList: true, subtree: true });
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        observer.disconnect();
        resolve();
      },
      { once: true },
    );
  });
}
