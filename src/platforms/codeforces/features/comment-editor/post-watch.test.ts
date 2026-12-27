import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NO_ANSWER_AFTER_MS } from '@/platforms/codeforces/send-outcome';

import type { CommentAnswer } from './comment-answers';
import { type PostState, PostWatch, SLOW_AFTER_MS } from './post-watch';

const states: PostState[] = [];
let watch: PostWatch;
const hear = (call: CommentAnswer['call'], phase: CommentAnswer['phase'], more: Partial<CommentAnswer> = {}): void => {
  watch.hear({ call, phase, status: phase === 'answered' ? 200 : 0, refusal: '', ...more });
};
const last = (): PostState | undefined => states.at(-1);

describe('PostWatch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    states.length = 0;
    watch = new PostWatch((state) => states.push(state));
    watch.pressed();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('follows a Post that arrives, whose check is reported after the comment is on its way', () => {
    hear('check', 'sent');
    hear('post', 'sent');
    hear('check', 'answered');
    expect(last()).toEqual({ stage: 'sending', isSlow: false });
    hear('post', 'answered', { newCommentId: 'comment-7' });
    expect(last()).toEqual({ stage: 'posted', commentId: 'comment-7' });
    expect(watch.isBusy).toBe(true);
  });

  it('says that nothing was sent when the check fails', () => {
    hear('check', 'sent');
    hear('check', 'failed', { status: 500 });
    expect(last()).toEqual({ stage: 'not-sent', isPage: false });
    expect(watch.isBusy).toBe(false);
  });

  it('does not say "not sent" while the check is open, because its late answer sends the comment', () => {
    hear('check', 'sent');
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    expect(last()).toEqual({ stage: 'unknown', isPage: false, open: 'check' });
    expect(watch.hasOpenCheck).toBe(true);
    hear('post', 'sent');
    hear('check', 'answered');
    expect(last()).toEqual({ stage: 'sending', isSlow: false });
  });

  it('knows that nothing was sent when a check fails late', () => {
    hear('check', 'sent');
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    hear('check', 'failed');
    expect(last()).toEqual({ stage: 'not-sent', isPage: false });
    expect(watch.hasOpenCheck).toBe(false);
  });

  it('knows the two questions of the site', () => {
    hear('check', 'sent');
    hear('check', 'answered', { hasBareCode: true });
    expect(last()).toEqual({ stage: 'asked', about: 'code' });
    watch.pressed();
    hear('check', 'sent');
    hear('check', 'answered', { isRussian: true });
    expect(last()).toEqual({ stage: 'asked', about: 'language' });
    hear('post', 'sent');
    expect(watch.isBusy).toBe(true);
  });

  it('does not know whether a comment arrived without an answer or with a page', () => {
    hear('post', 'sent');
    hear('post', 'failed', { status: 200 });
    expect(last()).toEqual({ stage: 'unknown', isPage: true, open: null });
    watch.pressed();
    hear('post', 'sent');
    vi.advanceTimersByTime(SLOW_AFTER_MS);
    expect(last()).toEqual({ stage: 'sending', isSlow: true });
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    expect(last()).toEqual({ stage: 'unknown', isPage: false, open: 'post' });
  });

  it('takes a success that comes after it gave up', () => {
    hear('post', 'sent');
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    hear('post', 'answered', { newCommentId: 'comment-7' });
    expect(last()?.stage).toBe('posted');
  });

  it('ends when the form refuses without a request', () => {
    vi.advanceTimersByTime(1000);
    expect(last()).toEqual({ stage: 'refused', words: '' });
  });

  it('passes the words of a refusal on', () => {
    hear('post', 'sent');
    hear('post', 'answered', { refusal: 'Too often' });
    expect(last()).toEqual({ stage: 'refused', words: 'Too often' });
  });
});
