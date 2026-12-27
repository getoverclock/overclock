/**
 * Background side of the live verdict: the toolbar icon with its badge and the system notification. Both follow the shared live
 * state in `storage.local`, which the polling tab writes, so each verdict is handled once however many tabs are open.
 */
import { browser } from 'wxt/browser';

import { readAvailability } from '@/core/availability/availability';
import { logError } from '@/core/features/error-log';
import {
  type LiveState,
  type LiveSubmission,
  liveSubmissionLink,
  submissionsOfAccount,
} from '@/platforms/codeforces/live-submissions';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { getSettings, onSettingsChanged } from '@/settings/settings';

import {
  BADGE_RESULT_MS,
  badgeFor,
  type BadgeResult,
  newlyJudged,
  PAUSED_BADGE,
  shouldNotifyVerdict,
  SIGNAL_COLORS,
  type TabAttention,
  verdictNotificationTitle,
} from './verdict-signals';

const BADGE_MEMORY_KEY = 'verdictBadge';
const NOTIFICATION_TARGETS_KEY = 'verdictNotifications';
const CLEAR_ALARM = 'oc-verdict-badge-clear';
const ATTENTION_TIMEOUT_MS = 600;
const ICON = { 16: '/icon/16.png', 24: '/icon/24.png', 32: '/icon/32.png' };
const PAUSED_ICON = { 16: '/icon/paused-16.png', 32: '/icon/paused-32.png' };

interface BadgeMemory {
  readonly result: BadgeResult | null;
  readonly seenAt: number;
}

/** Where a click on a notification leads: the tab that submitted, else the submission page. */
interface NotificationTarget {
  readonly inline?: string;
  readonly link: string;
}

async function readSession<T>(key: string, fallback: T): Promise<T> {
  const stored = await browser.storage.session.get<Record<string, T | undefined>>(key);
  return stored[key] ?? fallback;
}

async function readBadgeMemory(): Promise<BadgeMemory> {
  return readSession<BadgeMemory>(BADGE_MEMORY_KEY, { result: null, seenAt: 0 });
}

async function renderBadge(): Promise<void> {
  const [settings, memory, stored, { isStopped }] = await Promise.all([
    getSettings(),
    readBadgeMemory(),
    browser.storage.local.get<Record<string, LiveState | undefined>>(STORAGE_KEYS.liveVerdicts),
    readAvailability(),
  ]);
  const judging = submissionsOfAccount(stored[STORAGE_KEYS.liveVerdicts]).some((submission) => !submission.doneAt);
  const look = isStopped
    ? PAUSED_BADGE
    : settings.toolbarBadge
      ? badgeFor(judging, memory.result, memory.seenAt, Date.now())
      : null;
  await browser.action.setIcon({ path: isStopped ? PAUSED_ICON : ICON });
  await browser.action.setBadgeText({ text: look?.text ?? '' });
  if (!look) return;
  await browser.action.setBadgeBackgroundColor({ color: look.color });
  if ('setBadgeTextColor' in browser.action) await browser.action.setBadgeTextColor({ color: SIGNAL_COLORS.mark });
}

/** Asks the visible tab of every window whether the user looks at it. A tab that does not answer counts as not. */
async function codeforcesAttention(urls: readonly string[]): Promise<TabAttention[]> {
  const tabs = await browser.tabs.query({ url: [...urls], active: true });
  const away: TabAttention = { visible: false, focused: false };
  return Promise.all(
    tabs.map((tab) =>
      tab.id === undefined
        ? Promise.resolve(away)
        : Promise.race([
            browser.tabs
              .sendMessage<{ type: string }, TabAttention | undefined>(tab.id, { type: 'oc-attention' })
              .then((answer) => answer ?? away)
              .catch(() => away),
            new Promise<TabAttention>((resolve) =>
              setTimeout(() => {
                resolve(away);
              }, ATTENTION_TIMEOUT_MS),
            ),
          ]),
    ),
  );
}

function notificationMessage(submission: LiveSubmission): string {
  const parts = [
    submission.name && submission.name !== submission.key ? submission.name : '',
    submission.ms === undefined ? '' : `${String(submission.ms)} ms`,
    submission.kb === undefined ? '' : `${String(submission.kb)} KB`,
  ];
  return parts.filter(Boolean).join(' · ') || 'Codeforces';
}

async function notifyVerdict(submission: LiveSubmission, urls: readonly string[]): Promise<void> {
  if (!('notifications' in browser) || !(await getSettings()).verdictNotifications) return;
  if (!shouldNotifyVerdict(await codeforcesAttention(urls))) return;
  const id = `oc-verdict:${String(submission.id)}`;
  const targets = await readSession<Record<string, NotificationTarget>>(NOTIFICATION_TARGETS_KEY, {});
  targets[id] = { inline: submission.inline, link: liveSubmissionLink(submission) };
  await browser.storage.session.set({ [NOTIFICATION_TARGETS_KEY]: targets });
  await browser.notifications.create(id, {
    type: 'basic',
    iconUrl: browser.runtime.getURL('/icon/128.png'),
    title: verdictNotificationTitle(submission),
    message: notificationMessage(submission),
  });
}

async function openNotificationTarget(notificationId: string, urls: readonly string[]): Promise<void> {
  const targets = await readSession<Record<string, NotificationTarget>>(NOTIFICATION_TARGETS_KEY, {});
  const target = targets[notificationId];
  void browser.notifications.clear(notificationId);
  if (!target) return;
  const tabs = await browser.tabs.query({ url: [...urls] });
  const submitter = target.inline
    ? tabs.find((tab) => !!tab.url && new URL(tab.url).pathname === target.inline)
    : undefined;
  if (submitter?.id !== undefined) {
    await browser.tabs.update(submitter.id, { active: true });
    await browser.windows.update(submitter.windowId, { focused: true });
    return;
  }
  const opened = await browser.tabs.create({ url: `https://codeforces.com${target.link}` });
  await browser.windows.update(opened.windowId, { focused: true });
}

const logVerdictSignalFailure = (error: unknown): void => {
  logError('live-verdict', error);
};

/** Starts the badge and the notifications. `urls` are the Codeforces tab patterns. */
export function startVerdictSignals(urls: readonly string[]): void {
  let notificationsWatched = false;
  const watchNotificationClicks = (): void => {
    if (notificationsWatched || !('notifications' in browser)) return;
    notificationsWatched = true;
    browser.notifications.onClicked.addListener((notificationId) => {
      if (notificationId.startsWith('oc-verdict:')) {
        openNotificationTarget(notificationId, urls).catch(logVerdictSignalFailure);
      }
    });
  };
  watchNotificationClicks();
  browser.permissions.onAdded.addListener(watchNotificationClicks);

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes[STORAGE_KEYS.pause] || changes[STORAGE_KEYS.remoteFlags]))
      renderBadge().catch(logVerdictSignalFailure);
    const change = changes[STORAGE_KEYS.liveVerdicts];
    if (area !== 'local' || !change) return;
    const judged = newlyJudged(change.oldValue as LiveState | undefined, change.newValue as LiveState | undefined);
    (async () => {
      const latest = judged.toSorted((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))[0];
      if (latest?.doneAt) {
        const memory = await readBadgeMemory();
        const { id, verdict, doneAt, testset } = latest;
        const result: BadgeResult = { id: String(id), verdict, doneAt, testset };
        await browser.storage.session.set({ [BADGE_MEMORY_KEY]: { ...memory, result } });
        await browser.alarms.create(CLEAR_ALARM, { when: latest.doneAt + BADGE_RESULT_MS });
      }
      await renderBadge();
      for (const submission of judged) await notifyVerdict(submission, urls);
    })().catch(logVerdictSignalFailure);
  });
  browser.runtime.onMessage.addListener((message: { type?: string } | null) => {
    if (message?.type !== 'oc-verdict-seen') return;
    readBadgeMemory()
      .then(async (memory) => {
        await browser.storage.session.set({ [BADGE_MEMORY_KEY]: { ...memory, seenAt: Date.now() } });
        await renderBadge();
      })
      .catch(logVerdictSignalFailure);
  });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === CLEAR_ALARM) renderBadge().catch(logVerdictSignalFailure);
  });
  onSettingsChanged(() => {
    renderBadge().catch(logVerdictSignalFailure);
  });
  renderBadge().catch(logVerdictSignalFailure);
}
