import { featureFlag } from '@/core/availability/remote-flags';

import { logError } from './error-log';

/**
 * One self-contained piece of behaviour on a site, such as the command palette or the profile insights panel.
 * Every platform lists its features in one registry, and the content script starts the ones whose `matches` is true.
 */
export interface ContentFeature {
  /** Kebab-case name, used in error logs. */
  readonly name: string;
  /** When true, the feature never starts inside iframes. */
  readonly topFrameOnly?: boolean;
  /** Returns true when the feature should run on this page. Must not touch the DOM. */
  matches(url: URL): boolean;
  /** Starts the feature. Runs at `document_start`, so wait for the DOM when the feature needs it. */
  start(url: URL): void | Promise<void>;
}

/**
 * Starts every feature that matches `url`, except the ones a remote flag switched off. A feature that throws is logged
 * and does not stop the others.
 */
export function startFeatures(features: readonly ContentFeature[], url: URL, off: ReadonlySet<string>): void {
  const isTopFrame = window.top === window;
  for (const feature of features) {
    if ((feature.topFrameOnly && !isTopFrame) || off.has(featureFlag(feature.name))) continue;
    try {
      if (!feature.matches(url)) continue;
      const startedAt = performance.now();
      const started = Promise.resolve(feature.start(url));
      if (import.meta.env.DEV) {
        const syncMs = performance.now() - startedAt;
        const measure = (): void => {
          performance.measure(`oc:${feature.name}`, { start: startedAt, end: performance.now(), detail: { syncMs } });
        };
        started.then(measure, measure);
      }
      started.catch((error: unknown) => {
        logError(feature.name, error);
      });
    } catch (error) {
      logError(feature.name, error);
    }
  }
}
