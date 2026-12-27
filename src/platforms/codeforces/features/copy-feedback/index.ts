import type { ContentFeature } from '@/core/features/content-feature';
import { playSound } from '@/core/sound/sound-player';
import { count } from '@/telemetry/count';

const NATIVE_COPY_BUTTONS = '.input-output-copier, .source-copier';
const COPIED_SHOWN_MS = 1400;

/** Codeforces' own Copy buttons copy without any sign; this marks them as copied for a moment after a click. */
export const copyFeedback: ContentFeature = {
  name: 'copy-feedback',
  matches: () => true,
  start() {
    document.addEventListener('click', (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLElement>(NATIVE_COPY_BUTTONS);
      if (!button) return;
      button.dataset.ocCopied = '';
      playSound('copied');
      count('copy.use');
      window.setTimeout(() => {
        delete button.dataset.ocCopied;
      }, COPIED_SHOWN_MS);
    });
  },
};
