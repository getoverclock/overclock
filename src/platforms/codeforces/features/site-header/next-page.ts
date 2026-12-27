/** The address of another page of this site, or null for a place on this page and for another site. */
function otherPage(address: string): URL | null {
  const url = new URL(address, location.href);
  if (url.origin !== location.origin) return null;
  const isPlaceHere = url.hash !== '' && url.pathname === location.pathname && url.search === location.search;
  return isPlaceHere ? null : url;
}

/** The link a press will follow in this tab: a plain press of the main button, not one that opens another tab. */
function pressedLink(event: PointerEvent): HTMLAnchorElement | null {
  const isPlain = event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
  // A finger that lands on a link may be the start of a scroll.
  if (!isPlain || event.pointerType === 'touch') return null;
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
  return link && link.target !== '_blank' && !link.hasAttribute('download') ? link : null;
}

/**
 * Calls `show` with the page this tab is about to load, and with null once that page is not coming: the navigation
 * was stopped, another one took its place, the press ended without one, or the browser brought this page back.
 *
 * The browser's `navigate` event tells it for every way to leave the page: a link, the palette, a key, the Back button.
 * A press on a link of `bar` tells it earlier, by as long as the button is held. Nothing here waits for a time.
 */
export function followNextPage(bar: HTMLElement, show: (next: URL | null) => void): void {
  if (!('navigation' in window)) return; // Chrome 102; before it the mark moves when the next page is there.
  let coming: { readonly page: URL | null } | null = null;
  let pressed = false;

  window.navigation.addEventListener('navigate', ({ destination, hashChange, downloadRequest, signal }) => {
    if (destination.sameDocument || hashChange || downloadRequest !== null) return;
    const started = { page: otherPage(destination.url) };
    coming = started;
    show(started.page);
    signal.addEventListener('abort', () => {
      if (coming !== started) return;
      coming = null;
      show(null);
    });
  });

  bar.addEventListener('pointerdown', (event) => {
    const link = pressedLink(event);
    const next = link && otherPage(link.href);
    if (!next) return;
    pressed = true;
    show(next);
  });
  const endPress = (): void => {
    if (!pressed) return;
    pressed = false;
    // The click, and the navigation it starts, come in the same task as the release.
    setTimeout(() => {
      if (!pressed) show(coming?.page ?? null);
    });
  };
  window.addEventListener('pointerup', endPress, true);
  window.addEventListener('pointercancel', endPress, true);
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    coming = null;
    pressed = false;
    show(null);
  });
}
