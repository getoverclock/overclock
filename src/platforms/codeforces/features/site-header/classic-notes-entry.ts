import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { onStorageChanged } from '@/core/storage/storage-changes';
import { noteProblemKey, noteStorageKeys } from '@/platforms/codeforces/notes/saved-notes';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import { NOTES_ICON } from './site-bar';

/**
 * Classic has no account menu of Overclock's, so once a note exists a Notes button joins Overclock's own buttons in
 * the main menu. It appears with the first note, also when that is written on this page.
 */
export async function mountClassicNotesEntry(ownMenuItem: Element): Promise<void> {
  if (flagsOnPage().has(featureFlag('notes-view'))) return;
  const show = (): void => {
    stopFollowing();
    if (ownMenuItem.querySelector('[data-oc-notes-entry]')) return;
    ownMenuItem.append(
      el(
        'button',
        {
          type: 'button',
          class: 'oc-tab-edit-btn',
          title: 'Notes: every note you saved',
          'aria-label': 'Notes',
          'aria-haspopup': 'dialog',
          'data-oc-notes-entry': '',
          onclick: byUser(() => {
            emitPageEvent('oc-open-notes');
          }),
        },
        lineIcon(NOTES_ICON, 16),
      ),
    );
  };
  const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string): void => {
    if (area === 'local' && Object.entries(changes).some(([key, { newValue }]) => newValue && noteProblemKey(key)))
      show();
  };
  const stopFollowing = onStorageChanged(onChanged);
  // Chrome before 130 cannot list keys, and reading every value to look for a note would slow each page.
  const keys = await noteStorageKeys();
  if (!keys || keys.length) show();
}
