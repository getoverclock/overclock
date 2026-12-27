/**
 * The aside as other accounts get it. Codeforces adds a "Find user" box after the lists of top users for visitors who
 * are not signed in and for some accounts, and leaves "Pay attention" out when nothing is ahead. The saved pages come
 * from an account with "Pay attention" and without "Find user".
 */

/** The box as Codeforces writes it, with its own script. The token is invented. */
const FIND_USER = `<div class="roundbox sidebox borderTopRound " style="">
  <div class="caption titled">&rarr; Find user
    <div class="top-links">
    </div>
  </div>
  <form class="handleForm" method="post"><input type='hidden' name='csrf_token' value='lab'/>
    <div style="padding:1em;text-align:right;">
      <label style="padding-right:1em;">Handle:
        <input style="width:12em;" type="text" class="handleBox"/>
      </label>
    </div>
    <div style="padding: 0 1em 1em 1em;text-align:right;">
      <input style="height:1.65em;padding:0 0.75em;" type="submit" value="Find"/>
    </div>
  </form>
</div>
<script type="text/javascript">
  $(document).ready(function () {
    $(".handleBox").autocompleteHandle();
    $(".handleForm").attr("autocomplete", "off");
  });
</script>
`;

const BOX = /<div class="roundbox sidebox[^"]*"/g;

/** Where each box of the aside starts, with its title. The last one has no known end, so it is never taken out. */
function boxesOf(html: string): { at: number; title: string }[] {
  const aside = html.indexOf('<div id="sidebar"');
  const content = html.indexOf('<div id="pageContent"');
  if (aside < 0) return [];
  return [...html.matchAll(BOX)]
    .filter(({ index }) => index > aside && (content < aside || index < content))
    .map(({ index }) => ({
      at: index,
      title: /&rarr;\s*([^\n<]*)/.exec(html.slice(index, index + 900))?.[1]?.trim() ?? '',
    }));
}

/** `html` with "Find user" before "Recent actions", its place on Codeforces, or first in an aside without that box. */
export function withFindUser(html: string): string {
  const boxes = boxesOf(html);
  const place = boxes.find(({ title }) => title === 'Recent actions') ?? boxes[0];
  if (place) return html.slice(0, place.at) + FIND_USER + html.slice(place.at);
  return html.replace(/<div id="sidebar"[^>]*>/, (aside) => aside + FIND_USER);
}

/** `html` without the "Pay attention" box, as when no contest is ahead. */
export function withoutPayAttention(html: string): string {
  const boxes = boxesOf(html);
  const index = boxes.findIndex(({ title }) => title === 'Pay attention');
  const [box, next] = [boxes[index], boxes[index + 1]];
  return box && next ? html.slice(0, box.at) + html.slice(next.at) : html;
}
