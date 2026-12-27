/** The form of Codeforces for a new comment and for a reply, outside its hidden prototype. */
export const COMMENT_FORM = '.comment:not(.comment-reply-prototype) > .comment-table form.commentReplyForm';

/** The popup in which Codeforces edits a comment. Its box is no `form`, and its script fills it after an answer. */
export const EDIT_BOX = "#facebox .content > div[id^='editBox-']";

/** Where a comment goes: `new`, or the id of the comment it answers, such as `comment-1411037`, or `edit-1411037` for a change of one. */
export const NEW_COMMENT = 'new';

/** Keeps MathJax out: a preview makes it draw every formula of the page, and our copies show the source. */
export const NO_FORMULAS = 'tex2jax_ignore';

export type Locale = 'en' | 'ru';

/** The parts of one form that the editor reads, presses and dresses. The form stays Codeforces' own. */
export interface NativeForm {
  readonly form: HTMLElement;
  readonly table: HTMLElement;
  readonly textarea: HTMLTextAreaElement;
  readonly preview: HTMLElement;
  readonly post: HTMLInputElement;
  readonly previewButton: HTMLInputElement;
  readonly cancel: HTMLElement;
  readonly place: string;
  /** The form changes a comment that is posted already. */
  readonly isEdit: boolean;
  /** The language can be chosen here; a reply has the one of the comment above. */
  readonly hasLanguages: boolean;
}

/** The parts of `form`, or null when Codeforces changed it and the editor must stay away. */
export function readNativeForm(form: HTMLFormElement): NativeForm | null {
  const table = form.closest<HTMLElement>('.comment-table');
  const textarea = form.querySelector<HTMLTextAreaElement>('textarea[name=replyContent]');
  const preview = form.querySelector<HTMLElement>('.previewBody');
  const post = form.querySelector<HTMLInputElement>('input[type=submit]');
  const previewButton = form.querySelector<HTMLInputElement>('input.preview');
  const cancel = form.querySelector<HTMLInputElement>('input.cancel');
  const answers = form.querySelector<HTMLInputElement>('input[name=commentId]');
  if (!table || !textarea || !preview || !post || !previewButton || !cancel || !answers) return null;
  if (!localeInput(form, 'en') || !localeInput(form, 'ru')) return null;
  const place = answers.value || NEW_COMMENT;
  return {
    form,
    table,
    textarea,
    preview,
    post,
    previewButton,
    cancel,
    place,
    isEdit: false,
    hasLanguages: place === NEW_COMMENT,
  };
}

/** The parts of the popup that edits the comment `commentId`; null before the site has put the text of the comment in. */
export function readEditForm(box: HTMLElement, commentId: string): NativeForm | null {
  const table = box.parentElement;
  const textarea = box.querySelector<HTMLTextAreaElement>('textarea.markItUpEditor[name=editContent]');
  const preview = box.querySelector<HTMLElement>('.previewBody');
  const post = box.querySelector<HTMLInputElement>('input[name=save]');
  const previewButton = box.querySelector<HTMLInputElement>('input[name=preview]');
  const cancel = document.querySelector<HTMLElement>('#facebox a.close');
  const languages = box.querySelector<HTMLElement>('.commentLocale');
  if (!commentId || !table || !textarea || !preview || !post || !previewButton || !cancel || !languages) return null;
  if (!localeInput(box, 'en') || !localeInput(box, 'ru')) return null;
  const hasLanguages = languages.style.display !== 'none';
  const place = editPlace(commentId);
  return { form: box, table, textarea, preview, post, previewButton, cancel, place, isEdit: true, hasLanguages };
}

export const editPlace = (commentId: string): string => `edit-${commentId}`;

/** Presses Codeforces' Preview. In an edit it ignores a text that it drew before, so it reads a copy with one more line. */
export function pressPreview({ textarea, previewButton, isEdit }: NativeForm): void {
  if (!isEdit) {
    previewButton.click();
    return;
  }
  const copy = document.createElement('textarea');
  copy.name = textarea.name;
  copy.hidden = true;
  copy.value = textarea.value + '\n'.repeat(1 + (editPreviews++ % 2));
  textarea.before(copy);
  previewButton.click();
  copy.remove();
}
let editPreviews = 0;

function localeInput(form: HTMLElement, locale: Locale): HTMLInputElement | null {
  return form.querySelector<HTMLInputElement>(`input[name=locale][value=${locale}]`);
}

export function localeOf({ form }: NativeForm): Locale {
  return localeInput(form, 'ru')?.checked ? 'ru' : 'en';
}

export function chooseLocale({ form }: NativeForm, locale: Locale): void {
  localeInput(form, locale)?.click();
}

/** The words that Codeforces wrote into the form itself, which it does without a request for a text that is too short. */
export function formErrors({ form }: NativeForm): string {
  return [...form.querySelectorAll<HTMLElement>('.error[class*="for__"], .error.error__content')]
    .filter((error) => error.style.display !== 'none')
    .map((error) => error.textContent.trim())
    .filter(Boolean)
    .join(' ');
}

/**
 * The comment with this id in the thread; null when it is gone. Codeforces keeps a second, short table before it for a
 * comment that is hidden, which has no text and no links.
 */
export function commentTable(place: string): HTMLElement | null {
  const id = /^(?:comment|edit)-(\d+)$/.exec(place)?.[1];
  return id ? document.querySelector<HTMLElement>(`.comment-table[commentId="${id}"]:has(.comment-content)`) : null;
}

/** The link that opens the form of `place`. */
export function openerOf(place: string): HTMLElement | null {
  if (place === NEW_COMMENT) return document.querySelector<HTMLElement>('a.new-root-comment');
  const edited = /^edit-(\d+)$/.exec(place)?.[1];
  if (edited) return document.querySelector<HTMLElement>(`a.editCommentLink[commentId="${edited}"]`);
  const links = commentTable(place)?.querySelectorAll<HTMLElement>('.reply a') ?? [];
  return [...links].find((link) => link.classList.contains(place)) ?? null;
}

/** The place whose form a pressed link opens; null for any other element. */
export function placeOpenedBy(target: Element): string | null {
  const link = target.closest('a');
  if (link?.matches('.new-root-comment')) return NEW_COMMENT;
  if (!link?.matches('.comment-table .reply a')) return null;
  return [...link.classList].find((name) => /^comment-\d+$/.test(name)) ?? null;
}

/** The box that holds the answers to `place`, where Codeforces puts its form too. */
export function boxOfPlace(place: string): HTMLElement | null {
  if (place === NEW_COMMENT) {
    return document.querySelector<HTMLElement>('a.new-root-comment')?.parentElement?.parentElement ?? null;
  }
  return document.querySelector<HTMLElement>(`.comment ul.${CSS.escape(place.replace(/^edit-/, 'comment-'))}`);
}

/** The person who wrote the comment: the handle and Codeforces' colour class. */
export function authorOf(table: HTMLElement): { readonly handle: string; readonly rankClass: string } | null {
  const link = table.querySelector<HTMLElement>('.info a.rated-user, .avatar a.rated-user');
  const handle = link?.textContent.trim();
  if (!link || !handle) return null;
  return { handle, rankClass: [...link.classList].find((name) => name.startsWith('user-')) ?? '' };
}

/** What the list of unposted texts calls the text of this form. */
export function labelOf({ place, isEdit }: NativeForm): string {
  if (isEdit) return 'Your edit';
  if (place === NEW_COMMENT) return 'New comment';
  const answered = commentTable(place);
  return `Reply to ${(answered && authorOf(answered)?.handle) ?? 'a comment'}`;
}
