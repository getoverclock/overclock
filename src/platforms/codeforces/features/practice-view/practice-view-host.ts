import type { CacheResult } from '@/core/storage/cache';
import type { emitPageEvent } from '@/platforms/codeforces/page-events';
import type { PracticeChoice, PracticeChoices } from '@/platforms/codeforces/practice/practice-choices';
import type { PracticeLog } from '@/platforms/codeforces/practice/practice-log';
import type { loadPracticeLog, PracticeUi } from '@/platforms/codeforces/practice/practice-sources';
import type { Settings } from '@/settings/settings';
import type { CounterName } from '@/telemetry/counters';

/** The notes as the page needs them: which problems have one, and how many wait for a first review. */
export interface NoteFacts {
  readonly keys: ReadonlySet<string>;
  readonly notReviewed: number;
}

/**
 * What the content script hands to the My practice view. The view is a script of its own, so a module it imports is a
 * second copy with its own state: the API queue, the page events and the usage counts must come from the page's copy.
 */
export interface PracticeViewHost {
  /** Empty when signed out. */
  readonly handle: string;
  readonly settings: Settings;
  readonly snapshot: CacheResult<PracticeLog> | null;
  readonly ui: PracticeUi;
  /** The problems the user skipped or plans to retry on a day. */
  readonly choices: PracticeChoices;
  /** Restores the reader's place: the tab came back to this page, by Back or a reload. */
  readonly isReturn: boolean;
  readonly load: typeof loadPracticeLog;
  readonly storeUi: (ui: PracticeUi) => Promise<void>;
  readonly storeChoice: (key: string, choice: PracticeChoice | null) => Promise<void>;
  /** Calls back after a choice changed, in any tab. The returned function stops it. */
  readonly onChoicesChanged: (listener: (choices: PracticeChoices) => void) => () => void;
  /** Calls back after a note or a review changed, in any tab. The returned function stops it. */
  readonly onNotesChanged: (listener: (notes: NoteFacts) => void) => () => void;
  readonly onSettingsChanged: (listener: (settings: Settings) => void) => () => void;
  readonly emitPageEvent: typeof emitPageEvent;
  readonly count: (name: CounterName) => void;
  /** The keys that open the view, or none while they do nothing. */
  readonly openKeys: () => readonly string[];
  /** Leaves `#oc-practice`, which closes the view. */
  readonly leave: () => void;
}

export interface PracticeView {
  close(): void;
}

export type OpenPracticeView = (host: PracticeViewHost) => PracticeView;

declare global {
  interface Window {
    ocOpenPracticeView?: OpenPracticeView;
  }
}
