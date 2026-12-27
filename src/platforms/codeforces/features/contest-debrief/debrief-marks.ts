import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { currentHandle } from '@/platforms/codeforces/session';
import { getSettings, onSettingsChanged } from '@/settings/settings';

import { forgetAllDebriefs } from './debrief-place';

/**
 * Forgets, on every page, which contests showed a debrief once the user turns debriefs off or signs out, so no contest
 * page opened later keeps room for one.
 */
export const debriefMarks: ContentFeature = {
  name: 'debrief-marks',
  topFrameOnly: true,
  matches: () => true,
  async start() {
    onSettingsChanged(({ debrief }) => {
      if (!debrief) forgetAllDebriefs();
    });
    // The switch may have been turned off while no Codeforces page was open.
    if (!(await getSettings()).debrief) forgetAllDebriefs();
    await whenDocumentReady();
    // A page without the site header, such as an error page, says nothing about who is signed in.
    if (document.querySelector('.lang-chooser') && !currentHandle()) forgetAllDebriefs();
  },
};
