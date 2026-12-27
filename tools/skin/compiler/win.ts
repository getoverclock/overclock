import type { Specificity } from './specificity';

/**
 * How compiled rules win over Codeforces' own stylesheets. Kit authors never write this by hand, so another
 * strategy can replace it without touching a kit file. The reasons for this one are in docs/skin-engine.md.
 */
export interface WinStrategy {
  /**
   * The compound for the html element that starts every compiled selector: the guard that keeps the rule off in
   * Classic, plus the specificity that beats the site, plus `pad` to even out catalog selectors.
   */
  rootCompound(scope: SkinScope, pad: Specificity): string;
  /** True when a declaration of this property gets `!important`. */
  forces(property: string): boolean;
}

/**
 * The kit applies in every design system; a system file applies only in its own system and beats the kit. A top bar
 * style file has two scopes: its page rules (`bar`) apply while `<html>` names the style, and beat the kit but not a
 * design system. Its rules inside `@container oc-bar style(--oc-bar-style: <id>)` (`bar-part`) follow the nearest
 * bar instead, so they also draw a preview of the style on a page that uses another one.
 */
export type SkinScope =
  | { readonly kind: 'kit' }
  | { readonly kind: 'system'; readonly id: string }
  | { readonly kind: 'bar'; readonly id: string }
  | { readonly kind: 'bar-part'; readonly id: string };

/** The weight every vocabulary name has in a compiled selector, whatever raw selector it stands for. */
export const NAME_WEIGHT: Specificity = [1, 4, 3];

/**
 * Properties that Codeforces' scripts and Overclock's own code set through inline styles to show, hide, move and
 * size things. A forced declaration would override those, so these never get `!important`.
 */
const SCRIPT_OWNED = new Set([
  'display',
  'visibility',
  'opacity',
  'position',
  'inset',
  'top',
  'right',
  'bottom',
  'left',
  'z-index',
  'transform',
  'translate',
  'rotate',
  'scale',
  'width',
  'height',
  'overflow',
  'overflow-x',
  'overflow-y',
  'clip-path',
  'pointer-events',
  'content-visibility',
  'will-change',
  'view-transition-name',
]);

/** `position-area` stays normal too: an important one beats the fallbacks that turn a layer at the end of the window. */
const NEVER_FORCED_PREFIX = /^(?:--|animation|transition|position-area)/;

/** The attribute guard of a scope, and the ids it adds to the two that beat the site so it beats the kit's rules. */
function guardOf(scope: SkinScope): { guard: string; extraIds: number } {
  switch (scope.kind) {
    case 'system':
      return { guard: `[data-oc-ds="${scope.id}"]`, extraIds: 1 };
    case 'bar':
      return { guard: `[data-oc-ds][data-oc-bar="${scope.id}"]`, extraIds: 0 };
    case 'bar-part':
      return { guard: '[data-oc-ds]', extraIds: 1 };
    case 'kit':
      return { guard: '[data-oc-ds]', extraIds: 0 };
  }
}

/**
 * Two id selectors in a `:not()` on the html compound beat every site selector (the site uses at most one id), and
 * `!important` on paint and box properties beats the site's own important declarations and inline style
 * attributes. Measured on real pages.
 */
export const ROOT_ID_PREFIX: WinStrategy = {
  rootCompound(scope, pad) {
    const { guard, extraIds } = guardOf(scope);
    const types = pad[2] > 0 ? `${'o '.repeat(pad[2] - 1)}o` : '';
    return `html${guard}:not(${types}${'#_'.repeat(2 + extraIds + pad[0])}${'._'.repeat(pad[1])})`;
  },
  forces(property) {
    const name = property.toLowerCase();
    return !NEVER_FORCED_PREFIX.test(name) && !SCRIPT_OWNED.has(name);
  },
};
