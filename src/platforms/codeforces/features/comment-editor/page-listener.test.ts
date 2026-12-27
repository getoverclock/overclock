import { describe, expect, it, vi } from 'vitest';

import { type CommentAnswer, dropOpenCheck, onCommentAnswer } from './comment-answers';
import { listenToCommentRequests, type PageJquery } from './page-listener';

type Listener = Parameters<ReturnType<PageJquery>['ajaxSend']>[0];

function listen(): { heard: CommentAnswer[]; send: Listener; complete: Listener } {
  const listeners: Listener[] = [];
  listenToCommentRequests(() => ({
    ajaxSend: (listener) => listeners.push(listener),
    ajaxComplete: (listener) => listeners.push(listener),
  }));
  const heard: CommentAnswer[] = [];
  onCommentAnswer((answer) => heard.push(answer), new AbortController().signal);
  const [send, complete] = listeners;
  if (!send || !complete) throw new Error('Nothing listens');
  return { heard, send, complete };
}

describe('listenToCommentRequests', () => {
  it('hands on what the editor needs and neither the text nor a token', () => {
    const { heard, send, complete } = listen();
    const settings = { url: '/data/new-comment-reply', data: 'content=secret&csrf_token=abc' };
    const request = { status: 0, responseText: '' };
    send(null, request, settings);
    Object.assign(request, {
      status: 200,
      responseText: '{"newCommentWithId":"comment-7","content":"secret","csrf":"abc"}',
    });
    complete(null, request, settings);
    expect(heard).toEqual([
      { call: 'post', phase: 'sent', status: 0, refusal: '', request: 1 },
      { call: 'post', phase: 'answered', status: 200, refusal: '', newCommentId: 'comment-7', request: 1 },
    ]);
  });

  it('gives the words of a refusal without their markup', () => {
    const { heard, complete } = listen();
    complete(
      null,
      { status: 200, responseText: '{"error__content":"<b>Too</b>\\n often","error__other":""}' },
      { url: '/data/comment-data', data: 'action=preview&content=x' },
    );
    expect(heard).toEqual([{ call: 'preview', phase: 'answered', status: 200, refusal: 'Too often' }]);
  });

  it('calls a page, an error and no answer failed', () => {
    const { heard, complete } = listen();
    for (const request of [{ status: 200, responseText: '<html>' }, { status: 500, responseText: '{}' }, { status: 0 }])
      complete(null, request, { url: '/data/checkMarkupTextDataPage' });
    expect(heard.map(({ phase, status }) => [phase, status])).toEqual([
      ['failed', 200],
      ['failed', 500],
      ['failed', 0],
    ]);
  });

  it('says to which of two open posts an answer belongs', () => {
    const { heard, send, complete } = listen();
    const first = { status: 0 };
    const second = { status: 0 };
    const settings = { url: '/data/new-comment-reply' };
    send(null, first, settings);
    send(null, second, settings);
    complete(null, first, settings);
    complete(null, second, settings);
    expect(heard.map(({ phase, request }) => [phase, request])).toEqual([
      ['sent', 1],
      ['sent', 2],
      ['failed', 1],
      ['failed', 2],
    ]);
  });

  it('ends an open check when the editor asks, and no other request', () => {
    const { heard, send, complete } = listen();
    const start = (url: string) => {
      const request = {
        status: 0,
        abort: vi.fn(() => {
          complete(null, request, { url });
        }),
      };
      send(null, request, { url });
      return request;
    };
    const check = start('/data/checkMarkupTextDataPage');
    const post = start('/data/new-comment-reply');
    dropOpenCheck();
    dropOpenCheck();
    expect(check.abort).toHaveBeenCalledOnce();
    expect(post.abort).not.toHaveBeenCalled();
    expect(heard.at(-1)).toMatchObject({ call: 'check', phase: 'failed' });
  });

  it('is silent about every other request, the edit of a comment included', () => {
    const { heard, send } = listen();
    send(null, { status: 0 }, { url: '/data/comment-data', data: 'action=edit&content=x' });
    send(null, { status: 0 }, { url: '/data/talks' });
    expect(heard).toEqual([]);
  });
});
