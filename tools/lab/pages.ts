/** One Codeforces page the lab captures and screenshots. */
export interface LabPage {
  readonly id: string;
  /** Path and query. Placeholders in angle brackets are filled from the `vars` of the fixture index. */
  readonly path: string;
  readonly label: string;
}

/**
 * Every page type the lab covers. Paths that name the signed-in user or their submissions use placeholders, so this
 * file holds no personal data: `<handle>`, `<low-handle>` (a low-rated user), `<submission>` (an accepted
 * submission) and `<failed-submission>` (a rejected one).
 */
export const LAB_PAGES: readonly LabPage[] = [
  { id: 'home', path: '/', label: 'Home' },
  { id: 'problemset', path: '/problemset', label: 'Problemset' },
  { id: 'problemset-page2', path: '/problemset/page/2', label: 'Problemset page 2' },
  { id: 'problemset-tag', path: '/problemset?tags=greedy', label: 'Problemset by tag' },
  { id: 'problem', path: '/problemset/problem/2296/J', label: 'Problem (hard)' },
  { id: 'problem-easy', path: '/problemset/problem/4/A', label: 'Problem (easy)' },
  { id: 'problemset-status', path: '/problemset/status', label: 'Problemset status' },
  { id: 'problemset-standings', path: '/problemset/standings', label: 'Problemset standings' },
  { id: 'problemset-submit', path: '/problemset/submit', label: 'Problemset submit' },
  { id: 'practice', path: '/problemset#oc-practice', label: 'My practice' },
  { id: 'customtest', path: '/problemset/customtest', label: 'Custom test' },
  { id: 'contests', path: '/contests', label: 'Contests' },
  { id: 'contest', path: '/contest/2294', label: 'Contest' },
  { id: 'contest-problems', path: '/contest/2294/problems', label: 'Contest, all problems' },
  { id: 'contest-problem', path: '/contest/2294/problem/A', label: 'Contest problem' },
  { id: 'contest-standings', path: '/contest/2294/standings', label: 'Contest standings' },
  { id: 'contest-friends', path: '/contest/2294/standings/friends/true', label: 'Contest standings, friends' },
  { id: 'contest-status', path: '/contest/2294/status', label: 'Contest status' },
  { id: 'contest-my', path: '/contest/2294/my', label: 'Contest, my submissions' },
  { id: 'contest-submit', path: '/contest/2294/submit', label: 'Contest submit' },
  { id: 'submission', path: '/contest/<submission>', label: 'Submission (accepted)' },
  { id: 'failed-submission', path: '/contest/<failed-submission>', label: 'Submission (rejected)' },
  { id: 'gyms', path: '/gyms', label: 'Gyms' },
  { id: 'gym-contest', path: '/gym/106905', label: 'Gym contest' },
  { id: 'gym-problem', path: '/gym/106905/problem/A', label: 'Gym problem' },
  { id: 'groups', path: '/groups', label: 'Groups' },
  { id: 'ratings', path: '/ratings', label: 'Ratings' },
  { id: 'ratings-friends', path: '/ratings/friends/true', label: 'Ratings, friends' },
  { id: 'top', path: '/top', label: 'Top' },
  { id: 'catalog', path: '/catalog', label: 'Catalog' },
  { id: 'edu', path: '/edu/courses', label: 'EDU courses' },
  { id: 'edu-course', path: '/edu/course/2', label: 'EDU course' },
  { id: 'api-help', path: '/apiHelp', label: 'API help' },
  { id: 'api-methods', path: '/apiHelp/methods', label: 'API methods' },
  { id: 'calendar', path: '/calendar', label: 'Calendar' },
  { id: 'help', path: '/help', label: 'Help' },
  { id: 'blog-entry', path: '/blog/entry/159436', label: 'Contest announcement' },
  { id: 'blog-tutorial', path: '/blog/entry/159570', label: 'Contest tutorial' },
  { id: 'blog', path: '/blog/<handle>', label: 'User blog' },
  { id: 'recent-actions', path: '/recent-actions', label: 'Recent actions' },
  { id: 'profile', path: '/profile/<handle>', label: 'Own profile' },
  { id: 'profile-other', path: '/profile/tourist', label: 'Top-rated profile' },
  { id: 'profile-low', path: '/profile/<low-handle>', label: 'Low-rated profile' },
  { id: 'submissions', path: '/submissions/<handle>', label: 'Own submissions' },
  { id: 'user-contests', path: '/contests/with/<handle>', label: 'Own contests' },
  { id: 'friends', path: '/friends', label: 'Friends' },
  { id: 'favourites', path: '/favourite/problems', label: 'Favourite problems' },
  { id: 'lists', path: '/lists', label: 'Lists' },
  { id: 'settings', path: '/settings/general', label: 'Settings, general' },
  { id: 'settings-social', path: '/settings/social', label: 'Settings, social' },
  { id: 'talks', path: '/usertalk', label: 'Talks' },
  { id: 'search', path: '/search?query=dp', label: 'Search' },
  { id: 'enter', path: '/enter', label: 'Enter, signed out' },
  { id: 'register', path: '/register', label: 'Register, signed out' },
  { id: 'password-recovery', path: '/passwordRecovery', label: 'Password recovery, signed out' },
  { id: 'not-found', path: '/this-page-does-not-exist', label: 'Missing page' },
];

/**
 * Pages `lab derive-ratings` and `lab derive-friends` make from the saved ratings and friends pages. A command uses them only when `--pages` names them, so
 * a run over every page needs captured pages alone.
 */
const DERIVED_PAGES: readonly LabPage[] = [
  { id: 'ratings-any-time', path: '/ratings/all/true', label: 'Ratings, everyone of any time' },
  { id: 'ratings-country', path: '/ratings/country/India', label: 'Ratings, the own country' },
  { id: 'ratings-wide-country', path: '/ratings/country/United%20States', label: 'Ratings, a wide country' },
  { id: 'ratings-small-country', path: '/ratings/country/Sri%20Lanka', label: 'Ratings, a country with few cities' },
  { id: 'ratings-country-58', path: '/ratings/country/India/page/58', label: 'Ratings, the last page of a country' },
  { id: 'ratings-city', path: '/ratings/country/India/city/Guwahati', label: 'Ratings, the own city' },
  {
    id: 'ratings-city-large',
    path: '/ratings/country/India/city/Pune',
    label: 'Ratings, a city with many organizations',
  },
  {
    id: 'ratings-own-organization',
    path: '/ratings/organization/<own-organization>',
    label: 'Ratings, the own college',
  },
  {
    id: 'ratings-own-organization-3',
    path: '/ratings/organization/<own-organization>/page/3',
    label: 'Ratings, the own college, the page of the user',
  },
  { id: 'ratings-organization', path: '/ratings/organization/<organization>', label: 'Ratings, an organization' },
  { id: 'ratings-spelling', path: '/ratings/organization/<spelling>', label: 'Ratings, a rare spelling' },
  { id: 'friends-0', path: '/friends?people=0', label: 'Friends, 0 invented people' },
  { id: 'friends-1', path: '/friends?people=1', label: 'Friends, 1 invented person' },
  { id: 'friends-3', path: '/friends?people=3', label: 'Friends, 3 invented people' },
  { id: 'friends-12', path: '/friends?people=12', label: 'Friends, 12 invented people' },
  { id: 'friends-60', path: '/friends?people=60', label: 'Friends, 60 invented people' },
  { id: 'friends-500', path: '/friends?people=500', label: 'Friends, 500 invented people' },
];

/** The lab pages with the given ids, or every captured page without ids. Throws on an unknown id and on an empty selection. */
export function selectLabPages(ids?: readonly string[]): LabPage[] {
  if (!ids) return [...LAB_PAGES];
  const known = [...LAB_PAGES, ...DERIVED_PAGES];
  const unknown = ids.filter((id) => !known.some((page) => page.id === id));
  if (unknown.length > 0) throw new Error(`unknown lab page ${unknown.join(', ')}`);
  const pages = known.filter((page) => ids.includes(page.id));
  if (pages.length === 0) throw new Error('no lab page selected');
  return pages;
}

/** Replaces the `<name>` placeholders in a page path with the values captured in the fixture index. */
export function resolvePagePath(page: LabPage, vars: Readonly<Record<string, string>>): string {
  return page.path.replaceAll(/<([\w-]+)>/g, (match, name: string) => vars[name] ?? match);
}
