/**
 * Boxes that Codeforces can add to a page and that the saved pages may lack. The markup is Codeforces' own, cut from
 * saved pages and, for Streams, from the live home page of 2026-12-23; every name in it is invented. The unknown box is
 * written on its class names.
 */

const box = (title: string, body: string): string => `<div class="roundbox sidebox borderTopRound " style="">
  <div class="caption titled">&rarr; ${title}
    <div class="top-links">
    </div>
  </div>
  ${body}
</div>
`;

const stream = (title: string, mark: string): string => `<div class="_StreamsSidebarFrame_stream">
    <div class="_StreamsSidebarFrame_name"><p class="_englishName _name">
      <a href="/stream/1">${title}</a>
    </p></div>
    <div class="_StreamsSidebarFrame_user">
      By <a href="/profile/lab_streamer" title="Master lab_streamer" class="rated-user user-orange">lab_streamer</a>
    </div>
    <div class="_StreamsSidebarFrame_countdown _StreamsSidebarFrame_timeMark">
      ${mark}
    </div>
  </div>`;

const contest = (phase: string, name: string, time: string, action = ''): string =>
  `<div style="text-align:center;border-bottom: 1px solid rgb(185, 185, 185);margin:0 -0.5em 0.5em -0.5em;padding: 0 1em 0.5em 1em;">
    <span class='contest-state-phase'>${phase}</span><br/><a href="/contests/9001">${name}</a><br/><span class='countdown'>${time}</span>${action}
  </div>`;

const row = (n: number): string =>
  `<tr><td>${String(n)}</td><td><a href="/profile/lab_member_${String(n)}">lab_member_with_a_long_name_${String(n)}</a></td><td>A note about this row that does not fit in a narrow column</td><td>${String(n * 137)}</td></tr>`;

/** The boxes of the side column by the name the check reports. */
export const SIDE_BOXES = {
  Streams: box(
    'Streams',
    `<div class="_StreamsSidebarFrame_frame">
      ${stream('Upsolving the last round with viewers', 'Running')}
      ${stream('Data structures from the start', 'Before stream <span class="countdown" noredirection="true">37:32:21</span>')}
    </div>
    <div class="bottom-links"><table style="width:100%;"><tbody><tr>
      <td style="text-align:left;">
      </td>
      <td style="text-align:right;"><a href="/streams">View all &rarr;</a></td>
    </tr></tbody></table></div>`,
  ),
  'Pay attention': box(
    'Pay attention',
    `<div style="padding: 0.5em;">
      ${contest('Contest is running', 'Lab Marathon Round 1', '02:11:09')}
      ${contest('Before contest', 'Lab Round 2 (Div. 1 + Div. 2, a name that takes two lines)', '31:09:12')}
      ${contest('Before contest', 'Lab Round 3 (Div. 3)', '4 days')}
    </div>`,
  ),
  'Find user': box(
    'Find user',
    `<form class="handleForm" method="post">
      <div style="padding:1em;text-align:right;"><label style="padding-right:1em;">Handle:
        <input style="width:12em;" type="text" class="handleBox"/></label></div>
      <div style="padding: 0 1em 1em 1em;text-align:right;"><input type="submit" value="Find"/></div>
    </form>`,
  ),
  'Lab survey': box(
    'Lab survey',
    `<div style="padding: 0.5em;"><table style="width: 900px;"><tbody>${Array.from({ length: 40 }, (_, n) => row(n + 1)).join('')}</tbody></table></div>`,
  ),
} as const;

export type SideBox = keyof typeof SIDE_BOXES;

/** The words of the notice that Codeforces showed on 2026-12-24. */
export const SITE_NOTICE_WORDS =
  'Codeforces and Polygon may be unavailable from <a href="/blog/entry/1">December 24, 20:00 (UTC)</a> to <a href="/blog/entry/2">December 25, 00:00 (UTC)</a> due to technical maintenance.';

/** A line of the site over the page with its cross, in the markup of the live home page of 2026-12-24. */
export const SITE_NOTICE = `<div style="margin:1em;text-align: center; position: relative;" class="alert alert-success lab-notice" data-infobarid="98">
        ${SITE_NOTICE_WORDS}
            <span class="infobar-close" style="position: absolute; top: 0.2em; right: 0.3em; cursor: pointer; font-size: 1.4em;">×</span>
    </div>`;

/** `html` with `boxes` first in the side column. A page that has no side column gets one, as when the server adds it. */
export function withSideBoxes(html: string, boxes: readonly SideBox[]): string {
  const markup = boxes.map((name) => SIDE_BOXES[name]).join('');
  if (html.includes('<div id="sidebar"')) return html.replace(/<div id="sidebar"[^>]*>/, (aside) => aside + markup);
  return html.replace(/<div id="pageContent"/, (content) => `<div id="sidebar">${markup}</div>\n${content}`);
}

/** `html` with a notice of the site at the top of its frame. */
export function withSiteNotice(html: string): string {
  return html.replace(/(<br style="height: 3em; clear: both;"\s*\/>)/, (gap) => gap + SITE_NOTICE);
}

/** `html` as a visitor without an account gets its header. */
export function asGuest(html: string): string {
  return html.replace(
    /<a href="\/profile\/[^"]*">[^<]*<\/a>(\s*\|\s*)<a href="[^"]*\/logout">[^<]*<\/a>/,
    (_, bar: string) => `<a href="/enter?back=%2F">Enter</a>${bar}<a href="/register">Register</a>`,
  );
}
