import { isProblemsetListPath } from '@/platforms/codeforces/page-routes';
import { isRatingTag } from '@/platforms/codeforces/rating-tag';

import type { SkinAdapter } from './adapter';

/** Attribute on `#pageContent` when it starts with a tab row (`.second-level-menu`). */
export const TAB_ROW_ATTRIBUTE = 'data-oc-tab-row';

/** Marks `#pageContent` when it starts with a tab row. */
export const tabRowLayout: SkinAdapter = {
  name: 'tab-row-layout',
  selector: '#pageContent > .second-level-menu',
  reason:
    'Whether a page has a tab row is known only from a child of #pageContent, and :has() on #pageContent restyles the whole page on every insertion.',
  looks: 'all',
  adapt(element) {
    const content = element.parentElement;
    if (!content) return;
    content.setAttribute(TAB_ROW_ATTRIBUTE, '');
  },
};

/** One fact a rule used to test with `:has()`: when `child` appears, `anchor` of it gets `attribute`. */
interface ChildMarker {
  readonly child: string;
  readonly anchor: (child: Element) => Element | null;
  readonly attribute: `data-oc-${string}`;
}

const parent = (child: Element): Element | null => child.parentElement;
const itself = (child: Element): Element => child;

/**
 * Attributes that stand in for `:has()`, and for inline style tests above a rule's subject. Each is set when its child
 * is parsed or inserted, which is when the rule started to match. Codeforces renders these parts on the server and
 * never changes them later.
 */
export const CHILD_MARKERS: readonly ChildMarker[] = [
  { child: '.datatable > div > table', anchor: parent, attribute: 'data-oc-table-holder' },
  {
    child: '.datatable table.problems',
    anchor: (child) => child.closest('.datatable'),
    attribute: 'data-oc-problem-list',
  },
  { child: '.userbox > .right-frame', anchor: parent, attribute: 'data-oc-userbox-framed' },
  {
    child: 'table.problems th img[src*="lightning"]',
    anchor: (child) => child.closest('table.problems'),
    attribute: 'data-oc-with-lightning',
  },
  {
    child: 'table.problems tr.accepted-problem .ProblemRating',
    anchor: (child) => child.closest('table.problems'),
    attribute: 'data-oc-with-solved-rating',
  },
  { child: '#sidebar .roundbox > .personal-sidebar', anchor: parent, attribute: 'data-oc-personal-box' },
  {
    child: '#sidebar #change-hide-solved-status',
    // The other pages of the problemset have the same box, and no switch of ours.
    anchor: (child) => (isProblemsetListPath(location.pathname) ? child.parentElement : null),
    attribute: 'data-oc-duplicate-of',
  },
  { child: "td > a[href^='/list/']", anchor: parent, attribute: 'data-oc-list-name' },
  { child: 'td > div > a.groupName', anchor: parent, attribute: 'data-oc-group-line' },
  {
    child: 'li > a._EduCourseContentsStudyFrame_practiceResultsLink',
    anchor: parent,
    attribute: 'data-oc-edu-results',
  },
  {
    child: '.user-contests-table td > div > .rated-user ~ .rated-user',
    anchor: parent,
    attribute: 'data-oc-handle-change',
  },
  {
    child: "#pageContent > div > .roundbox[style*='width: 30em'] > form",
    anchor: parent,
    attribute: 'data-oc-account-box',
  },
  {
    child: "#pageContent > div > .roundbox[style*='width: 30em'] > form",
    anchor: (child) => child.parentElement?.parentElement ?? null,
    attribute: 'data-oc-account-page',
  },
  { child: 'div > form#locationSelect', anchor: parent, attribute: 'data-oc-location-box' },
  { child: '.topic > div:not([class]) > span > a.tag', anchor: parent, attribute: 'data-oc-tag-list' },
  { child: 'td > table.subformContainer', anchor: parent, attribute: 'data-oc-subform-cell' },
  {
    child: 'tr > td > table.subformContainer',
    anchor: (child) => child.parentElement?.parentElement ?? null,
    attribute: 'data-oc-subform-row',
  },
  {
    child: '#pageContent > div.CalendarPage_calendar',
    anchor: (child) => {
      const first = child.parentElement?.firstElementChild;
      return first?.matches('div:not([class])') && first !== child ? first : null;
    },
    attribute: 'data-oc-calendar-title',
  },
  {
    child: 'td > div > a.groupName',
    anchor: (child) => child.parentElement?.parentElement ?? null,
    attribute: 'data-oc-group-cell',
  },
  {
    child: 'td > span > .toggle-favourite',
    anchor: (child) => (child.closest('tr')?.querySelector('td > div > a.groupName') ? child.parentElement : null),
    attribute: 'data-oc-group-star',
  },
  {
    child: "#pageContent > .action-link > div > a[href='/lists/new']",
    anchor: (child) => child.closest('#pageContent'),
    attribute: 'data-oc-lists-page',
  },
  { child: '.topic > div:not([class])', anchor: itself, attribute: 'data-oc-attached' },
  {
    child: "td > a[href^='/list/']",
    anchor: (child) => child.closest('table'),
    attribute: 'data-oc-list-table',
  },
  {
    child: 'table.rtable .contest-state-phase',
    anchor: (child) => child.closest('table.rtable'),
    attribute: 'data-oc-contest-box',
  },
  {
    child: '#sidebar .roundbox > .tag-box',
    anchor: (child) => (isRatingTag(child) ? child.parentElement : null),
    attribute: 'data-oc-difficulty-box',
  },
  {
    child: '#sidebar .roundbox > .tag-box',
    anchor: (child) => (isRatingTag(child) ? child : null),
    attribute: 'data-oc-rating-tag',
  },
  {
    child: '#sidebar .roundbox > .tag-box',
    anchor: (child) => (isRatingTag(child) ? null : child.parentElement),
    attribute: 'data-oc-tag-list-box',
  },
  { child: "#pageContent > [style*='margin:3em 1em']", anchor: itself, attribute: 'data-oc-recent-action' },
  { child: "table.problems td > div[style*='float: right']", anchor: itself, attribute: 'data-oc-row-tags' },
  { child: ".problems td > div[style*='position: relative']", anchor: itself, attribute: 'data-oc-limits-row' },
  {
    child: "#pageContent > div[style*='text-align:center'] > div.contest-name",
    anchor: parent,
    attribute: 'data-oc-contest-heading',
  },
  {
    child: "#pageContent > div[style^='text-align:right;color:']",
    anchor: itself,
    attribute: 'data-oc-standings-note',
  },
  {
    child:
      ".topic .ttypography p[style*='text-align: center'] > a[style*='padding'], .topic > .content center > a[style*='padding']",
    anchor: parent,
    attribute: 'data-oc-button-row',
  },
  {
    child:
      ".topic > .content [style*='background-color'][style*='padding']:is(a, span) :is(a, b, big, em, font, i, small, span, strong, u)",
    anchor: itself,
    attribute: 'data-oc-button-label',
  },
  {
    child:
      ".topic > .content > .ttypography > p:first-child > img:is([align='left'], [align='right'], [style*='float: left'], [style*='float: right'])",
    anchor: parent,
    attribute: 'data-oc-lead-float',
  },
  { child: "#sidebar div.setting-name[style*='display: inline']", anchor: itself, attribute: 'data-oc-inline-setting' },
  { child: "#gym-filter-form > div[style*='position']", anchor: itself, attribute: 'data-oc-check-row' },
  { child: ".comment-table .info > div[style*='padding:0.5em']", anchor: itself, attribute: 'data-oc-comment-head' },
  { child: "span[style*='padding: 0 0.35em'] > a.tag", anchor: parent, attribute: 'data-oc-tag-item' },
  { child: ".usertalks td > div[style*='margin: 1em 0']", anchor: itself, attribute: 'data-oc-talk-status' },
  {
    child: ".sidebox div[style^='text-align:center;border-bottom'], .sidebox div[style='text-align:center;']",
    anchor: itself,
    attribute: 'data-oc-sidebar-notice',
  },
];

/** Sets the `CHILD_MARKERS` classes. */
export const childMarkers: SkinAdapter = {
  name: 'child-markers',
  selector: CHILD_MARKERS.map((marker) => marker.child).join(', '),
  reason:
    'A :has() rule makes every element its subject could match re-check its children on each DOM change, and an inline style test above the subject restyles its descendants on every inline style change; both made style recalculation on long pages several times slower.',
  looks: 'all',
  adapt(element) {
    for (const marker of CHILD_MARKERS) {
      if (!element.matches(marker.child)) continue;
      const anchor = marker.anchor(element);
      anchor?.setAttribute(marker.attribute, '');
    }
  },
};
