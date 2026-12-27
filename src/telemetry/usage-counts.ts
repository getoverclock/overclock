/**
 * The service worker side of the usage counts: it alone writes the stored state, decides when the daily ping leaves
 * and sends it. `docs/telemetry.md` describes the whole flow.
 */
import { browser } from 'wxt/browser';

import { onLoggedError } from '@/core/features/error-log';
import { updateStoredValue } from '@/core/storage/stored-value';
import { getSettings, onSettingsChanged } from '@/settings/settings';

import { consentMode, isSwitchedOn, mayCount, maySend } from './consent';
import { isCounterName } from './counters';
import { utcDay } from './days';
import { addErrors, type ErrorReport, errorReport } from './error-report';
import type { DeleteResult, UsageMessage, UsageView } from './messages';
import {
  afterDeletes,
  afterDelivery,
  agreed,
  askedToDelete,
  cardShown,
  CONSENT_VERSION,
  declined,
  type HandleAnswer,
  isSharing,
} from './over-time';
import { buildPing, buildPopupReport, type Ping, type PingFacts } from './ping';
import { retryAfterMs } from './retry-after';
import { sendingServer } from './server';
import {
  addCounts,
  afterPopupSent,
  afterSent,
  afterTurnedOff,
  earliestSend,
  isPingDue,
  isPopupReportDue,
  nextPingAt,
  nextPopupReportAt,
  type PageFacts,
  popupCountsFor,
  readState,
  startQuietDay,
  TELEMETRY_KEY,
  type TelemetryState,
  triesOn,
  withoutOwner,
} from './state';

const SEND_ALARM = 'telemetry-send';
const SEND_DELAY_MINUTES = 1;
const RETRY_DELAY_MINUTES = 60;
const MINUTE_MS = 60_000;
/** The report about use of the popup has its own alarm, far from the one of the ping. */
const POPUP_ALARM = 'telemetry-popup';
/** Neither of the two leaves within this time of the other: next to each other they would look like one browser. */
const POPUP_GAP_MS = 10 * MINUTE_MS;
const POPUP_SPREAD_MS = 4 * 60 * MINUTE_MS;
const DELETE_ALARM = 'telemetry-delete';
const DELETE_RETRY_MINUTES = 24 * 60;
/** Stands for the random id in a preview, before the person agreed. */
const PREVIEW_ID = '00000000-0000-4000-8000-000000000000';
const SEND_TIMEOUT_MS = 20_000;

const today = (): string => utcDay(new Date());

async function loadState(): Promise<TelemetryState> {
  const stored = await browser.storage.local.get<Record<string, Partial<TelemetryState> | undefined>>(TELEMETRY_KEY);
  return readState(stored[TELEMETRY_KEY], today());
}

function changeState(change: (state: TelemetryState) => TelemetryState): Promise<TelemetryState> {
  return updateStoredValue<TelemetryState>(TELEMETRY_KEY, (stored) => change(readState(stored, today())));
}

async function pingFacts(): Promise<PingFacts> {
  const [settings, notificationsAllowed] = await Promise.all([
    getSettings(),
    browser.permissions.contains({ permissions: ['notifications'] }).catch(() => false),
  ]);
  return {
    settings,
    extensionVersion: browser.runtime.getManifest().version,
    userAgent: navigator.userAgent,
    notificationsAllowed,
  };
}

/** The ping leaves a minute after the first activity of a day; later activity must not push it back. */
async function schedulePing(state: TelemetryState): Promise<void> {
  const { usageCounts } = await getSettings();
  if (!sendingServer() || !mayCount(usageCounts, consentMode(), state.noticeAt)) return;
  if (!isPingDue(state, today()) || (await browser.alarms.get(SEND_ALARM))) return;
  await browser.alarms.create(SEND_ALARM, { delayInMinutes: delayFor(state, SEND_DELAY_MINUTES) });
}

/**
 * At least `minutes`, and longer in the 24 hours after the notice, right after a popup report or when the server asked
 * for a longer wait.
 */
const delayFor = (state: TelemetryState, minutes: number): number =>
  Math.max(
    minutes,
    Math.ceil((Math.max(earliestSend(state), state.popupTriedAt + POPUP_GAP_MS) - Date.now()) / MINUTE_MS),
  );

/** Sets the alarm of the popup report to a random time, so that it does not follow the ping of the same browser. */
async function schedulePopupReport(state: TelemetryState, from = Date.now() + MINUTE_MS): Promise<void> {
  const at = nextPopupReportAt(state, Date.now());
  if (at === null || !sendingServer() || (await browser.alarms.get(POPUP_ALARM))) return;
  await browser.alarms.create(POPUP_ALARM, { when: Math.max(at, from) + Math.random() * POPUP_SPREAD_MS });
}

/** Whether the ping has just left or is about to. */
async function isPingNear({ lastPayload }: TelemetryState): Promise<boolean> {
  const alarm = await browser.alarms.get(SEND_ALARM);
  return (
    Date.now() - (lastPayload?.at ?? 0) < POPUP_GAP_MS ||
    (alarm !== undefined && alarm.scheduledTime - Date.now() < POPUP_GAP_MS)
  );
}

/** Sends the use of the popup that waits, without a number. Kept until a 2xx answer, by the same rule as the ping. */
export async function sendPopupReport(): Promise<void> {
  const day = today();
  const [state, { settings, extensionVersion }] = await Promise.all([loadState(), pingFacts()]);
  if (!sendingServer() || !mayCount(settings.usageCounts, consentMode(), state.noticeAt)) return;
  if (
    !isPopupReportDue(state, day) ||
    !maySend(settings.usageCounts, consentMode(), state.noticeAt, Date.now()) ||
    state.retryAt > Date.now() ||
    (await isPingNear(state))
  ) {
    await schedulePopupReport(state, Date.now() + POPUP_GAP_MS);
    return;
  }
  let body = '';
  // Read inside the change, as in `sendPing`: "Delete my data" may have removed the counts.
  await changeState((current) => {
    const counts = popupCountsFor(current, day);
    if (!counts) return current;
    body = JSON.stringify(buildPopupReport(counts, extensionVersion));
    return {
      ...current,
      popupTriedAt: Date.now(),
      popupTries: { day, count: triesOn(current.popupTries, day) + 1 },
    };
  });
  if (!body) return;
  const { ok, waitMs } = await post('/v1/ping', body);
  const next = await changeState((current) =>
    ok ? afterPopupSent(current, day) : { ...current, retryAt: waitMs > 0 ? Date.now() + waitMs : current.retryAt },
  );
  await schedulePopupReport(next, Date.now() + RETRY_DELAY_MINUTES * MINUTE_MS);
}

interface Answer {
  /** Only a 2xx answer means that the server took the request. */
  readonly ok: boolean;
  /** How long the server asked to wait, in ms. */
  readonly waitMs: number;
}

/** Sends `body` with nothing but the body: no cookie, no referrer, plain text so that no preflight is needed. */
async function post(path: string, body: string): Promise<Answer> {
  try {
    const answer = await fetch(`${sendingServer()}${path}`, {
      method: 'POST',
      body,
      headers: { 'content-type': 'text/plain' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    return { ok: answer.ok, waitMs: answer.ok ? 0 : retryAfterMs(answer.headers.get('retry-after'), Date.now()) };
  } catch {
    return { ok: false, waitMs: 0 };
  }
}

let lastRequest: Promise<unknown> = Promise.resolve();

/** Runs requests one after the other, so a ping with an id never reaches the server after the delete of that id. */
function inTurn<T>(request: () => Promise<T>): Promise<T> {
  const next = lastRequest.then(request, request);
  lastRequest = next;
  return next;
}

/** Asks the server to delete every id that waits, and tries again a day later while one is left. */
async function sendDeletes(): Promise<DeleteResult> {
  const { overTime } = await loadState();
  const deleted: string[] = [];
  let waitMs = 0;
  for (const { id } of overTime.toDelete) {
    // Without a server no ping ever left, so there is nothing to delete there.
    const { ok, waitMs: asked } = sendingServer()
      ? await post('/v1/t2/delete', JSON.stringify({ id }))
      : { ok: true, waitMs: 0 };
    if (ok) deleted.push(id);
    waitMs = Math.max(waitMs, asked);
  }
  const left = await changeState((state) => ({ ...state, overTime: afterDeletes(state.overTime, deleted, today()) }));
  if (left.overTime.toDelete.length === 0) {
    await browser.alarms.clear(DELETE_ALARM);
    return 'deleted';
  }
  await browser.alarms.create(DELETE_ALARM, {
    delayInMinutes: Math.max(DELETE_RETRY_MINUTES, Math.ceil(waitMs / MINUTE_MS)),
  });
  return 'waiting';
}

async function deleteMyData(): Promise<DeleteResult> {
  // The server refuses a deleted id for 30 days, so this browser forgets it before the request. The last ping holds
  // the id and the handle too.
  await changeState((state) => ({
    ...state,
    days: [],
    popupDays: [],
    overTime: askedToDelete(state.overTime, today()),
    lastPayload: null,
  }));
  await browser.alarms.clear(POPUP_ALARM);
  return inTurn(sendDeletes);
}

async function setOverTime(on: boolean, handle: string): Promise<void> {
  if (on && !isSwitchedOn((await getSettings()).usageCounts, consentMode())) return;
  await changeState((state) => ({
    ...(on ? state : withoutOwner(state)),
    overTime: on ? agreed(state.overTime, handle) : declined(state.overTime, handle),
  }));
}

/** Sends today's ping if it is due and allowed at this moment; the alarm may ring on a later day or after a change. */
export async function sendPing(): Promise<void> {
  const day = today();
  const [state, facts] = await Promise.all([loadState(), pingFacts()]);
  if (!sendingServer() || !isPingDue(state, day)) return;
  const allowed = maySend(facts.settings.usageCounts, consentMode(), state.noticeAt, Date.now());
  if (!allowed || state.retryAt > Date.now()) {
    await schedulePing(state);
    return;
  }
  let ping: Ping | undefined;
  let body = '';
  // Built from the state inside the change: "Delete my data" may have removed the id since `state` was read.
  await changeState((current) => {
    ping = buildPing(current, day, facts);
    body = JSON.stringify(ping);
    return {
      ...current,
      lastPayload: { at: Date.now(), body, taken: false },
      tries: { day, count: triesOn(current.tries, day) + 1 },
    };
  });
  const { ok, waitMs } = await post('/v1/ping', body);
  if (ok) {
    await changeState((current) => ({
      ...afterSent(current, day, ping?.e ?? []),
      overTime: afterDelivery(current.overTime, ping ?? {}),
    }));
    return;
  }
  const failed = await changeState((current) => ({ ...current, retryAt: waitMs > 0 ? Date.now() + waitMs : 0 }));
  if (!isPingDue(failed, day)) return;
  await browser.alarms.create(SEND_ALARM, { delayInMinutes: delayFor(failed, RETRY_DELAY_MINUTES) });
}

/**
 * Whether counting is allowed now. A yes from another browser comes without a notice here, so the 24 hours in which
 * nothing leaves start at the first use after it.
 */
async function isCounting(): Promise<boolean> {
  const [{ usageCounts }, state] = await Promise.all([getSettings(), loadState()]);
  if (!mayCount(usageCounts, consentMode(), state.noticeAt)) return false;
  if (state.noticeAt === 0) await changeState((current) => startQuietDay(current, Date.now()));
  return true;
}

async function saveCounts({
  counts,
  errors,
  facts,
}: Extract<UsageMessage, { type: 'oc-usage-counts' }>): Promise<void> {
  if (!(await isCounting())) return;
  const known = Object.fromEntries(Object.entries(counts).filter(([name]) => isCounterName(name)));
  if (errors.length > 0) await saveErrors(errors);
  // An error alone makes no active day; it waits for the next ping.
  if (Object.keys(known).length > 0) {
    const next = await changeState((state) => addCounts(state, today(), known, facts));
    await schedulePing(next);
    await schedulePopupReport(next);
  }
}

/** Makes today an active day, with or without a counted use. */
async function saveActiveDay(facts: PageFacts): Promise<void> {
  if (!(await isCounting())) return;
  await schedulePing(await changeState((state) => addCounts(state, today(), {}, facts)));
}

async function saveErrors(errors: readonly ErrorReport[]): Promise<void> {
  if (!(await isCounting())) return;
  await changeState((state) => ({ ...state, errors: addErrors(state.errors, errors) }));
}

async function forgetCounts(): Promise<void> {
  await Promise.all([browser.alarms.clear(SEND_ALARM), browser.alarms.clear(POPUP_ALARM)]);
  await changeState(afterTurnedOff);
}

/** The state as it would be when `handle` had said yes before its first count. */
function previewState(state: TelemetryState, handle: string): TelemetryState {
  const person: HandleAnswer = {
    handle,
    answer: 'yes',
    version: CONSENT_VERSION,
    id: PREVIEW_ID,
    delivered: false,
    cardDays: [],
  };
  return {
    ...state,
    days: state.days.map((entry) => ({ ...entry, by: handle })),
    overTime: { ...state.overTime, people: [person], signedIn: handle },
  };
}

async function usageView(previewHandle?: string): Promise<UsageView> {
  const [stored, facts] = await Promise.all([loadState(), pingFacts()]);
  const state = previewHandle ? previewState(stored, previewHandle) : stored;
  const at = nextPingAt(state, Date.now());
  const popupAt = nextPopupReportAt(state, Date.now());
  const popupDay = utcDay(new Date(popupAt ?? 0));
  const popupCounts = popupAt === null ? undefined : popupCountsFor(state, popupDay);
  const usage = facts.settings.usageCounts;
  const mode = consentMode();
  const server = sendingServer();
  return {
    usage,
    mode,
    told: state.noticeAt > 0,
    next: { at, body: JSON.stringify(buildPing(state, utcDay(new Date(at)), facts)) },
    last: state.lastPayload,
    popup: popupCounts ? JSON.stringify(buildPopupReport(popupCounts, facts.extensionVersion)) : '',
    overTime: {
      people: state.overTime.people
        .filter((person) => person.id !== '')
        .map((person) => ({
          handle: person.handle,
          id: person.id,
          on: isSharing(person) && isSwitchedOn(usage, mode),
        })),
      pastIds: state.overTime.pastIds,
      deleting: state.overTime.toDelete.length > 0,
    },
    server: server ? new URL(server).host : '',
  };
}

/** The ask card starts no clock: it told nobody that counts are on. The clock starts at the yes. */
function noticeShown(state: TelemetryState): TelemetryState {
  const next = consentMode() === 'notice' ? startQuietDay(state, Date.now()) : state;
  return next.noticeDays.at(-1) === today() ? next : { ...next, noticeDays: [...next.noticeDays, today()] };
}

function answer(message: UsageMessage): Promise<unknown> {
  switch (message.type) {
    case 'oc-usage-counts':
      return saveCounts(message);
    case 'oc-usage-active-day':
      return saveActiveDay(message.facts);
    case 'oc-usage-notice-shown':
      return changeState(noticeShown);
    case 'oc-usage-view':
      return usageView(message.previewHandle);
    case 'oc-usage-card-shown':
      return changeState((state) => ({ ...state, overTime: cardShown(state.overTime, message.handle, today()) }));
    case 'oc-usage-over-time':
      return setOverTime(message.on, message.handle);
    case 'oc-usage-delete':
      return deleteMyData();
  }
}

const logFailure = (error: unknown): void => {
  console.error('[Overclock] usage counts failed', error);
};

/** Notes the failures of Overclock's code in the service worker. */
function listenForErrors(): void {
  const packageUrl = browser.runtime.getURL('/' as never);
  const note = (source: string, error: unknown): void => {
    const report = errorReport(source, error, packageUrl);
    if (report) saveErrors([report]).catch(logFailure);
  };
  onLoggedError(note);
  self.addEventListener('error', (event) => {
    note('background', event.error);
  });
  self.addEventListener('unhandledrejection', (event) => {
    note('background', event.reason);
  });
}

/** Starts the usage counts in the service worker. */
export function startUsageCounts(): void {
  listenForErrors();
  // Saves the install day once, for the install week of the ping.
  browser.runtime.onInstalled.addListener(() => {
    changeState((state) => state).catch(logFailure);
  });
  browser.runtime.onMessage.addListener(
    (message: { readonly type?: string } | null, _sender, respond: (value: unknown) => void) => {
      if (!message?.type?.startsWith('oc-usage-')) return undefined;
      answer(message as UsageMessage).then(respond, (error: unknown) => {
        logFailure(error);
        respond(undefined);
      });
      return true;
    },
  );
  browser.alarms.onAlarm.addListener(({ name }) => {
    if (name === SEND_ALARM) inTurn(sendPing).catch(logFailure);
    if (name === POPUP_ALARM) inTurn(sendPopupReport).catch(logFailure);
    if (name === DELETE_ALARM) inTurn(sendDeletes).catch(logFailure);
  });
  // Chrome may lose an alarm when it restarts, and a promised deletion must not wait on that.
  browser.runtime.onStartup.addListener(() => {
    loadState()
      .then(async (state) => {
        await schedulePopupReport(state);
        if (state.overTime.toDelete.length > 0) await inTurn(sendDeletes);
      })
      .catch(logFailure);
  });
  onSettingsChanged(({ usageCounts }) => {
    // Starts the clock from the change itself: `getSettings` may still hold the old value here.
    if (usageCounts === 'on') changeState((state) => startQuietDay(state, Date.now())).catch(logFailure);
    if (usageCounts !== 'off') return;
    loadState()
      .then(({ noticeAt, days, popupDays, errors, overTime }) =>
        noticeAt > 0 ||
        days.length > 0 ||
        popupDays.length > 0 ||
        errors.length > 0 ||
        overTime.people.some(({ answer }) => answer === 'yes')
          ? forgetCounts()
          : undefined,
      )
      .catch(logFailure);
  });
}
