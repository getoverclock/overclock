/**
 * The list of talks, `/usertalk`, with invented people and messages in the markup of the saved page, and a stand-in for
 * "Dialogues", `/usertalks`, which no saved page shows: its rows are a guess. Nothing a check does here reaches a server.
 */
import type { Page } from 'playwright';

const OWN = 'lab_member';
const face = (ground: string, skin: string, shirt: string): string =>
  `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 96 96'%3E%3Crect width='96' height='96' fill='%23${ground}'/%3E%3Ccircle cx='48' cy='38' r='19' fill='%23${skin}'/%3E%3Cpath d='M10 96a38 34 0 0 1 76 0z' fill='%23${shirt}'/%3E%3C/svg%3E`;
const PEOPLE: Readonly<Record<string, readonly [rank: string, color: string, picture: string]>> = {
  [OWN]: ['Specialist', 'cyan', face('cdd', '876', '456')],
  lab_friend: ['Pupil', 'green', face('f4b77d', '5b3d2b', '376e6f')],
  setter_two: ['Grandmaster', 'red', face('9fb8e8', 'f0c9a5', '2d3a66')],
  quiet_expert_with_a_long_name: ['Expert', 'blue', face('c9b2e6', '8d5a3c', '5a3b7a')],
  mint_leaf: ['Candidate Master', 'violet', face('a8dcc0', 'e8b48c', 'b0503c')],
  new_here: ['Newbie', 'gray', face('d8d8d0', 'c98f63', '444')],
};

interface Talk {
  readonly from: string;
  readonly to: string;
  readonly html: string;
  readonly time: string;
  readonly isRead: boolean;
  readonly isStarred: boolean;
}
const talk = (from: string, to: string, html: string, time: string, isRead: boolean, isStarred = false): Talk => ({
  ...{ from, to, html, time, isRead, isStarred },
});
export const TALKS: readonly Talk[] = [
  talk('lab_friend', OWN, 'It is <a href="/contest/4/submission/1">this submission</a>.', '25.12.2026 09:31', false),
  talk('setter_two', OWN, 'We take your problem C. Can you write a second solution?', '25.12.2026 08:12', false, true),
  talk(OWN, 'quiet_expert_with_a_long_name', 'Thank you for the hack, I learned a lot.', '24.12.2026 21:40', false),
  talk('mint_leaf', OWN, 'Do we train on Sunday?<br>We need one more person.', '24.12.2026 16:05', true),
  talk(OWN, 'lab_friend', 'Send me the link, I have time after lunch.', '13.06.2026 09:30', true),
  talk('new_here', OWN, `Hello! ${'How do I start with segment trees? '.repeat(12)}`, '02.06.2025 11:18', true),
  talk(OWN, 'setter_two', 'The checker fails on an empty line at the end.', '28.05.2026 10:00', false),
];

function person(handle: string): string {
  const [rank = '', color = '', picture = ''] = PEOPLE[handle] ?? [];
  return `<td><div class="avatar"><a href="/profile/${handle}" style="position: relative;"><img src="${picture}"/></a><div><a href="/profile/${handle}" title="${rank} ${handle}" class="rated-user user-${color}">${handle}</a></div></div></td>`;
}

const status = (words: string, time: string): string =>
  `<div style="margin: 1em 0;">${words} <span class="format-humantime" title="${time}">${time}</span></div>`;

const talkRow = ({ from, to, html, time, isRead, isStarred }: Talk, at: number): string =>
  `<tr>${person(from)}${person(to)}<td class="talk-text"><div>${html}</div></td><td style="width: 7.5em !important; font-size: 0.8em;">${status('Has been sent', time)}${isRead ? status('Has been read', time) : ''}<img data-userTalkId="${String(at + 1)}" alt="Star" title="Star" class="starredUserTalk" src="//codeforces.org/s/1/images/icons/star_${isStarred ? 'yellow' : 'gray'}_24.png"/> <a style="font-size: 0.8em;" href="?talk=${String(at + 1)}">Reply</a></td></tr>`;

const DIALOGUE_HEAD = '<tr><th>Who</th><th>Last message</th><th>When</th></tr>';
const dialogueRow = ({ from, to, html, time }: Talk): string => {
  const other = from === OWN ? to : from;
  return `<tr>${person(other)}<td class="talk-text"><div><a href="/usertalk/with/${other}">${html.replace(/<\/?a[^>]*>/g, '')}</a></div></td><td>${status('Has been sent', time)}</td></tr>`;
};

export interface TalksListRequests {
  /** The pages that a click or a key asked for, as path and query. */
  readonly opened: string[];
  readonly posts: string[];
}

/** Serves both lists in `tab` and holds the page there: what a click opens is written down and never loaded. */
export async function serveTalksList(tab: Page): Promise<TalksListRequests> {
  const requests: TalksListRequests = { opened: [], posts: [] };
  // The extension's service worker would answer first, so it is passed by.
  const session = await tab.context().newCDPSession(tab);
  await session.send('Network.enable');
  await session.send('Network.setBypassServiceWorker', { bypass: true });
  let isServed = false;
  await tab.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'POST') {
      requests.posts.push(url.pathname);
      return route.fulfill({ json: { success: 'true' } });
    }
    if (!request.isNavigationRequest() || request.frame() !== tab.mainFrame()) return route.fallback();
    if (isServed) {
      requests.opened.push(url.pathname + url.search);
      return route.fulfill({ status: 204 });
    }
    isServed = true;
    const isDialogues = url.pathname === '/usertalks';
    url.pathname = '/usertalk';
    const response = await route.fetch({ url: url.href });
    const saved = await response.text();
    const reader = /class="lang-chooser"[\s\S]*?href="\/profile\/([^"]+)"/.exec(saved)?.[1];
    const body = saved.replaceAll(reader ?? OWN, OWN);
    const table = body.indexOf('<table', body.indexOf('class="usertalks"'));
    const head = body.indexOf('<tr', table);
    const first = body.indexOf('<tr', body.indexOf('</tr>', table));
    const end = body.indexOf('</table>', first);
    const rows = isDialogues ? DIALOGUE_HEAD + TALKS.map(dialogueRow).join('') : TALKS.map(talkRow).join('');
    return route.fulfill({ response, body: body.slice(0, isDialogues ? head : first) + rows + body.slice(end) });
  });
  return requests;
}
