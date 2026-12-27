import { randomBytes } from 'node:crypto';

import type { BrowserContext, Route } from 'playwright';

/**
 * A stand-in for the check of Cloudflare that Codeforces puts in its submit form, after the markup of the real page
 * (25 Dec 2026): the widget sits in a closed shadow root, its answer goes to the field `turnstileToken`, and the page
 * resets it when it expires. It is stricter than the real one is known to be, so that a mistake shows:
 * the frame starts only once it is seen, a frame that loads again without a reset stays dead, an answer is good once
 * and only with the `csrf_token` of its own page. No request leaves this machine: Playwright answers the invented host.
 */
const HOST = 'https://check.lab.invalid';
const REFUSAL = 'Please complete the anti-bot verification';
/** Fields of the form that the refusal does not judge, kept so that a check can compare them with the site's. */
export type SentFields = Readonly<Record<string, string>>;

export interface StandInOptions {
  /** `button`: the person has to press the box. `alone`: it completes by itself. */
  readonly solves?: 'alone' | 'button';
  /** How long after the page the script of the widget comes, or never. */
  readonly scriptAfterMs?: number | 'blocked';
  /** How long an answer is good. */
  readonly livesMs?: number;
  /** How many good answers the site refuses at first. */
  readonly refuses?: number;
  /** Whether a custom test needs an answer too. By default it does, since nobody knows. */
  readonly testsAreFree?: boolean;
  /** The box comes only on the page that answers a refused submit. */
  readonly onlyAfterRefusal?: boolean;
  /** The API says that the last code failed. By default it runs on its first test for ever. */
  readonly isJudged?: boolean;
}

export interface StandIn {
  /** Every submit and custom test, with what the site said about its answer. */
  readonly posts: {
    readonly fields: SentFields;
    readonly verdict: 'taken' | 'refused';
    readonly why: string;
    readonly isPage: boolean;
  }[];
  options: StandInOptions;
}

const widgetPage = (solves: string): string => `<!doctype html><meta charset="utf-8"><style>
body{margin:0;box-sizing:border-box;width:150px;height:140px;padding:14px;border:1px solid #797979;background:#232323;color:#fff;font:14px system-ui}
button{all:unset;cursor:pointer}i{display:inline-block;box-sizing:border-box;width:24px;height:24px;margin-right:8px;border:2px solid #ddd;border-radius:3px;vertical-align:middle}
.ok i{border:0;border-radius:50%;background:#22a146}small{position:absolute;right:14px;bottom:12px;color:#ccc}</style>
<button><i></i><span>${solves === 'button' ? 'Verify you are human' : 'Verifying...'}</span></button><small>LAB STAND-IN</small><script>
const nonce = new URLSearchParams(location.search).get('nonce');
const say = (kind) => parent.postMessage({ lab: kind, nonce }, '*');
const done = () => { document.body.className = 'ok'; document.querySelector('span').textContent = 'Success!'; say('success'); };
let started = false;
new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting || started) return;
  started = true; say('hello');
  ${solves === 'button' ? `document.querySelector('button').onclick = (event) => { if (event.isTrusted) done(); };` : 'setTimeout(done, 400);'}
}).observe(document.body);
</script>`;

const widgetScript = (livesMs: number): string => `(() => {
  const widgets = [];
  const start = (widget) => {
    clearTimeout(widget.expiry);
    widget.nonce = Math.random().toString(36).slice(2); widget.heard = false; widget.input.value = '';
    const frame = document.createElement('iframe');
    frame.src = '${HOST}/widget?nonce=' + widget.nonce;
    frame.style.cssText = 'display:block;border:0;width:150px;height:140px';
    widget.shadow.replaceChildren(frame);
  };
  const render = (holder) => {
    const [outer, inner, input] = ['div', 'div', 'input'].map((name) => document.createElement(name));
    input.type = 'hidden'; input.name = holder.dataset.responseFieldName; input.id = 'cf-chl-widget-lab_response';
    outer.append(inner, input); holder.append(outer);
    const widget = { holder, input, shadow: inner.attachShadow({ mode: 'closed' }) };
    widgets.push(widget); start(widget);
  };
  addEventListener('message', ({ data }) => {
    const widget = widgets.find(({ nonce }) => nonce === data?.nonce);
    if (!widget || widget.dead) return;
    if (data.lab === 'hello') { if (widget.heard) widget.dead = true; widget.heard = true; return; }
    if (data.lab !== 'success') return;
    widget.input.value = ['lab', widget.holder.dataset.cdata, Date.now(), Math.random().toString(36).slice(2)].join('.');
    widget.expiry = setTimeout(() => window[widget.holder.dataset.expiredCallback]?.(), ${String(livesMs)});
  });
  window.turnstile = { reset() { for (const widget of widgets) { widget.dead = false; start(widget); } } };
  document.querySelectorAll('.cf-turnstile').forEach(render);
})();`;

const boxMarkup = (cdata: string, scriptAfterMs: number): string => `<div style="text-align: center;">
<div class="turnstile-container"><div class="cf-turnstile" data-sitekey="lab" data-action="submit_solution" data-cdata="${cdata}" data-response-field-name="turnstileToken" data-expired-callback="onTurnstileExpired" data-error-callback="onTurnstileError" data-timeout-callback="onTurnstileTimeout" data-size="compact"></div></div></div>
<script>
window.onTurnstileExpired = window.onTurnstileTimeout = () => turnstile.reset();
window.onTurnstileError = (code) => console.log(code);
setTimeout(() => { const script = document.createElement('script'); script.src = '${HOST}/api.js'; document.head.append(script); }, ${String(scriptAfterMs)});
</script>`;

/** No page of an Edu lesson is saved, so a gym problem stands in for it. */
const EDU = /^\/edu\/course\/2\/lesson\/6\/4\/practice\/contest\/285069/;
const GYM = '/gym/106905';

/** Where the box goes: in the cell of the button that sends the form, as on the problem page. */
const BEFORE_BUTTON =
  /<div style="text-align: center;">\s*<div style="[^"]*">\s*<input[^>]*\b(?:id="(?:sidebarSubmitButton|singlePageSubmitButton)"|name="submit")|<div[^>]*>\s*<input[^>]*name="submit"/;

function readFields(route: Route): SentFields {
  const request = route.request();
  const body = request.postDataBuffer()?.toString('utf8') ?? '';
  const boundary = /boundary=(\S+)/.exec(request.headers()['content-type'] ?? '')?.[1];
  if (!boundary) return Object.fromEntries(new URLSearchParams(body));
  return Object.fromEntries(
    body.split(`--${boundary}`).flatMap((part) => {
      const [, name, value] = /name="([^"]+)"[^\r]*\r\n(?:Content-Type[^\r]*\r\n)?\r\n([\s\S]*)\r\n$/.exec(part) ?? [];
      return name === undefined ? [] : [[name, value ?? '']];
    }),
  );
}

/** Gives every page of `context` that has a form for code the stand-in, and judges what is sent. */
export async function addCheckStandIn(context: BrowserContext, options: StandInOptions = {}): Promise<StandIn> {
  const standIn: StandIn = { posts: [], options };
  const sessions = new Map<string, string>();
  const used = new Set<string>();
  let refusedOnce = false;

  const pageWithBox = async (route: Route, error = ''): Promise<void> => {
    const url = new URL(route.request().url());
    for (const name of [...url.searchParams.keys()])
      if (/^(csrf_token|adcd1e)$/.test(name)) url.searchParams.delete(name);
    const eduBase = EDU.exec(url.pathname)?.[0];
    if (eduBase) url.pathname = url.pathname.replace(eduBase, GYM);
    const response = await route.fetch({ url: url.href, method: 'GET', maxRedirects: 0, postData: '' });
    const [csrf, cdata] = [randomBytes(16).toString('hex'), randomBytes(16).toString('hex')];
    sessions.set(cdata, csrf);
    const delay = standIn.options.scriptAfterMs ?? 200;
    const hasBox = !standIn.options.onlyAfterRefusal || refusedOnce;
    const box = hasBox ? boxMarkup(cdata, delay === 'blocked' ? 0 : delay) : '';
    const html = (await response.text())
      .replaceAll(GYM, eduBase ?? GYM)
      .replaceAll(/(csrf_token(?:=|' value='|" value=")|name="X-Csrf-Token" content=")[0-9a-f]{32}/gi, `$1${csrf}`)
      .replace(
        BEFORE_BUTTON,
        (button) => `${error && `<span class="error for__source">${error}</span>`}${box}${button}`,
      );
    await route.fulfill({ status: response.status(), contentType: 'text/html; charset=utf-8', body: html });
  };

  /** Empty when the answer is good. */
  const faultOf = (fields: SentFields): string => {
    const token = fields.turnstileToken ?? '';
    if (!token) return 'no answer';
    const [, cdata = '', at] = token.split('.');
    if (used.has(token)) return 'used twice';
    used.add(token);
    if (Date.now() - Number(at) > (standIn.options.livesMs ?? 300_000)) return 'old';
    if (sessions.get(cdata) !== fields.csrf_token) return 'token of another page';
    return standIn.posts.filter(({ why }) => why === 'told to refuse').length < (standIn.options.refuses ?? 0)
      ? 'told to refuse'
      : '';
  };

  await context.route(`${HOST}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/widget')
      return route.fulfill({ contentType: 'text/html', body: widgetPage(standIn.options.solves ?? 'alone') });
    if (standIn.options.scriptAfterMs === 'blocked') return route.abort('blockedbyclient');
    return route.fulfill({
      contentType: 'text/javascript',
      body: widgetScript(standIn.options.livesMs ?? 300_000),
    });
  });
  await context.route(/^http:\/\/127\.0\.0\.1:\d+\/.*(\/problem\/|\/submit|\/customtest)/, async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return pageWithBox(route);
    if (request.url().endsWith('/data/submitSource'))
      return route.fulfill({ json: { source: standIn.posts.at(-1)?.fields.source } });
    const fields = readFields(route);
    // The page of the custom test also saves the typed code by itself.
    if (fields.action === 'saveSourceCode') return route.fulfill({ json: {} });
    const isCustomTest = request.url().endsWith('/data/customtest');
    if (isCustomTest && fields.action !== 'submitSourceCode')
      return route.fulfill({
        json: fields.action === 'getVerdict' ? { verdict: 'OK', output: '1', stat: '15 ms, 0 KB' } : {},
      });
    if (isCustomTest && standIn.options.testsAreFree) return route.fulfill({ json: { customTestSubmitId: '7' } });
    const why = faultOf(fields);
    const isPage = request.isNavigationRequest();
    standIn.posts.push({ fields, verdict: why ? 'refused' : 'taken', why, isPage });
    if (why) refusedOnce = true;
    if (isCustomTest) return route.fulfill({ json: why ? { error: REFUSAL } : { customTestSubmitId: '7' } });
    if (why) return pageWithBox(route, REFUSAL);
    // The code is taken; the page after it fails, so the box finds the submission through the API.
    return route.fulfill({ status: 302, headers: { location: '/contest/999999/my' } });
  });
  return standIn;
}
