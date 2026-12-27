/**
 * Parts of the page that 'parsed' adapters may adapt before `DOMContentLoaded`: as soon as the parser has gone past
 * them, which is before the first paint for a part near the top. The list of upcoming contests grows a card above it,
 * and a card that comes after the first paint pushes the whole list down. During a round the one list of the page stands
 * where the past contests do, and its link to all contests goes to the title row. The box of virtual contests beside it gets
 * shorter dates and so lower rows. The contests of the "Pay attention" box and the recent actions get their rows; aside-blocks.ts
 * names both boxes while they are parsed. A talk becomes a row of one line, and the list is longer than a window. The lessons of an Edu course and the list of courses are not
 * drawn until they are adapted. A row of the gym list loses two lines, and a date in a table (the groups) loses the line
 * it wraps to. A row of a person's contests loses one with its shorter date or contest name. The table of groups gives
 * its spare width to the names. A row of a rating list gets the title of its
 * rank above it. The settings form gets its section labels. The year list of the activity gets the name of its first
 * entry, which is wider than Codeforces' own, without waiting for the rest of the activity. The problems of a contest get their columns, and the limits are two lines, so
 * every row grows; the blocks under the table go to its edges.
 */
export const EARLY_PARTS = [
  ".contests-table tr[data-contestid]:has(a[href^='/gym/'])",
  '#pageContent .datatable td > .format-time',
  '.user-contests-table tr',
  '.ratingsDatatable tr',
  '#pageContent > .datatable:has(a.groupName)',
  '#settings-form',
  '.contestList > .datatable',
  '.contestList > .contests-table:not(.datatable ~ div) > .datatable',
  '.contestList div.notice.small',
  '.usertalks tr',
  '#sidebar > .virtual-contests',
  "#sidebar > [data-oc-aside-block='pay-attention']",
  "#sidebar > [data-oc-aside-block='recent-actions']",
  '#sidebar > ._EduRecentActionsSidebarFrame_recentActions',
  '#pageContent > div._EduCourseLandingPage_description',
  "#body[data-oc-edu='courses'] .datatable",
  "._UserActivityFrame_frame select[name='yearSelect']",
  '._UserActivityFrame_frame',
  '.datatable[data-oc-problem-columns-frame]',
  '.datatable[data-oc-problem-columns-frame] ~ div',
].join(', ');

/**
 * One element of Codeforces' markup that a stylesheet cannot fix, such as an inline `!important` style or text with
 * non-breaking spaces. The skin adapter scheduler runs every registered adapter on the elements its `selector`
 * matches, once per element, both on the parsed page and on elements added later.
 */
export interface SkinAdapter {
  /** Kebab-case name: the key in measurements and in error logs. */
  readonly name: string;
  /** Raw selector for the elements this adapter fixes. */
  readonly selector: string;
  /** One sentence: why a stylesheet cannot do this. Shown in the adapter list in the docs. */
  readonly reason: string;
  /**
   * Which looks the adapter runs in. 'skinned': only while `<html>` carries `data-oc-ds`, which the design system
   * controller sets for palette themes. 'restyled': every look that carries `oc-skin` on `<html>`,
   * which is every look except Classic. 'all': in every look, Classic included.
   */
  readonly looks: 'skinned' | 'restyled' | 'all';
  /**
   * 'added' (the default): adapt as soon as the element is in the page, which can be before its children are parsed.
   * 'parsed': adapt elements of the initial page at `DOMContentLoaded`, those in {@link EARLY_PARTS} once their part
   * is parsed, and elements added later as they arrive.
   */
  readonly when?: 'added' | 'parsed';
  /** Optional page filter. Must not touch the DOM. */
  matches?(url: URL): boolean;
  /** Brings one element to its target structure. Called once per element per activation. */
  adapt(element: HTMLElement): void;
  /** Undoes `adapt`, so a live switch to an unskinned look restores the page. */
  revert?(element: HTMLElement): void;
}
