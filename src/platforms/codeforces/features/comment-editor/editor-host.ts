import { logError } from '@/core/features/error-log';
import { onExtensionGone } from '@/core/features/extension-context';
import { rankClassForRating } from '@/platforms/codeforces/components/user-handle/user-handle';
import {
  dropKeptComment,
  type KeptComment,
  keptCommentId,
  readKeptComments,
} from '@/platforms/codeforces/kept-comments';
import { PeopleIndex } from '@/platforms/codeforces/people/people-search';
import { loadPeople } from '@/platforms/codeforces/people/people-store';
import { currentHandle } from '@/platforms/codeforces/session';

import { CommentFace } from './comment-face';
import { keepCommentsWrittenAfterUpdate } from './comments-after-update';
import {
  authorOf,
  COMMENT_FORM,
  commentTable,
  EDIT_BOX,
  type NativeForm,
  openerOf,
  placeOpenedBy,
  readEditForm,
  readNativeForm,
} from './native-form';
import type { HandleHit } from './panels';
import { startQuoteButton } from './quote-button';
import { WaitingTexts } from './waiting-texts';

/** Ends the editors of this tab and gives every form back to Codeforces. */
export type StopCommentEditors = () => void;

declare global {
  interface Window {
    /** Set by the comment editor script. */
    ocStartCommentEditors?: () => StopCommentEditors;
  }
}

/** Codeforces loads the page again after a Post; this note tells the next page which comment is new. */
const POSTED_NOTE = 'oc-comment-posted';
/** On the popup of an edit until Codeforces has put the comment in. */
const WAITS = 'data-oc-editor-waits';
const EDIT_WAIT_MS = 5000;
const PEOPLE_FOUND = 8;

interface PostedNote {
  readonly commentId: string;
  readonly keptId: string;
  /** The record of the place holds words that are not posted, or may not be. */
  readonly keepsRecord: boolean;
  /** The visit that wrote it, whose record goes. */
  readonly tab: string;
}

function readPostedNote(): PostedNote | null {
  try {
    const note = JSON.parse(sessionStorage.getItem(POSTED_NOTE) ?? 'null') as PostedNote | null;
    sessionStorage.removeItem(POSTED_NOTE);
    return note;
  } catch {
    return null;
  }
}

/** People of this thread first, then people Overclock already knows. No request. */
function peopleFinder(): (query: string) => readonly HandleHit[] {
  let index: PeopleIndex | null = null;
  let inThread: readonly HandleHit[] = [];
  void loadPeople(currentHandle())
    .then(({ people }) => {
      index = new PeopleIndex(Object.values(people));
    })
    .catch(() => undefined);
  return (query) => {
    const wanted = query.toLowerCase();
    const hits = new Map<string, HandleHit>();
    // Read when a search starts and not for each letter: a thread can hold a thousand comments.
    if (!wanted || !inThread.length) {
      const tables = document.querySelectorAll<HTMLElement>('.comment-table[commentId]');
      inThread = [...tables].flatMap((table) => authorOf(table) ?? []);
    }
    const starts = ({ handle }: HandleHit): boolean => handle.toLowerCase().startsWith(wanted);
    for (const isWanted of [starts, ({ handle }: HandleHit) => handle.toLowerCase().includes(wanted)]) {
      for (const author of inThread) {
        if (hits.size >= PEOPLE_FOUND) break;
        if (isWanted(author)) hits.set(author.handle.toLowerCase(), author);
      }
    }
    if (wanted) {
      for (const { handle, rating } of index?.search(query, PEOPLE_FOUND) ?? []) {
        const key = handle.toLowerCase();
        if (!hits.has(key)) hits.set(key, { handle, rankClass: rankClassForRating(rating) });
      }
    }
    return [...hits.values()];
  };
}

/**
 * Puts a face on every form for a comment that Codeforces opens, keeps the texts of forms that close, and shows the
 * texts that wait. An error anywhere in a face removes it, and Codeforces' own form is there again with the text.
 */
export function startCommentEditors(): StopCommentEditors {
  const thread = document.querySelector<HTMLElement>('.comments');
  if (!thread) return () => undefined;
  const life = new AbortController();
  const { signal } = life;
  const { pathname: page } = location;
  const tab = crypto.randomUUID();
  const handle = currentHandle();
  const findPeople = peopleFinder();
  let face: CommentFace | null = null;
  /** Texts that the browser did not store, by their place. They last as long as the page. */
  const heldHere = new Map<string, KeptComment>();
  /** Forms that keep Codeforces' own look after an error. */
  const leftAlone = new WeakSet<HTMLElement>();

  const posted = readPostedNote();
  const postedForgotten =
    posted && !posted.keepsRecord
      ? dropKeptComment(posted.keptId, posted.tab).catch((error: unknown) => {
          logError('comment-editor', error);
        })
      : Promise.resolve();

  const waiting = new WaitingTexts((place) => {
    openerOf(place)?.click();
  });

  const guard = (work: () => void): void => {
    try {
      work();
    } catch (error) {
      logError('comment-editor', error);
      giveBack();
    }
  };

  const openPlace = (): string | undefined => face?.place;

  function giveBack(): void {
    const broken = face;
    face = null;
    if (!broken) return;
    leftAlone.add(broken.native.form);
    try {
      broken.remove();
    } catch (error) {
      logError('comment-editor', error);
    }
  }

  /** Takes the face off a form that closes or has gone, and lets its text wait in its place. */
  const release = async (wasClosed: boolean): Promise<void> => {
    const closing = face;
    if (!closing) return;
    face = null;
    closing.dropCheck();
    const comment = closing.unposted;
    const keeping = closing.keep();
    closing.remove();
    const isStored = await keeping;
    if (!comment || signal.aborted) return;
    if (isStored) heldHere.delete(closing.place);
    else heldHere.set(closing.place, comment);
    if (openPlace() === closing.place) return;
    const row = waiting.show(comment, wasClosed);
    if (wasClosed) row?.querySelector('button')?.focus({ preventScroll: true });
  };

  const cancel = (): void => {
    if (!face) return;
    const { native, place } = face;
    void release(true);
    native.cancel.click();
    openerOf(place)?.focus({ preventScroll: true });
  };

  const attach = async (native: NativeForm | null): Promise<void> => {
    if (!native) return;
    const { form } = native;
    // The form belongs to this place now; a second look at the same change of the page must not dress it again.
    leftAlone.add(form);
    await postedForgotten;
    const kept = await readKeptComments(tab, handle).catch(() => null);
    if (signal.aborted || !form.isConnected) return;
    if (face) {
      const { native: other } = face;
      await release(false);
      if (native.isEdit && other.form.isConnected) other.cancel.click();
    }
    waiting.hide(native.place);
    const before = new Set([...form.children]);
    try {
      face = new CommentFace(
        native,
        {
          tab,
          page,
          handle,
          findPeople,
          guard,
          onCancel: cancel,
          onPosted: (commentId, keptId, keepsRecord) => {
            const note: PostedNote = { commentId, keptId, keepsRecord, tab };
            sessionStorage.setItem(POSTED_NOTE, JSON.stringify(note));
          },
        },
        heldHere.get(native.place) ?? kept?.current[keptCommentId(page, native.place)],
      );
      face.open();
      if (heldHere.has(native.place)) void face.keep();
    } catch (error) {
      logError('comment-editor', error);
      giveBack();
      for (const node of [...form.children]) if (!before.has(node)) node.remove();
      undressBroken(native.form);
    }
  };

  const look = (): void => {
    if (face && !face.native.form.isConnected) void release(false);
    for (const form of thread.querySelectorAll<HTMLFormElement>(COMMENT_FORM)) {
      if (!leftAlone.has(form)) void attach(readNativeForm(form));
    }
  };

  let editedId = '';
  /** Edits whose text did not come in time. Codeforces' own form shows again, as it does without Overclock. */
  const stoppedWaiting = new WeakSet<HTMLElement>();
  const lookAtPopup = (popup: HTMLElement): void => {
    const box = popup.querySelector<HTMLElement>(EDIT_BOX);
    const isClosed = popup.style.display === 'none';
    // The next popup of the site empties the box under an open edit.
    if (face?.native.isEdit && (isClosed || !face.native.form.isConnected)) void release(isClosed);
    if (isClosed) return;
    if (!box || !editedId || leftAlone.has(box)) return;
    const native = readEditForm(box, editedId);
    if (native) {
      native.textarea.readOnly = false;
      box.removeAttribute(WAITS);
      void attach(native);
    } else if (!box.hasAttribute(WAITS) && !stoppedWaiting.has(box)) {
      const textarea = box.querySelector('textarea');
      if (!textarea) return;
      // The site puts the comment in after its answer, over everything that is written until then.
      box.setAttribute(WAITS, '');
      textarea.readOnly = true;
      textarea.placeholder = 'Your comment is loading…';
      setTimeout(() => {
        if (!box.hasAttribute(WAITS)) return;
        stoppedWaiting.add(box);
        box.removeAttribute(WAITS);
        textarea.readOnly = false;
        textarea.placeholder = '';
      }, EDIT_WAIT_MS);
    }
  };
  const popupWatch = new MutationObserver(() => {
    const popup = document.querySelector<HTMLElement>('#facebox');
    if (popup) lookAtPopup(popup);
  });
  const watchPopup = (): boolean => {
    const popup = document.querySelector<HTMLElement>('#facebox');
    if (!popup) return false;
    popupWatch.observe(popup, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    lookAtPopup(popup);
    return true;
  };
  // Codeforces makes the one box of its popups when the first of them opens.
  const popupComes = new MutationObserver(() => {
    if (watchPopup()) popupComes.disconnect();
  });
  if (!watchPopup()) popupComes.observe(document.body, { childList: true });

  const observer = new MutationObserver((changes) => {
    const isOwn = ({ target }: MutationRecord): boolean =>
      target instanceof Element && !!target.closest('form.commentReplyForm') && !!face?.native.form.isConnected;
    if (!changes.every(isOwn)) look();
  });
  observer.observe(thread, { childList: true, subtree: true });

  // Before Codeforces' own handler, which deletes the open form without a word.
  document.addEventListener(
    'click',
    (event) => {
      const edit = event.target instanceof Element ? event.target.closest('a.editCommentLink') : null;
      if (edit && face?.isBusy) {
        event.preventDefault();
        event.stopImmediatePropagation();
        face.sayBusy();
        return;
      }
      if (edit) editedId = edit.getAttribute('commentId') ?? '';
      const place = event.target instanceof Element ? placeOpenedBy(event.target) : null;
      if (!place || !face) return;
      if (face.place === place || face.isBusy) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (face.place === place) face.open();
        else face.sayBusy();
        return;
      }
      const { cancel: nativeCancel } = face.native;
      void release(false);
      nativeCancel.click();
    },
    { signal, capture: true },
  );
  window.addEventListener('pagehide', () => face?.keepOnLeave(), { signal });
  // A phone can end a tab in the background without another event.
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden') face?.keepOnLeave();
    },
    { signal },
  );
  startQuoteButton(
    () =>
      face && !face.isBusy
        ? {
            place: face.place,
            quote: (source) => {
              guard(() => face?.quote(source));
            },
          }
        : null,
    signal,
  );

  if (posted) {
    const how = posted.keptId.includes('#edit-') ? 'edit' : '';
    commentTable(posted.commentId)?.setAttribute('data-oc-comment-posted', how);
  }
  void postedForgotten
    .then(() => readKeptComments(tab, handle))
    .then(({ current }) => {
      if (signal.aborted) return;
      for (const comment of Object.values(current)) {
        const isOpen = openPlace() === comment.place;
        if (comment.page === page && !isOpen) waiting.show(comment);
      }
    })
    .catch((error: unknown) => {
      logError('comment-editor', error);
    });
  look();

  const stop = (): void => {
    if (signal.aborted) return;
    life.abort();
    stopWaitingForLoss();
    observer.disconnect();
    popupWatch.disconnect();
    popupComes.disconnect();
    waiting.clear();
    const last = face;
    face = null;
    last?.remove();
  };
  // An updated or removed extension leaves this script behind without storage, and its buttons no longer answer.
  const stopWaitingForLoss = onExtensionGone(() => {
    const written = face?.unposted;
    stop();
    keepCommentsWrittenAfterUpdate({ page, tab, handle, editedId }, written);
  });
  return stop;
}

/** Removes every mark of a face that broke while it was put on. */
function undressBroken(form: HTMLElement): void {
  for (const node of form.querySelectorAll('.oc-comment-people')) node.remove();
  form.removeAttribute(WAITS);
  const table = form.closest('.comment-table') ?? form.parentElement;
  for (const node of [form, table, ...(table?.querySelectorAll('[data-oc-editor-part]') ?? [])]) {
    for (const name of ['data-oc-editor-part', 'data-oc-editor-place', 'data-oc-preview', 'data-oc-has-editor']) {
      node?.removeAttribute(name);
    }
  }
}
