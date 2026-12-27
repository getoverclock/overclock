import { type CommentAnswer, onDropOpenCheck, sayCommentAnswer } from './comment-answers';

const CALLS: Readonly<Record<string, CommentAnswer['call']>> = {
  '/data/checkMarkupTextDataPage': 'check',
  '/data/new-comment-reply': 'post',
  '/data/draft': 'draft',
};

interface AjaxRequest {
  readonly status: number;
  readonly responseText?: string;
  abort?(): void;
}
interface AjaxSettings {
  readonly url?: string;
  readonly data?: unknown;
}
type AjaxListener = (event: unknown, request: AjaxRequest, settings: AjaxSettings) => void;
export type PageJquery = (target: Document) => {
  ajaxSend(listener: AjaxListener): unknown;
  ajaxComplete(listener: AjaxListener): unknown;
};

function callOf({ url, data }: AjaxSettings): CommentAnswer['call'] | undefined {
  const { pathname } = new URL(url ?? '', location.href);
  if (pathname === '/data/comment-data') {
    const action = new URLSearchParams(typeof data === 'string' ? data : '').get('action');
    return action === 'preview' ? 'preview' : action === 'update' ? 'post' : undefined;
  }
  return Object.hasOwn(CALLS, pathname) ? CALLS[pathname] : undefined;
}

function answerObject(text: string | undefined): Readonly<Record<string, unknown>> | null {
  try {
    const answer: unknown = JSON.parse(text ?? '');
    return typeof answer === 'object' && answer !== null ? (answer as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The comment that an edit changed, in the form of a new comment's id. */
function editedComment({ data }: AjaxSettings, { success }: Readonly<Record<string, unknown>>): string | undefined {
  const id = typeof data === 'string' && success === 'true' ? new URLSearchParams(data).get('commentId') : null;
  return id ? `comment-${id}` : undefined;
}

/** The error words of an answer as text; Codeforces may put markup in them. */
function refusalOf(answer: Readonly<Record<string, unknown>>): string {
  const words = Object.entries(answer).flatMap(([key, value]) =>
    key.startsWith('error__') && typeof value === 'string' && value.trim() ? [value] : [],
  );
  const text = new DOMParser().parseFromString(words.join(' '), 'text/html').body.textContent;
  return text.replace(/\s+/g, ' ').trim().slice(0, 500);
}

/**
 * Reports the requests of Codeforces' comment form from the page's own world. It changes no request and hands on
 * neither the text nor a token nor the body of an answer. It ends an open check only when the editor asks.
 */
export function listenToCommentRequests(jquery: PageJquery): void {
  const openChecks = new Set<AjaxRequest>();
  const numbers = new Map<AjaxRequest, number>();
  let posts = 0;
  const numberOf = (request: AjaxRequest): { request?: number } => {
    const number = numbers.get(request);
    return number === undefined ? {} : { request: number };
  };
  onDropOpenCheck(() => {
    for (const check of [...openChecks]) check.abort?.();
  });
  jquery(document).ajaxSend((_event, request, settings) => {
    const call = callOf(settings);
    if (call === 'check') openChecks.add(request);
    if (call === 'post') numbers.set(request, ++posts);
    if (call) sayCommentAnswer({ call, phase: 'sent', status: 0, refusal: '', ...numberOf(request) });
  });
  jquery(document).ajaxComplete((_event, request, settings) => {
    openChecks.delete(request);
    const call = callOf(settings);
    if (!call) return;
    const { status } = request;
    const number = numberOf(request);
    numbers.delete(request);
    const answer = status === 200 ? answerObject(request.responseText) : null;
    if (!answer) {
      sayCommentAnswer({ call, phase: 'failed', status, refusal: '', ...number });
      return;
    }
    const newCommentWithId = answer.newCommentWithId ?? editedComment(settings, answer);
    sayCommentAnswer({
      call,
      phase: 'answered',
      status,
      refusal: refusalOf(answer),
      ...number,
      ...(call === 'check' && {
        hasBareCode: answer.hasSourceCodeWithoutMarkup === 'true',
        isRussian: answer.isRussianComment === 'true',
      }),
      ...(call === 'post' && typeof newCommentWithId === 'string' && { newCommentId: newCommentWithId }),
    });
  });
}
