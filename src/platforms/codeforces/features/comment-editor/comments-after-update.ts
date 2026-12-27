import { keepForReload } from '@/core/features/reload-text';
import { keepCommentForReload, type KeptComment, keptCommentId } from '@/platforms/codeforces/kept-comments';

import {
  COMMENT_FORM,
  EDIT_BOX,
  labelOf,
  localeOf,
  type NativeForm,
  readEditForm,
  readNativeForm,
} from './native-form';

/**
 * Keeps what is written into Codeforces' own comment forms once the extension has left this script behind, as an update
 * does. The next load of the page in this tab finds the texts among the unposted ones. `written` is the text that the
 * editor held at that moment, and `editedId` the comment whose edit is open.
 */
export function keepCommentsWrittenAfterUpdate(
  { page, tab, handle, editedId }: { page: string; tab: string; handle: string; editedId: string },
  written: KeptComment | null | undefined,
): void {
  if (written) keepCommentForReload(written);
  let edited = editedId;

  const nativeAt = (target: EventTarget | null): NativeForm | null => {
    if (!(target instanceof Element)) return null;
    const form = target.closest<HTMLFormElement>(COMMENT_FORM);
    if (form) return readNativeForm(form);
    const box = target.closest<HTMLElement>(EDIT_BOX);
    return box && readEditForm(box, edited);
  };
  const forget = ({ place }: NativeForm): void => {
    keepForReload('comment', keptCommentId(page, place), '');
  };

  document.addEventListener(
    'click',
    ({ target }) => {
      if (!(target instanceof Element)) return;
      const edit = target.closest('a.editCommentLink');
      if (edit) edited = edit.getAttribute('commentId') ?? '';
      const native = nativeAt(target);
      if (native?.isEdit && native.post.contains(target)) forget(native);
    },
    { capture: true },
  );
  document.addEventListener(
    'submit',
    ({ target }) => {
      const native = nativeAt(target);
      if (native) forget(native);
    },
    { capture: true },
  );
  document.addEventListener('input', ({ target }) => {
    const native = nativeAt(target);
    if (target !== native?.textarea) return;
    const { place, textarea } = native;
    const id = keptCommentId(page, place);
    const label = labelOf(native);
    keepCommentForReload({
      id,
      page,
      place,
      label,
      text: textarea.value,
      locale: localeOf(native),
      at: Date.now(),
      tab,
      handle,
    });
  });
}
