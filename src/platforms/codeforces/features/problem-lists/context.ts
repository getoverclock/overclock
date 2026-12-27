import type { Settings } from '@/settings/settings';

/** What every part of the problem lists reads. `settings` is replaced whenever the user changes a setting. */
export interface ProblemListsContext {
  settings: Settings;
}
