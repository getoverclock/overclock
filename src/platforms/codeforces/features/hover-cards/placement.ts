/** A rectangle in viewport pixels. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Where the card goes, in viewport pixels, and on which side of the link. */
export interface Placement {
  readonly left: number;
  readonly top: number;
  readonly side: 'below' | 'above';
}

/** Space between the link and the card. */
export const CARD_GAP = 8;
/** Smallest space between the card and the viewport edge. */
export const VIEWPORT_MARGIN = 8;

/**
 * Places a card of `size` next to `anchor`: below and left-aligned by default, above when it does not fit below
 * and fits better above, or on `keptSide`, and shifted sideways to stay inside the viewport.
 */
export function placeCard(
  anchor: Box,
  size: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number },
  gap = CARD_GAP,
  keptSide?: Placement['side'],
): Placement {
  const below = anchor.top + anchor.height + gap;
  const spaceBelow = viewport.height - VIEWPORT_MARGIN - below;
  const spaceAbove = anchor.top - gap - VIEWPORT_MARGIN;
  const side = keptSide ?? (size.height <= spaceBelow || spaceBelow >= spaceAbove ? 'below' : 'above');
  const top = side === 'below' ? below : anchor.top - gap - size.height;
  const maxLeft = viewport.width - VIEWPORT_MARGIN - size.width;
  const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.left, maxLeft));
  return { left: Math.round(left), top: Math.round(Math.max(VIEWPORT_MARGIN, top)), side };
}
