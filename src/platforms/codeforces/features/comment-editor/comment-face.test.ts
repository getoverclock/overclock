import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { type KeptComment, keptCommentId, readKeptComments } from '@/platforms/codeforces/kept-comments';
import { readCodeforcesPage } from '@/platforms/codeforces/page-read';
import { NO_ANSWER_AFTER_MS } from '@/platforms/codeforces/send-outcome';

import { type CommentAnswer, sayCommentAnswer } from './comment-answers';
import { CommentFace } from './comment-face';
import { COMMENT_FORM, type NativeForm, readEditForm, readNativeForm } from './native-form';

vi.mock('@/platforms/codeforces/page-read', () => ({ readCodeforcesPage: vi.fn() }));

const PAGE = '/blog/entry/1';
const SENT = 'First version of my reply.';
const OTHER = 'Something else that I want to say here.';
const LATER = 'A second paragraph, written while I wait.';
const table = (id: string, handle: string, drawn = `<p>${SENT}</p>`): string =>
  `<div class="comment-table" commentId="${id}"><div class="info"><a class="rated-user user-green">${handle}</a></div>
   <div class="comment-content"><div class="ttypography">${drawn}</div></div></div>`;
const FORM = `<div class="comment"><div class="comment-table"><form class="commentReplyForm">
<input type="hidden" name="commentId" value="comment-1"><textarea name="replyContent"></textarea>
<input type="radio" name="locale" value="en" checked><input type="radio" name="locale" value="ru">
<div class="previewBody"></div><input type="submit" value="Post"><input type="button" class="preview">
<input type="button" class="cancel"></form></div></div>`;
const thread = (answers: string): string =>
  `<div class="lang-chooser"><a href="/profile/lab_member">lab_member</a></div><div class="comments">
   <div class="comment">${table('1', 'other')}<ul class="comment-1"><li>${answers}</li></ul></div></div>`;

let face: CommentFace;
let opened: CommentFace | undefined;
const onPosted = vi.fn();
const hear = (call: CommentAnswer['call'], phase: CommentAnswer['phase'], more: Partial<CommentAnswer> = {}): void => {
  sayCommentAnswer({ call, phase, status: phase === 'answered' ? 200 : 0, refusal: '', ...more });
};
const talk = (): string => document.querySelector('.oc-comment-editor__talk')?.textContent ?? '';
const press = (name: string): void => {
  const found = [...document.querySelectorAll<HTMLElement>('.oc-comment-editor__talk button')].find(
    ({ textContent }) => textContent === name,
  );
  if (!found) throw new Error(`No button "${name}" in "${talk()}"`);
  found.click();
};
const pressAnyway = (): void => {
  press('Post anyway');
};
const write = (text: string): void => {
  const { textarea } = face.native;
  textarea.value = text;
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
};
const stored = async (): Promise<KeptComment[]> =>
  Object.values(await fakeBrowser.storage.local.get()).filter(
    (one): one is KeptComment => (one as KeptComment | null)?.id === keptCommentId(PAGE, 'comment-1'),
  );
const nativePosts = vi.fn();
/** The form as the page shows it after a load, with the text that was kept. */
const openAgain = (kept?: KeptComment): void => {
  document.body.innerHTML = thread(FORM);
  openForm(readNativeForm(document.querySelector<HTMLFormElement>(COMMENT_FORM)!)!, kept);
};
const openForm = (native: NativeForm, kept?: KeptComment): void => {
  // A reload ends the face before; here its listeners would live on.
  opened?.remove();
  native.post.addEventListener('click', (event) => {
    event.preventDefault();
    nativePosts();
  });
  face = new CommentFace(
    native,
    {
      tab: crypto.randomUUID(),
      page: PAGE,
      handle: 'lab_member',
      findPeople: () => [],
      guard: (work) => {
        work();
      },
      onCancel: vi.fn(),
      onPosted,
    },
    kept,
  );
  opened = face;
};

describe('CommentFace in a tab that hears of an update late', () => {
  it('gives its text with the time of the writing, so a newer one of another tab stays in the place', () => {
    vi.useFakeTimers();
    fakeBrowser.reset();
    openAgain();
    write('Older words');
    const written = Date.now();
    vi.advanceTimersByTime(60_000);
    expect(face.unposted).toMatchObject({ text: 'Older words', at: written });
    face.remove();
    vi.useRealTimers();
  });
});

describe('CommentFace after a Post without an answer (D300)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fakeBrowser.reset();
    vi.clearAllMocks();
    openAgain();
    write(SENT);
    face.post();
    hear('check', 'sent');
  });
  afterEach(() => {
    face.remove();
    vi.useRealTimers();
  });

  it('does not say "Not posted" while the check is open, and keeps the words written after the press', async () => {
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    expect(talk()).toContain('We do not know');
    expect(talk()).not.toMatch(/not posted/i);
    write(`${SENT}\n\n${LATER}`);
    hear('post', 'sent');
    hear('check', 'answered');
    hear('post', 'answered', { newCommentId: 'comment-9' });
    await vi.runAllTimersAsync();
    expect(onPosted).toHaveBeenCalledWith('comment-9', keptCommentId(PAGE, 'comment-1'), true);
    expect((await stored()).map(({ text }) => text)).toContain(LATER);
  });

  it('keeps the words written after a comment whose own answer came late', async () => {
    hear('post', 'sent');
    hear('check', 'answered');
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    write(`${SENT}\n\n${LATER}`);
    hear('post', 'answered', { newCommentId: 'comment-9' });
    await vi.runAllTimersAsync();
    expect((await stored()).map(({ text }) => text)).toContain(LATER);
  });

  it('forgets the text when all of it arrived', async () => {
    hear('post', 'sent');
    hear('post', 'answered', { newCommentId: 'comment-9' });
    await vi.runAllTimersAsync();
    expect(onPosted).toHaveBeenCalledWith('comment-9', keptCommentId(PAGE, 'comment-1'), false);
    expect(await stored()).toEqual([]);
  });

  it('looks into the thread before it offers to send again', async () => {
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    vi.mocked(readCodeforcesPage).mockResolvedValue(thread(''));
    face.post();
    await vi.advanceTimersByTimeAsync(100);
    expect(readCodeforcesPage).toHaveBeenCalledOnce();
    expect(nativePosts).toHaveBeenCalledOnce();
    expect(talk()).toContain('It is not in the thread.');
    press('Post again');
    await vi.advanceTimersByTimeAsync(100);
    expect(nativePosts).toHaveBeenCalledTimes(2);
  });

  it('shows the comment when it is in the thread, and sends nothing again', async () => {
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    vi.mocked(readCodeforcesPage).mockResolvedValue(thread(`<div class="comment">${table('9', 'lab_member')}</div>`));
    press('Look for it in the thread');
    await vi.advanceTimersByTimeAsync(100);
    expect(talk()).toContain('It is there.');
    face.post();
    await vi.advanceTimersByTimeAsync(2000);
    expect(nativePosts).toHaveBeenCalledOnce();
  });

  it('moves the text to the drafts when a look found it', async () => {
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    vi.mocked(readCodeforcesPage).mockResolvedValue(thread(`<div class="comment">${table('9', 'lab_member')}</div>`));
    press('Look for it in the thread');
    await vi.advanceTimersByTimeAsync(100);
    const { current, older } = await readKeptComments('later', 'lab_member');
    expect(current).toEqual({});
    expect(older.map(({ text }) => text)).toEqual([SENT]);
  });

  it('keeps the later words in their place and the sent text in the drafts after a look', async () => {
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    write(`${SENT}\n\n${LATER}`);
    vi.mocked(readCodeforcesPage).mockResolvedValue(thread(`<div class="comment">${table('9', 'lab_member')}</div>`));
    press('Look for it in the thread');
    await vi.advanceTimersByTimeAsync(100);
    const { current, older } = await readKeptComments('later', 'lab_member');
    expect(Object.values(current).map(({ text }) => text)).toEqual([LATER]);
    expect(older.map(({ text }) => text)).toContain(SENT);
  });

  it('remembers over a reload that the text was sent, and forgets that after a refusal', async () => {
    await vi.advanceTimersByTimeAsync(100);
    expect((await stored())[0]?.sent).toEqual([]);
    hear('post', 'sent');
    hear('post', 'answered', { refusal: 'Too often' });
    expect(talk()).toContain('Not posted.');
    await vi.advanceTimersByTimeAsync(100);
    expect((await stored())[0]).toMatchObject({ text: SENT });
    expect((await stored())[0]?.sent).toBeUndefined();
  });

  it('offers a deliberate way to send when the thread cannot be read', async () => {
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    vi.mocked(readCodeforcesPage).mockRejectedValue(new Error('offline'));
    face.post();
    await vi.advanceTimersByTimeAsync(100);
    expect(talk()).toContain('The thread did not load');
    expect(talk()).toMatch(/can stand there twice\.Look againPost anyway$/);
    expect(nativePosts).toHaveBeenCalledOnce();
    press('Post anyway');
    await vi.advanceTimersByTimeAsync(100);
    expect(nativePosts).toHaveBeenCalledTimes(2);
    expect(readCodeforcesPage).toHaveBeenCalledOnce();
  });

  const showThread = (...drawn: string[]): void => {
    const answers = drawn.map((one, at) => `<div class="comment">${table(String(9 + at), 'lab_member', one)}</div>`);
    vi.mocked(readCodeforcesPage).mockResolvedValue(thread(answers.join('')));
  };
  const look = async (): Promise<void> => {
    face.post();
    await vi.advanceTimersByTimeAsync(100);
  };

  it('does not call another text posted after a reload, when only the earlier one arrived', async () => {
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    write(OTHER);
    await vi.advanceTimersByTimeAsync(5000);
    openAgain((await stored()).find(({ text }) => text === OTHER));
    expect(talk()).toContain('You sent another text here before');
    showThread(`<p>${SENT}</p>`);
    await look();
    expect(nativePosts).toHaveBeenCalledOnce();
    expect(talk()).toContain('Your earlier text is there. The one in the box is another text.');
    expect(face.text).toBe(OTHER);
    const { current, older } = await readKeptComments('later', 'lab_member');
    expect(Object.values(current).map(({ text, sent }) => [text, sent])).toEqual([[OTHER, undefined]]);
    expect(older.map(({ text }) => text)).toEqual([SENT]);
    press('Post this one');
    await vi.advanceTimersByTimeAsync(100);
    expect(nativePosts).toHaveBeenCalledTimes(2);
  });

  it('says that it cannot tell when a new comment has other words, and moves nothing', async () => {
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    showThread('<p>Written in another tab.</p>');
    await look();
    expect(talk()).toContain('We cannot tell whether it is the text you sent.');
    expect(talk()).toContain('can stand there twice');
    const { current, older } = await readKeptComments('later', 'lab_member');
    expect(Object.values(current).map(({ text }) => text)).toEqual([SENT]);
    expect(older).toEqual([]);
    press('Post anyway');
    await vi.advanceTimersByTimeAsync(100);
    expect(nativePosts).toHaveBeenCalledTimes(2);
  });

  it('finds the sent text beside another new comment', async () => {
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    showThread('<p>Written in another tab.</p>', `<p>${SENT}</p>`);
    await look();
    expect(talk()).toContain('It is there.');
  });

  it('sends another text in the same place after one look that finds nothing', async () => {
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    write(OTHER);
    await vi.advanceTimersByTimeAsync(5000);
    openAgain((await stored()).find(({ text }) => text === OTHER));
    vi.mocked(readCodeforcesPage).mockResolvedValue(thread(''));
    await look();
    expect(talk()).toContain('Your earlier text is not in the thread.');
    await look();
    expect(nativePosts).toHaveBeenCalledTimes(2);
  });

  it('stores a print and never a second copy of the sent text, and no more than ten', async () => {
    const long = 'word '.repeat(2000);
    write(long);
    for (let press = 0; press < 12; press++) {
      vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
      vi.mocked(readCodeforcesPage).mockRejectedValue(new Error('offline'));
      await look();
      pressAnyway();
      hear('check', 'sent');
      await vi.advanceTimersByTimeAsync(100);
    }
    const [record] = (await stored()).filter(({ sent }) => sent);
    expect(record?.sentPrints).toHaveLength(10);
    expect(JSON.stringify(record?.sentPrints).length).toBeLessThan(600);
  });
});

const POSTED = 'The words before the change.';
const EDIT = `<div id="facebox"><a class="close"></a><div class="content"><div id="editBox-7">
<textarea class="markItUpEditor" name="editContent">${POSTED}</textarea><div class="previewBody"></div>
<div class="commentLocale"><input type="radio" name="locale" value="en" checked><input type="radio" name="locale" value="ru"></div>
<input type="button" name="save"><input type="button" name="preview"></div></div></div>`;
const changedThread = (version: number, drawn: string): string =>
  `<div class="comments"><span commentId="7" revisionCount="${String(version)}"></span>${table('7', 'lab_member', `<p>${drawn}</p>`)}</div>`;
const openEdit = (kept?: KeptComment): void => {
  document.body.innerHTML = `<div class="lang-chooser"><a href="/profile/lab_member">lab_member</a></div>${changedThread(1, POSTED)}${EDIT}`;
  openForm(readEditForm(document.querySelector<HTMLElement>('#editBox-7')!, '7')!, kept);
};

describe('CommentFace after a Save of a changed comment without an answer (D300)', () => {
  const look = async (): Promise<void> => {
    face.post();
    await vi.advanceTimersByTimeAsync(100);
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    fakeBrowser.reset();
    vi.clearAllMocks();
    openEdit();
    write(SENT);
    face.post();
    hear('check', 'sent');
    await vi.advanceTimersByTimeAsync(NO_ANSWER_AFTER_MS);
  });
  afterEach(() => {
    face.remove();
    vi.useRealTimers();
  });

  it('offers a deliberate way to save when the thread cannot be read', async () => {
    vi.mocked(readCodeforcesPage).mockRejectedValue(new Error('offline'));
    await look();
    expect(talk()).toMatch(/replaces what is there\.Look againSave anyway$/);
    press('Save anyway');
    await vi.advanceTimersByTimeAsync(100);
    expect(nativePosts).toHaveBeenCalledTimes(2);
  });

  it('does not call another change saved, when only the earlier one arrived', async () => {
    write(OTHER);
    await vi.advanceTimersByTimeAsync(5000);
    const { current } = await readKeptComments('later', 'lab_member');
    openEdit(Object.values(current)[0]);
    vi.mocked(readCodeforcesPage).mockResolvedValue(changedThread(2, SENT));
    await look();
    expect(talk()).toContain('Your earlier text is there. The one in the box is another text.');
    expect(face.text).toBe(OTHER);
    expect((await readKeptComments('later', 'lab_member')).older.map(({ text }) => text)).toEqual([SENT]);
  });

  it('cannot tell when the comment changed to other words, and knows the change that was sent', async () => {
    vi.mocked(readCodeforcesPage).mockResolvedValue(changedThread(2, 'Changed in another tab.'));
    await look();
    expect(talk()).toContain('Your comment has changed. We cannot tell');
    vi.mocked(readCodeforcesPage).mockResolvedValue(changedThread(3, SENT));
    await look();
    expect(talk()).toContain('It is there. Your change arrived.');
  });
});

const openNew = (kept?: KeptComment): void => {
  document.body.innerHTML = `<div class="lang-chooser"><a href="/profile/lab_member">lab_member</a></div><div class="comments"></div>${FORM.replace('value="comment-1"', 'value=""')}`;
  openForm(readNativeForm(document.querySelector<HTMLFormElement>(COMMENT_FORM)!)!, kept);
};

describe.each([
  ['a new comment', openNew, 'comment-9'],
  ['a reply', openAgain, 'comment-9'],
  ['a changed comment', openEdit, 'comment-7'],
])('CommentFace after two presses, %s (D300)', (_name, open, id) => {
  /** Presses Post with `text`, and lets the request leave. */
  const send = async (text: string, request: number): Promise<void> => {
    write(text);
    face.post();
    hear('check', 'sent');
    hear('post', 'sent', { request });
    hear('check', 'answered');
    await vi.advanceTimersByTimeAsync(100);
  };
  /** The look that finds nothing, after which the next press sends. */
  const sendWithoutAnswer = async (text: string): Promise<void> => {
    await send(text, 1);
    await vi.advanceTimersByTimeAsync(NO_ANSWER_AFTER_MS);
    vi.mocked(readCodeforcesPage).mockResolvedValue(face.native.isEdit ? changedThread(1, POSTED) : thread(''));
    face.post();
    await vi.advanceTimersByTimeAsync(100);
  };
  const kept = async () => {
    await vi.runAllTimersAsync();
    const { current, older } = await readKeptComments('later', 'lab_member');
    return {
      waits: Object.values(current).map(({ text, sentPrints }) => [text, sentPrints?.length ?? 0]),
      drafts: older.map(({ text }) => text),
    };
  };

  beforeEach(() => {
    vi.useFakeTimers();
    fakeBrowser.reset();
    vi.clearAllMocks();
    open();
  });
  afterEach(() => {
    face.remove();
    vi.useRealTimers();
  });

  it('forgets the second text when it is posted, and keeps the first in Drafts', async () => {
    await sendWithoutAnswer(SENT);
    await send(OTHER, 2);
    hear('post', 'answered', { request: 2, newCommentId: id });
    expect(onPosted).toHaveBeenCalledWith(id, face.keptId, false);
    expect(await kept()).toEqual({ waits: [], drafts: [SENT] });
  });

  it('keeps the second text as sent when the late answer is for the first', async () => {
    await sendWithoutAnswer(SENT);
    await send(OTHER, 2);
    hear('post', 'answered', { request: 1, newCommentId: id });
    expect(onPosted).toHaveBeenCalledWith(id, face.keptId, true);
    expect(await kept()).toEqual({ waits: [[OTHER, 1]], drafts: [SENT] });
  });

  it('does not call the second text refused when the first one is', async () => {
    await sendWithoutAnswer(SENT);
    await send(OTHER, 2);
    hear('post', 'answered', { request: 1, refusal: 'Too often' });
    await vi.advanceTimersByTimeAsync(100);
    expect(talk()).not.toContain('Too often');
    expect((await readKeptComments('later', 'lab_member')).current).toMatchObject({
      [face.keptId]: { text: OTHER, sentPrints: [expect.any(String)] },
    });
    hear('post', 'answered', { request: 2, newCommentId: id });
    expect(await kept()).toEqual({ waits: [], drafts: [SENT] });
  });

  it('forgets the same text sent twice when the second one is posted', async () => {
    await sendWithoutAnswer(SENT);
    await send(SENT, 2);
    hear('post', 'answered', { request: 2, newCommentId: id });
    expect(await kept()).toEqual({ waits: [], drafts: [] });
  });

  it('forgets a text with words added when all of it is posted', async () => {
    await sendWithoutAnswer(SENT);
    await send(`${SENT}\n\n${LATER}`, 2);
    hear('post', 'answered', { request: 2, newCommentId: id });
    expect(await kept()).toEqual({ waits: [], drafts: [] });
  });
});
