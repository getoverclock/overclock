// Stylesheets in cascade order: tokens, shared components, features in registry order, then themes.
import '@/styles/tokens.css';
import '@/platforms/codeforces/themes/site-tokens.css';
import '@/platforms/codeforces/themes/logo-tokens.css';
import '@/styles/components.css';
import '@/styles/unported-components.css';
import '@/platforms/codeforces/settings-ui/settings-ui.css';
import '@/platforms/codeforces/features/site-header/site-header.css';
import '@/platforms/codeforces/features/settings-panel/settings-panel.css';
import '@/platforms/codeforces/features/settings-panel/top-bar-section.css';
import '@/platforms/codeforces/ui/profile-sheet.css';
import '@/platforms/codeforces/features/profile-card/profile-card.css';
import '@/platforms/codeforces/ui/rank-emblem.css';
import '@/platforms/codeforces/features/profile-insights/profile-insights.css';
import '@/platforms/codeforces/features/profile-insights/strengths.css';
import '@/platforms/codeforces/ui/test-blocks.css';
import '@/platforms/codeforces/features/live-verdict/live-verdict.css';
import '@/platforms/codeforces/features/spoiler-guard/spoiler-guard.css';
import '@/platforms/codeforces/features/problem-page/problem-page.css';
import '@/platforms/codeforces/ui/language-picker.css';
import '@/platforms/codeforces/features/problem-desk/problem-desk.css';
import '@/platforms/codeforces/features/problem-lists/problem-lists.css';
import '@/platforms/codeforces/features/command-palette/command-palette.css';
import '@/platforms/codeforces/features/practice-timer/practice-timer.css';
import '@/platforms/codeforces/features/notes-view/notes-view.css';
import '@/platforms/codeforces/features/practice-view/practice-view.css';
import '@/platforms/codeforces/features/zen-mode/zen-mode.css';
import '@/platforms/codeforces/features/contest-time-line/contest-time-line.css';
import '@/platforms/codeforces/features/standings-card/standings-card.css';
import '@/platforms/codeforces/features/submit-page/submission-head.css';
import '@/platforms/codeforces/features/submit-page/submission-tests.css';
import '@/platforms/codeforces/features/problem-peek/problem-peek.css';
import '@/platforms/codeforces/features/reading-width/reading-width.css';
import '@/platforms/codeforces/features/contest-debrief/contest-debrief.css';
import '@/platforms/codeforces/features/full-screen/full-screen.css';
import '@/platforms/codeforces/features/hover-cards/hover-cards.css';
import '@/platforms/codeforces/components/user-handle/user-handle.css';
import '@/platforms/codeforces/components/contest-card/contest-card.css';
import '@/platforms/codeforces/components/contest-card/contest-mosaic.css';
import '@/platforms/codeforces/components/contest-grid/contest-grid.css';
import '@/platforms/codeforces/components/problem-tile/problem-tile.css';
import '@/platforms/codeforces/components/columns-button/columns-button.css';
import '@/platforms/codeforces/features/usage-notice/usage-notice.css';
import '@/platforms/codeforces/themes/every-look.css';
import '@/platforms/codeforces/themes/palette-themes.generated.css';
import '@/platforms/codeforces/themes/color-roles.generated.css';
import '@/platforms/codeforces/themes/print.css';

import { defineContentScript } from 'wxt/utils/define-content-script';

import { startUnlessPaused } from '@/core/availability/page-start';
import { CODEFORCES_PAGES } from '@/platforms/codeforces/site-pages';

export default defineContentScript({
  matches: CODEFORCES_PAGES,
  runAt: 'document_start',
  main(ctx) {
    // Imported on demand, so a paused page does not run even the top level code of the features.
    return startUnlessPaused(async () => {
      const { startOverclock } = await import('./overclock');
      startOverclock(ctx);
    });
  },
});
