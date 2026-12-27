/**
 * The contest list as other accounts and other moments get it. The markup is Codeforces' own; the saved page has the
 * three divisions of one round three days ahead, all open for registration.
 */

/** The round of the saved page that is next for a user of Div. 2. */
const NEXT_ID = '2303';

const COUNT = `<a class="contestParticipantCountLinkMargin" title="Registered" href="/contestRegistrants/${NEXT_ID}">x841</a>`;
const REGISTERED = `<span class="welldone">Registration completed</span>${COUNT}`;

export const NEXT_STATES = ['register', 'registered', 'running', 'closed'] as const;
export type NextState = (typeof NEXT_STATES)[number];

function replaced(html: string, from: RegExp | string, to: string): string {
  const changed = html.replace(from, to);
  if (changed === html) throw new Error(`the saved contest list has no ${String(from)}`);
  return changed;
}

/** `html` with the next contest open, registered for, running with the user in it, or closed for registration. */
export function withNextContest(html: string, state: NextState): string {
  if (state === 'register') return html;
  const from = html.indexOf(`data-contestId="${NEXT_ID}"`);
  const to = html.indexOf('</tr>', from);
  if (from < 0) throw new Error(`the saved contest list has no contest ${NEXT_ID}`);
  const action = state === 'closed' ? 'Registration closed' : REGISTERED;
  let row = replaced(html.slice(from, to), /(<td style="font-size:0\.8em;">)[\s\S]*?(<\/td>)/, `$1${action}$2`);
  if (state === 'running')
    row = replaced(
      replaced(row, '(Div. 2)', `(Div. 2)<br/><a class="red-link" href="/contest/${NEXT_ID}">Enter &raquo;</a><br/>`),
      /(<td class="state">)[\s\S]*?(<\/td>)/,
      `$1<div><a href="/contest/${NEXT_ID}/standings">Current standings</a></div><div>Running</div><div><span class="countdown">01:12:33</span></div>$2`,
    );
  return html.slice(0, from) + row + html.slice(to);
}

/** `html` with a contest in "Pay attention" that the list does not have. */
export function withUnlistedAttention(html: string): string {
  const named = replaced(
    html,
    '<a href="/contest/2291/standings">ICPC 2026',
    '<a href="/contest/9901/standings">Lab Cup 2026',
  );
  return replaced(
    named,
    '<a href="/contestRegistration/2291">Register now',
    '<a href="/contestRegistration/9901">Register now',
  );
}
