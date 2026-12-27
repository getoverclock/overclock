import { EDITOR_ICONS } from '@/platforms/codeforces/ui/editor-icons';
import { maskIcon } from '@/platforms/codeforces/ui/mask-icon';

export type EditorIcon = keyof typeof EDITOR_ICONS;

/** A line icon of the editor. */
export function editorIcon(name: EditorIcon, size = 16): HTMLElement {
  return maskIcon(EDITOR_ICONS[name], 'oc-comment-editor__icon', size);
}
