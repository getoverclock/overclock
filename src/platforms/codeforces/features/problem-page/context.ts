import type { ProblemRoute } from '@/platforms/codeforces/page-routes';
import type { Settings } from '@/settings/settings';

/** What every part of the problem page reads. `settings` is replaced whenever the user changes a setting. */
export interface ProblemPageContext {
  readonly problem: ProblemRoute;
  settings: Settings;
}
