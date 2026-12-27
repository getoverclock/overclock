import { usageText } from '@/platforms/codeforces/settings-ui/usage-parts';
import { tellUsage } from '@/telemetry/messages';
import { handleCard } from '@/telemetry/texts';

import { showUsageCard } from './card';
import { markShownOnce } from './when';

/**
 * Asks whether the person signed in as `handle` also shares usage with that handle. This is personal data, so the card
 * says before the choice what is sent, how it is kept and how to delete it, and the yes button names the act.
 */
export function showConsentCard(handle: string): void {
  const { title, text, link, no, yes } = handleCard(handle);
  const markShown = markShownOnce({ type: 'oc-usage-card-shown', handle });
  const answer = (on: boolean) => (): void => {
    void markShown().then(() => tellUsage({ type: 'oc-usage-over-time', on, handle }));
  };
  showUsageCard({
    title,
    wide: true,
    text: text.map((line) => usageText(line)),
    linkLabel: link,
    previewHandle: handle,
    answers: [
      { label: no, choose: answer(false) },
      { label: yes, choose: answer(true) },
    ],
    onRead: markShown,
    onClose: () => void markShown(),
  });
}
