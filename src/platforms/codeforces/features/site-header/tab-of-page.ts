/** The tab that Codeforces marks on the pages of each section, by the first part of their path. */
const TAB_BY_SECTION: Readonly<Record<string, string>> = {
  '': '/',
  top: '/top',
  catalog: '/catalog',
  contests: '/contests',
  contest: '/contests',
  gyms: '/gyms',
  gym: '/gyms',
  problemset: '/problemset',
  groups: '/groups/my',
  ratings: '/ratings',
  edu: '/edu/courses',
  apiHelp: '/apiHelp',
  calendar: '/calendar',
  help: '/help',
};

/** Pages of those sections on which Codeforces marks no tab. */
const WITHOUT_TAB = /^\/(?:contests\/with|contest\/\d+\/(?:my|problems))(?:\/|$)/;

/**
 * The key of the tab that Codeforces will mark on the page at `url`, or null when it marks none there. Read from every
 * saved page of the lab: the mark of the bar moves to this tab before the page answers, so a wrong guess moves twice.
 */
export function tabOfPage(url: URL): string | null {
  if (WITHOUT_TAB.test(url.pathname)) return null;
  return TAB_BY_SECTION[url.pathname.split('/')[1] ?? ''] ?? null;
}
