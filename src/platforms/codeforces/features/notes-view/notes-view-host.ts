import type { SoundMoment } from '@/core/sound/moments';
import type { CreateNoteEditor } from '@/platforms/codeforces/notes/note-editor-loader';
import type { OpenNotesRequest } from '@/platforms/codeforces/page-events';
import type { openSideSheet } from '@/platforms/codeforces/ui/side-sheet';
import type { showToast } from '@/platforms/codeforces/ui/toast-stack';
import type { Settings } from '@/settings/settings';

import type { ProblemFacts } from './note-entries';

/**
 * What the content script hands to the Notes view. The view is a script of its own, so a module it imports is a second
 * copy with its own state: the open side sheet, the sound settings and the API queue must come from the page's copy.
 */
export interface NotesViewHost {
  /** What to show first; the whole list without it. */
  readonly request?: OpenNotesRequest | null;
  readonly settings: Settings;
  readonly openSideSheet: typeof openSideSheet;
  readonly loadNoteEditor: () => Promise<CreateNoteEditor>;
  readonly playSound: (moment: SoundMoment) => void;
  readonly showToast: typeof showToast;
  /** What storage knows about the problems now. */
  readonly cachedFacts: () => Promise<ProblemFacts>;
  /** Asks Codeforces for the parts that `facts` lacks; `null` when it lacks none. */
  readonly loadMissingFacts: (facts: ProblemFacts) => Promise<ProblemFacts> | null;
}

export type OpenNotesView = (host: NotesViewHost) => Promise<void>;

declare global {
  interface Window {
    ocOpenNotesView?: OpenNotesView;
  }
}
