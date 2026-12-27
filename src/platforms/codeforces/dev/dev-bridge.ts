/**
 * Development builds only: lets browser automation change settings, follow a submission, export or import
 * extension storage, run the design audit, read the performance probe, reload the extension, and act as a tab
 * that lost the extension through `window.postMessage`. Production builds drop this module, because any page
 * script could send these messages.
 */
import { browser } from 'wxt/browser';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';

import { isCacheStorageKey } from '@/core/storage/cache';
import { saveSettings, type Settings } from '@/settings/settings';

import { type TrackedSubmission, trackSubmission } from '../live-submissions';
import { markDesignFindings, runDesignAudit } from './design-audit';
import { measureIdle, perfReport } from './perf-probe';

type DevMessage =
  | { type: 'oc-dev-settings'; patch?: Partial<Settings> }
  | { type: 'oc-dev-track'; sub: TrackedSubmission }
  | { type: 'oc-dev-dump' }
  | { type: 'oc-dev-import'; local?: Record<string, unknown>; sync?: Record<string, unknown> }
  | { type: 'oc-dev-reload' }
  | { type: 'oc-dev-lose-extension' }
  | { type: 'oc-dev-audit'; mark?: boolean }
  | { type: 'oc-dev-perf'; idleMs?: number };

export function startDevBridge(ctx: ContentScriptContext): void {
  window.addEventListener('message', (event: MessageEvent<DevMessage | null>) => {
    const message = event.data;
    if (event.source !== window || !message) return;
    switch (message.type) {
      case 'oc-dev-settings':
        void saveSettings(message.patch ?? {}).then((settings) => {
          window.postMessage({ type: 'oc-dev-settings-ok', settings }, '*');
        });
        break;
      case 'oc-dev-track':
        void trackSubmission(message.sub);
        break;
      case 'oc-dev-dump':
        void Promise.all([browser.storage.local.get(null), browser.storage.sync.get(null)]).then(([local, sync]) => {
          const userData = Object.fromEntries(Object.entries(local).filter(([key]) => !isCacheStorageKey(key)));
          window.postMessage({ type: 'oc-dev-dump-ok', local: userData, sync }, '*');
        });
        break;
      case 'oc-dev-import':
        void Promise.all([
          browser.storage.local.set(message.local ?? {}),
          browser.storage.sync.set(message.sync ?? {}),
        ]).then(() => {
          window.postMessage({ type: 'oc-dev-import-ok' }, '*');
        });
        break;
      case 'oc-dev-audit': {
        const report = runDesignAudit();
        if (message.mark) markDesignFindings(report);
        document.documentElement.dataset.ocAudit = JSON.stringify(report);
        break;
      }
      case 'oc-dev-perf':
        if (message.idleMs) {
          void measureIdle(message.idleMs).then((idle) => {
            window.postMessage({ type: 'oc-dev-perf-ok', report: { idle } }, '*');
          });
        } else {
          window.postMessage({ type: 'oc-dev-perf-ok', report: perfReport() }, '*');
        }
        break;
      case 'oc-dev-reload':
        void browser.runtime.sendMessage({ type: 'oc-dev-reload' });
        break;
      case 'oc-dev-lose-extension':
        ctx.notifyInvalidated();
        break;
      default:
        break;
    }
  });
}
