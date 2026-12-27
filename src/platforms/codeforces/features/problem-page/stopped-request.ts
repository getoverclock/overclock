/** Why a request did not reach the part of Codeforces it was for. */
export type StopReason = 'check' | 'site-check' | 'block' | 'signed-out' | 'busy';

/** What the person was doing: it names what did not happen and which press repeats it. */
export type StoppedAction = 'submit' | 'samples before submit' | 'samples' | 'custom input';

const WHAT_DID_NOT_HAPPEN: Readonly<Record<StoppedAction, string>> = {
  submit: 'your code was not submitted',
  'samples before submit': 'the samples did not run and nothing was submitted',
  samples: 'the samples did not run',
  'custom input': 'your code did not run',
};

const NEXT_PRESS: Readonly<Record<StoppedAction, string>> = {
  submit: 'press Submit again',
  'samples before submit': 'press Submit again',
  samples: 'run the samples again',
  'custom input': 'press Run again',
};

/** The sentences for a stopped request: why, what did not happen, that the code is kept, and the next step. */
export function stoppedText({ reason, status }: StoppedRequest, action: StoppedAction): string {
  const missing = WHAT_DID_NOT_HAPPEN[action];
  const press = NEXT_PRESS[action];
  switch (reason) {
    case 'check':
      return `Cloudflare wants to check your browser, so ${missing}. The code is safe in the box. Open Codeforces in a new tab, pass the check there, then ${press}.`;
    case 'site-check':
      return `Codeforces asks for a check against bots, so ${missing}. The code is safe in the box. Open Codeforces in a new tab, complete the check there, then ${press}.`;
    case 'block':
      return `Cloudflare blocked the request, so ${missing}. The code is safe in the box. Open Codeforces in a new tab to see why, then ${press}.`;
    case 'signed-out':
      return `You are signed out of Codeforces, so ${missing}. The code is safe in the box. Sign in in a new tab, then reload this page and ${press}.`;
    case 'busy':
      return `Codeforces is busy (HTTP ${String(status)}), so ${missing}. The code is safe in the box. Wait a minute, then ${press}.`;
  }
}

/** A request that Cloudflare, a sign in page or a busy server ended before Codeforces did what it was asked. */
export class StoppedRequest extends Error {
  override readonly name = 'StoppedRequest';

  constructor(
    readonly reason: StopReason,
    readonly status: number,
  ) {
    super(`The request was stopped: ${reason}, HTTP ${String(status)}`);
  }
}

/**
 * Cloudflare's or the sign in page in place of the answer, or null. The script of Cloudflare's bot detection is also
 * on normal pages, so only the marks of its check and block pages count.
 */
export function stopReasonOf(
  response: Pick<Response, 'status' | 'url' | 'headers'>,
  html: string,
): Exclude<StopReason, 'busy' | 'site-check'> | null {
  if (
    response.headers.get('cf-mitigated') === 'challenge' ||
    /window\._cf_chl_opt\b|<title>\s*Just a moment/i.test(html)
  )
    return 'check';
  // Cloudflare's own pages for a server that is down have the same mark, with a status of 500 and more.
  if (response.status === 403 && /\bid="cf-error-details"|<title>\s*Attention Required! \| Cloudflare/i.test(html))
    return 'block';
  const path = URL.canParse(response.url) ? new URL(response.url).pathname : '';
  return /^\/enter\/?$/.test(path) || /<form\b[^>]*\bid="enterForm"/i.test(html) ? 'signed-out' : null;
}
