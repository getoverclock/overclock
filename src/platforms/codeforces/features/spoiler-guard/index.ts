import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { isProblemsetListPath, parseContestListRoute, parseProblemRoute } from '@/platforms/codeforces/page-routes';
import {
  PROBLEM_LIST_SETTINGS_KEY,
  type ProblemListSettings,
} from '@/platforms/codeforces/skin/adapters/contest-problem-columns';
import { hiddenRatingMark } from '@/platforms/codeforces/ui/hidden-rating';
import { ratingDisplayOf, ratingLevelChip, ratingRangeFor } from '@/platforms/codeforces/ui/rating-level';
import { DEFAULT_SETTINGS, getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

/** Codeforces' own problem ratings: the problemset's rating column and the tag box on a problem page. */
const NATIVE_RATINGS = 'table.problems .ProblemRating, #sidebar .tag-box[data-oc-rating-tag]';
const NATIVE_LEVEL_CLASS = 'oc-native-rating-level';
const NATIVE_HIDDEN_CLASS = 'oc-native-rating-hidden';

/**
 * Hides problem ratings and tags on problem pages and problem lists through classes on the root element, and puts a
 * color chip in the place of each native rating in the color mode.
 */
export const spoilerGuard: ContentFeature = {
  name: 'spoiler-guard',
  matches: (url) =>
    parseProblemRoute(url.pathname) !== null ||
    isProblemsetListPath(url.pathname) ||
    parseContestListRoute(url.pathname) !== null,
  async start() {
    let settings: Settings = DEFAULT_SETTINGS;
    let parsed = false;
    const apply = (next: Settings): void => {
      settings = next;
      applyHideClasses(next);
      dropRatingHints(next);
      if (parsed) syncNativeRatingLevels(next);
    };
    onSettingsChanged(apply);
    apply(await getSettings());
    await whenDocumentReady();
    parsed = true;
    syncNativeRatingLevels(settings);
  },
};

/** Opens the problemset at {@link addressWithoutRatingHints} when its own address tells ratings the mode does not show. */
function dropRatingHints(settings: Settings): void {
  if (!isProblemsetListPath(location.pathname)) return;
  const address = addressWithoutRatingHints(location.pathname, location.search, settings);
  if (address) location.replace(address);
}

/**
 * The address of a list whose rating range covers whole levels while numbers do not show, and without an order by
 * rating while ratings are hidden: the order alone ranks the problems, and the head that would change it is gone with
 * the column. Null when the address tells nothing.
 */
export function addressWithoutRatingHints(
  path: string,
  search: string,
  settings: Pick<Settings, 'ratingDisplay'>,
): string | null {
  const params = new URLSearchParams(search);
  const tags = params.get('tags');
  const levels = tags?.replace(/(?<=^|,)\s*(?=-?\d)(\d*)-(\d*)\s*(?=,|$)/g, (_, low: string, high: string) => {
    const [from, to] = ratingRangeFor(settings, Number(low), Number(high));
    return `${low && from}-${high && to}`;
  });
  const ordered = settings.ratingDisplay === 'hidden' && params.get('order')?.startsWith('BY_RATING');
  if (!ordered && (levels === undefined || levels === tags)) return null;
  if (levels) params.set('tags', levels);
  if (ordered) params.delete('order');
  const rest = params.toString();
  return rest ? `${path}?${rest}` : path;
}

/**
 * Puts a chip after each native rating the color mode covers and a hidden mark after each one the hidden mode covers in
 * a list, and takes both away in the other modes.
 */
export function syncNativeRatingLevels(settings: Settings): void {
  for (const own of document.querySelectorAll(`.${NATIVE_LEVEL_CLASS}, .${NATIVE_HIDDEN_CLASS}`)) own.remove();
  for (const native of document.querySelectorAll(NATIVE_RATINGS)) {
    const solved = native.closest('tr.accepted-problem') !== null;
    const rating = parseInt(native.textContent.trim().replace('*', ''), 10);
    const display = ratingDisplayOf(settings, solved);
    if (!rating || display === 'shown') continue;
    if (display === 'hidden' && !native.closest('table.problems')) continue;
    const own = display === 'color' ? ratingLevelChip(rating) : hiddenRatingMark();
    own.classList.add('oc', display === 'color' ? NATIVE_LEVEL_CLASS : NATIVE_HIDDEN_CLASS);
    native.after(own);
  }
}

function applyHideClasses(settings: Settings): void {
  const classes = document.documentElement.classList;
  classes.toggle('oc-hide-rating', settings.ratingDisplay === 'hidden');
  classes.toggle('oc-color-rating', settings.ratingDisplay === 'color');
  classes.toggle('oc-hide-tags', settings.hideTags);
  classes.toggle('oc-reveal-solved', settings.revealAfterSolve);
  const listSettings: ProblemListSettings = {
    ratingDisplay: settings.ratingDisplay,
    revealAfterSolve: settings.revealAfterSolve,
    solveChance: settings.solveChance,
  };
  try {
    localStorage.setItem(PROBLEM_LIST_SETTINGS_KEY, JSON.stringify(listSettings));
  } catch {
    // The site may block storage, or have filled it; the next list then settles a moment later.
  }
}
