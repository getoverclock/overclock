import { usageText } from '@/platforms/codeforces/settings-ui/usage-parts';
import { onSettingsChanged, saveSettings, type Settings } from '@/settings/settings';
import { consentMode } from '@/telemetry/consent';
import { ASK, NOTICE } from '@/telemetry/texts';

import { showUsageCard } from './card';
import { markShownOnce } from './when';

/** The first-run notice, or the ask card where Overclock asks first. */
export function showNotice(): void {
  const ask = consentMode() === 'ask';
  const { title, text, link, no, yes } = ask ? ASK : NOTICE;
  const markShown = markShownOnce({ type: 'oc-usage-notice-shown' });
  const answer = (usageCounts: Settings['usageCounts']) => (): void => {
    // The time of the notice is stored before the answer, so the 24 hours without a report start here.
    void markShown().then(() => saveSettings({ usageCounts }));
  };
  const close = showUsageCard({
    title,
    text: text.map((line) => usageText(line)),
    linkLabel: link,
    answers: [
      { label: no, choose: answer('off') },
      { label: yes, choose: answer('on') },
    ],
    onRead: markShown,
    ...(ask ? { onClose: () => void markShown() } : {}),
  });
  onSettingsChanged(({ usageCounts }) => {
    if (usageCounts !== 'unset') close();
  });
}
