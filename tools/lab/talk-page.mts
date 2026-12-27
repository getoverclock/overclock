/**
 * The page behind "Reply" in Talks, `/usertalk?talk=<id>`, which no saved page shows. The markup and the script are
 * Codeforces' own, read from the live page on 2026-12-25; every word, name and number in them is invented here. The
 * page around the form is the saved list of talks without its rows, and the site's own scripts run in it.
 */
import type { Page } from 'playwright';

const OWN = 'lab_member';
const OTHER = 'lab_friend';
const LONG = `Here is the whole idea.<br><br>${'Sort the segments by their right end and keep the best sum so far in a tree. '.repeat(9)}<br><br>The last line of the long message.&nbsp;<div><br><div><br></div></div>`;
type Message = readonly [from: string, time: string, html: string];
const FIRST: readonly Message[] = [
  [OTHER, '12.06.2026 18:02', 'Hi! Did you look at problem E of the last round?'],
  [OWN, '12.06.2026 18:09', 'Yes'],
  [
    OWN,
    '12.06.2026 18:11',
    'It is a segment tree with a sorted list.<br>First sort by the right end.<br><br>Then ask for the best sum.&nbsp;',
  ],
  [
    OTHER,
    '12.06.2026 18:20',
    `<div>I read <a href="/blog/entry/1">this post</a> and a second one,</div><div>but <b>my code</b> is too slow:</div><div>1. sort</div><div>2. walk</div><div><br></div>`,
  ],
  [OTHER, '12.06.2026 18:21', 'Can you look at it?'],
  [OWN, '14.06.2026 09:30', LONG],
  [OTHER, '14.06.2026 20:15', 'Thanks, that helps a lot :)&nbsp;<div>I will try it tonight.</div><div><br></div>'],
];
const SHORT: readonly Message[] = [
  ...FIRST.slice(0, 5),
  [OWN, '13.06.2026 09:30', 'Send me the link, I have time after lunch.'],
  [OTHER, '13.06.2026 09:31', 'Great, thank you!'],
  [OTHER, '13.06.2026 09:31', 'It is <a href="/contest/4/submission/1">this submission</a>.'],
];
const CODE: readonly Message[] = [
  ...FIRST.slice(3, 5),
  [
    OWN,
    '13.06.2026 09:30',
    'Your loop walks over the whole list. Keep a pointer:<pre>int r = 0;\nfor (int l = 0; l &lt; n; l++) {\n    while (r &lt; n &amp;&amp; sum + a[r] &lt;= limit) sum += a[r++];\n    best = max(best, r - l);\n    sum -= a[l];\n}</pre>Each number goes in once and out once, so it is $$$O(n)$$$.',
  ],
  [OWN, '13.06.2026 09:32', 'The same idea is in <a href="/problemset/problem/279/B">279B</a>.'],
  [
    OTHER,
    '13.06.2026 10:05',
    `Now it runs in 46 ms! This is my picture of it:<br><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='120'%3E%3Crect width='320' height='120' fill='%23cde'/%3E%3Cpath d='M20 100L90 60L160 80L230 30L300 45' fill='none' stroke='%23246' stroke-width='4'/%3E%3C/svg%3E">`,
  ],
  [OTHER, '13.06.2026 10:05', 'Thank you!'],
];

export interface TalkPageOptions {
  /** `reply` and `short` have a history, `code` one with code and a picture, `long` 70 messages, `new` none. */
  readonly kind: 'reply' | 'short' | 'code' | 'long' | 'new';
  /** The talk in the address; the newest one when it is missing. */
  readonly talk?: number;
  /** More HTML for the form, for a check that breaks the page on purpose. */
  readonly extra?: string;
}

const person = (handle: string): string =>
  `<a href="/profile/${handle}" title="${handle === OWN ? 'Specialist' : 'Pupil'} ${handle}" class="rated-user user-${handle === OWN ? 'cyan' : 'green'}">${handle}</a>`;

const FIRST_ID = 5000001;
function messagesOf(kind: TalkPageOptions['kind']): readonly Message[] {
  if (kind === 'long') return Array.from({ length: 10 }, () => FIRST).flat();
  return { reply: FIRST, short: SHORT, code: CODE, new: [] }[kind];
}

function historyRow(messages: readonly Message[]): string {
  const full = messages.map(
    ([, , html], at) =>
      `<div class="history-full-content" id="history-full-content-${String(FIRST_ID + at)}" style="display: none">
                                            ${html}
                                        </div>`,
  );
  const lines = messages.map(
    ([from, time], at) => `<div data-talkid="${String(FIRST_ID + at)}" style="font-size:1.2rem">
${person(from)}
<span style="float: right; margin-right: 0.5em;" class="smaller"><span class="format-humantime" title="${time} UTC+3.0">${time}</span></span>
</div>
<div id="history-text-content-${String(FIRST_ID + at)}" style="background-color: #f4f4f4; margin: 0.25em 0.5em 1em 0; line-height: 1.3em; font-size: 1.2rem; padding: 0.25em;"></div>`,
  );
  return `<tr>
<td style="font-weight: bold;text-align: center; padding: 2em;">History</td>
<td class="talk-text">${full.join('\n')}
<div class="talk-content" style="margin-bottom: 1.5em; max-height: 12em; width: 672px; overflow-x: auto; overflow-y: auto;">
${lines.join('\n')}
</div></td></tr>`;
}

function talkForm(kind: TalkPageOptions['kind']): string {
  const messages = messagesOf(kind);
  return `<div class="send-talk-form" style="display: none;">
<form action="#" method="post"><input type="hidden" name="csrf_token" value="lab">
<input type="hidden" name="action" value="sendMessage">
<input type="hidden" name="other" value="${OTHER}">
<table><tbody>${messages.length ? historyRow(messages) : ''}
<tr><td style="text-align: center; padding: 2em; font-size: 0.85em;">
<h4 style="padding-bottom: 1em;">Message to</h4>
<div class="avatar">
<a href="/profile/${OTHER}" style="position: relative;"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Crect width='120' height='120' fill='%23f2b880'/%3E%3Ccircle cx='60' cy='48' r='24' fill='%23573d2a'/%3E%3Cpath d='M12 120a48 44 0 0 1 96 0z' fill='%23376e6f'/%3E%3C/svg%3E"/></a>
<div>${person(OTHER)}</div>
</div></td>
<td><textarea data-drafts-id="UserTalkFrame" name="content" class="wysiwyg" rows="20" cols="80"></textarea></td></tr>
<tr><td>&nbsp;</td><td>
<div style="margin-top: 1em; text-align: left; font-size: 1.2rem;" class="alert alert-success ttypography"><ul>
<li>Advertising, hiring, commercial offers, spam are prohibited.</li>
<li>Messages, letters and invitations are not anonymous.</li>
<li>Questions and arguments on rounds in private messages are discouraged.</li>
</ul></div></td></tr>
<tr><td>&nbsp;</td><td style="text-align: center;"><input style="margin-top:1.5em;" class="submit" type="submit" value="Send"></td></tr>
</tbody></table>
<input type="hidden" name="_tta" value="123"></form></div>`;
}

const script = (talk: number): string => `<script>
$(function () {
  $('.usertalks .datatable tr').has('td').remove();
  $(".history-full-content").each(function () {
    var content = $(this).text().replace(/\\s\\s+/g, ' ');
    if (content.length > 500) { content = content.substr(0, 500) + '...'; }
    var id = $(this).attr("id").substr("history-full-content-".length);
    $("#history-text-content-" + id).text(content);
  });
  Codeforces.facebox(".send-talk-form", "//codeforces.com/codeforces.org/s/99633");
  window.userTalkConfirmed = false;
  $("#facebox .send-talk-form form").submit(function () {
    let $form = $(this);
    let $submitButton = $form.find('input[type="submit"]');
    $submitButton.prop('disabled', true);
    if (!window.userTalkConfirmed) {
      let $others = $form.find("input[name='other']");
      if ($others.length === 1) {
        $.post("/data/usertalk", { action: "findSendToUserConfirmation", targetHandle: $others.val() }, function (response) {
          if (response["success"] === "true") {
            const confirmation = response["confirmation"];
            if (confirmation && confirmation.length > 0) {
              if (confirm(confirmation)) { window.userTalkConfirmed = true; $form.submit(); }
            } else { window.userTalkConfirmed = true; $form.submit(); }
          } else { alert("Can not send"); $submitButton.prop('disabled', false); }
        }, "json");
        return false;
      } else { return true; }
    } else { return true; }
  });
  var replyTalk = $("#facebox [data-talkid=${String(talk)}]");
  var talkContent = $("#facebox .talk-content");
  if (replyTalk.length) {
    talkContent.scrollTop(replyTalk.offset().top - talkContent.offset().top + talkContent.scrollTop());
  }
  $('#facebox textarea.wysiwyg').wysiwyg({ controls: { html: { visible: true } } });
  $("#facebox textarea.wysiwyg").drafts({
    textDrafts: "Drafts", textUseIt: "Use it", url: "/data/draft", saveErrorMessage: "Can not save the draft",
    buttonContainerSelector: "#facebox div.wysiwyg", buttonXOffset: -5, buttonYOffset: 25,
    useItHandler: function (textarea, text) { $("#facebox iframe").contents().find("body.wysiwyg").html(text); }
  });
  Codeforces.addUserTalkCopyHandler();
});
</script>`;

export function talkAddress({ kind, talk = FIRST_ID + messagesOf(kind).length - 1 }: TalkPageOptions): string {
  const query = kind === 'new' ? `other=${OTHER}` : `talk=${String(talk)}`;
  return `/usertalk?${query}`;
}

/** Serves the page in `tab`. The extension's service worker would answer first, so it is passed by. */
export async function serveTalkPage(tab: Page, { kind, extra = '' }: TalkPageOptions): Promise<void> {
  const session = await tab.context().newCDPSession(tab);
  await session.send('Network.enable');
  await session.send('Network.setBypassServiceWorker', { bypass: true });
  await tab.route(
    (url) => url.pathname === '/usertalk' && url.search !== '',
    async (route) => {
      const request = route.request();
      if (request.method() !== 'GET') return route.fallback();
      const talk = Number(new URL(request.url()).searchParams.get('talk') ?? 0);
      const response = await route.fetch({ url: request.url().split('?')[0] });
      const saved = await response.text();
      const reader = /class="lang-chooser"[\s\S]*?href="\/profile\/([^"]+)"/.exec(saved)?.[1];
      const body = saved
        .replaceAll(reader ?? OWN, OWN)
        .replace(
          /<div class="datatable/,
          (list) => `${talkForm(kind).replace('</form>', `${extra}</form>`)}${script(talk)}${list}`,
        );
      return route.fulfill({ response, body });
    },
  );
}
