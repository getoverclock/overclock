import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { getSettings } from '@/settings/settings';

import { mountSubmissionHead } from './submission-head';

/** A submission page gets its head with the verdict and the facts line. */
export const submitPage: ContentFeature = {
  name: 'submit-page',
  topFrameOnly: true,
  matches: (url) => /\/submission\/\d+/.test(url.pathname),
  async start(url) {
    const submissionId = /\/submission\/(?:\d+\/)?(\d+)/.exec(url.pathname)?.[1];
    if (!submissionId) return;
    const { inlineSubmit } = await getSettings();
    await whenDocumentReady();
    mountSubmissionHead(submissionId, inlineSubmit);
  },
};
