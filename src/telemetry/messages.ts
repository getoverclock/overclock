import { browser } from 'wxt/browser';

import type { ConsentMode, UsageCounts } from './consent';
import type { ErrorReport } from './error-report';
import type { Counts, PageFacts, TelemetryState } from './state';

/** What the pages and the popup ask of the service worker, which alone writes the stored state. */
export type UsageMessage =
  | {
      readonly type: 'oc-usage-counts';
      readonly counts: Counts;
      readonly errors: readonly ErrorReport[];
      readonly facts: PageFacts;
    }
  /** Overclock ran on a page today. Holds no count and no page. */
  | { readonly type: 'oc-usage-active-day'; readonly facts: PageFacts }
  | { readonly type: 'oc-usage-notice-shown' }
  /** `previewHandle` shows the ping as it would be after a yes of this handle. */
  | { readonly type: 'oc-usage-view'; readonly previewHandle?: string }
  | { readonly type: 'oc-usage-card-shown'; readonly handle: string }
  /** A yes needs the handle it is for. A no without one is for every handle of this browser. */
  | { readonly type: 'oc-usage-over-time'; readonly on: boolean; readonly handle: string }
  | { readonly type: 'oc-usage-delete' };

/** What came of "Delete my data": the server confirmed, or Overclock asks it again each day. */
export type DeleteResult = 'deleted' | 'waiting';

/** What "See what Overclock sends" shows. */
export interface UsageView {
  readonly usage: UsageCounts;
  readonly mode: ConsentMode;
  /** Whether the notice was shown, so that counting has started. */
  readonly told: boolean;
  /** The body of the next ping, made by the function that makes the request, and the earliest time it leaves. */
  readonly next: { readonly at: number; readonly body: string };
  readonly last: TelemetryState['lastPayload'];
  /** The body of the next report about use of the popup; empty when none waits. */
  readonly popup: string;
  /** Usage with a handle: every handle that shares or has data to delete. */
  readonly overTime: {
    readonly people: readonly { readonly handle: string; readonly id: string; readonly on: boolean }[];
    /** Numbers of earlier yeses, which only a deletion still names. */
    readonly pastIds: readonly string[];
    readonly deleting: boolean;
  };
  /** Host name of the server; empty in a build that sends nothing. */
  readonly server: string;
}

export function tellUsage(message: UsageMessage): Promise<unknown> {
  return browser.runtime.sendMessage<UsageMessage, unknown>(message);
}

/** The view's data, or null when the service worker does not answer. */
export async function readUsageView(previewHandle?: string): Promise<UsageView | null> {
  try {
    return (
      ((await tellUsage({ type: 'oc-usage-view', ...(previewHandle ? { previewHandle } : {}) })) as
        UsageView | undefined) ?? null
    );
  } catch {
    return null;
  }
}
