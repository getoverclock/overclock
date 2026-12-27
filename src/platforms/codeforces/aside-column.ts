/** Pages with a sidebar column. It holds their own boxes: filters, the contest, tags, top users, the outline of Help. */
const COLUMN_PAGES: readonly RegExp[] = [
  /^\/(?:index)?$/,
  /^\/contests(?:\/(?!with\/)|$)/,
  /^\/(?:blog|ratings|gyms|mashups?|edu|catalog|help|apiHelp|lists?)(?:\/|$)/,
  /^\/(?:problemset|acm)(?:\/|$)/,
  /^\/(?:group\/[^/]+\/)?(?:contest|gym)\/\d+(?:\/|$)/,
  /^\/contestRegistra(?:tion|nts)\//,
  /^\/group\/[^/]+/,
];

/** Pages of the families above whose table or form takes the whole width. */
const FULL_WIDTH_PAGES: readonly RegExp[] = [
  /^\/(?:problemset|acm\/problemset)\/(?:status|customtest)(?:\/|$)/,
  /^\/(?:group\/[^/]+\/)?(?:contest|gym)\/\d+\/(?:standings|problems|customtest|submission)(?:\/|$)/,
];

/**
 * Whether the page at `path` has a sidebar column. The address alone decides it, never the boxes that Codeforces sends:
 * a box that shows on many pages, such as Streams, then cannot take a quarter of the width of a page that Overclock
 * draws in full. A page that is not listed has no column. docs/codeforces-boxes.md says where each box goes.
 */
export function hasAsideColumn(path: string): boolean {
  return COLUMN_PAGES.some((page) => page.test(path)) && !FULL_WIDTH_PAGES.some((page) => page.test(path));
}
