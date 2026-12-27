import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

type FavouriteIcon = Settings['favouriteIcon'];

/** The site's own `localStorage` keeps the last choice, so the first paint already draws the right icon. */
const CACHE_KEY = 'oc-favourite-icon';

/** The icon of a favourite on a 24 by 24 grid. Filled, it means saved. */
export const FAVOURITE_ICON_PATHS: Readonly<Record<FavouriteIcon, readonly string[]>> = {
  star: ['M12 2.4 15.1 8.8 22 9.8 17 14.7 18.2 21.6 12 18.3 5.8 21.6 7 14.7 2 9.8 8.9 8.8z'],
  bookmark: ['m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z'],
};

let current: FavouriteIcon = 'star';
const listeners = new Set<() => void>();

/** The icon the user chose for favourites. */
export function favouriteIcon(): FavouriteIcon {
  return current;
}

/** Calls `redraw` whenever the user picks the other icon, in any tab. */
export function onFavouriteIconChanged(redraw: () => void): void {
  listeners.add(redraw);
}

function apply(icon: FavouriteIcon): void {
  if (icon === current) return;
  current = icon;
  for (const redraw of listeners) redraw();
}

/** Applies the saved icon before the first paint and follows changes from every tab. */
export function startFavouriteIconController(): void {
  try {
    apply(localStorage.getItem(CACHE_KEY) === 'bookmark' ? 'bookmark' : 'star');
  } catch {
    // The site may block storage; the icon then applies a moment later from extension storage.
  }
  const remember = (settings: Settings): void => {
    try {
      localStorage.setItem(CACHE_KEY, settings.favouriteIcon);
    } catch {
      // As above.
    }
    apply(settings.favouriteIcon);
  };
  void getSettings().then(remember);
  onSettingsChanged(remember);
}
