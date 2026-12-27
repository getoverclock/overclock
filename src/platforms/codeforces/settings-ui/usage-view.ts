import { el } from '@/core/dom/create-element';
import { currentHandle } from '@/platforms/codeforces/session';
import { readUsageView, type UsageView } from '@/telemetry/messages';
import {
  HIDDEN_NOTE,
  lastReportText,
  leavesText,
  NEXT_REPORT,
  otherHandles,
  POPUP_NOTE,
  POPUP_REPORT,
  PREVIEW_INTRO,
  PREVIEW_REPORT,
  shortNamesText,
} from '@/telemetry/texts';

import { supportLinks } from '../support-links';

function statusText({ usage, mode, told }: UsageView): string {
  if (usage === 'off') return 'Off';
  if (usage === 'on') return 'On';
  if (mode === 'ask') return 'Waiting for your answer';
  return told ? 'On, until you turn it off' : 'Not started yet';
}

function nextReportText({ usage, mode, told, next, server }: UsageView, preview: boolean): string {
  if (import.meta.env.OC_HANDLE_QUESTION && preview) return PREVIEW_REPORT;
  if (usage === 'off') return NEXT_REPORT.off;
  if (!server) return NEXT_REPORT.noServer;
  if (usage === 'unset' && mode === 'ask') return NEXT_REPORT.ask;
  if (usage === 'unset' && !told) return NEXT_REPORT.notTold;
  return `${leavesText(next.at, Date.now())} It holds your counts up to the day before:`;
}

const bodyBlock = (report: object): HTMLElement =>
  el('pre', { class: 'oc-usage-view__body' }, JSON.stringify(report, null, 2));

/**
 * The exact body, and one line that says what its short names mean. Several people may use one browser, so a report
 * with another number than `ownId` hides the number and the handle.
 */
function reportBlock(body: string, ownId: string): HTMLElement[] {
  const report = JSON.parse(body) as Record<string, unknown>;
  const isHidden = 'id' in report && report.id !== ownId;
  const shown = isHidden ? { ...report, id: '(hidden)', ...('h' in report ? { h: '(hidden)' } : {}) } : report;
  return [
    bodyBlock(shown),
    ...(isHidden ? [el('p', { class: 'oc-usage-view__names' }, HIDDEN_NOTE)] : []),
    el('p', { class: 'oc-usage-view__names' }, shortNamesText(report)),
  ];
}

function row(term: string, ...content: (HTMLElement | string)[]): HTMLElement {
  return el('div', { class: 'oc-usage-view__row' }, [el('dt', {}, term), el('dd', {}, content)]);
}

/** Whether this browser holds a number of an earlier yes, which "Delete my data" still needs. */
const hasSharedBefore = ({ people, pastIds, deleting }: UsageView['overTime']): boolean =>
  people.length > 0 || pastIds.length > 0 || deleting;

/** Names only the handle that is signed in here. Of every other one it says that it exists, not who it is. */
function handlesRow({ people, pastIds, deleting }: UsageView['overTime'], signedIn: string): HTMLElement {
  const lines = people
    .filter(({ handle }) => handle === signedIn)
    .map(({ handle, id, on }) => el('p', {}, `${on ? 'On' : 'Off'} for ${handle}. Number: ${id}`));
  for (const state of [true, false]) {
    const count = people.filter(({ handle, on }) => handle !== signedIn && on === state).length;
    if (count > 0) lines.push(el('p', {}, `${state ? 'On' : 'Off'} for ${otherHandles(count, signedIn)}.`));
  }
  if (pastIds.length > 0) {
    lines.push(el('p', {}, `Numbers of earlier yeses, kept only for a deletion: ${String(pastIds.length)}`));
  }
  if (deleting) lines.push(el('p', {}, 'The server has not confirmed the deletion yet.'));
  return row('Usage with your handle', ...(people.some(({ on }) => on) ? [] : ['Off']), ...lines);
}

/** Draws the data. Everything shown comes from the service worker, which builds it as it builds the request. */
function drawUsageView(view: UsageView, preview: boolean): HTMLElement {
  const { last, next } = view;
  const signedIn = currentHandle();
  const { privacy } = supportLinks();
  const ownId = view.overTime.people.find(({ handle }) => handle === signedIn)?.id ?? '';
  // The preview holds the handle that is being asked and no real number.
  const nextId = preview ? (JSON.parse(next.body) as { id?: string }).id : ownId;
  return el('div', { class: 'oc-usage-view' }, [
    ...(import.meta.env.OC_HANDLE_QUESTION && preview
      ? PREVIEW_INTRO.map((line) => el('p', { class: 'oc-usage-view__intro' }, line))
      : []),
    el('dl', {}, [
      row('Status', statusText(view)),
      row('Next daily report', el('p', {}, nextReportText(view, preview)), ...reportBlock(next.body, nextId ?? '')),
      row(
        'Last daily report',
        ...(last
          ? [el('p', {}, lastReportText(last.at, last.taken, Date.now())), ...reportBlock(last.body, ownId)]
          : ['None yet']),
      ),
      ...(import.meta.env.OC_HANDLE_QUESTION || view.popup
        ? [
            row(
              'Use of the popup',
              ...(import.meta.env.OC_HANDLE_QUESTION ? [el('p', {}, POPUP_NOTE)] : []),
              ...(view.popup ? [el('p', {}, POPUP_REPORT), bodyBlock(JSON.parse(view.popup) as object)] : []),
            ),
          ]
        : []),
      ...(!preview && (import.meta.env.OC_HANDLE_QUESTION || hasSharedBefore(view.overTime))
        ? [handlesRow(view.overTime, signedIn)]
        : []),
      row('Server', view.server || 'None'),
    ]),
    ...(privacy
      ? [
          el(
            'a',
            { class: 'oc-usage-link', href: privacy, target: '_blank', rel: 'noreferrer' },
            'Read the privacy policy',
          ),
        ]
      : []),
  ]);
}

/** "See what Overclock sends": the status, the exact next daily report, the last one and the server. */
export async function usageView({
  usage,
  previewHandle,
}: {
  readonly usage?: UsageView['usage'];
  readonly previewHandle?: string;
}): Promise<HTMLElement> {
  const view = await readUsageView(previewHandle);
  if (!view) {
    return el('div', { class: 'oc-usage-view' }, 'Overclock could not read this now. Reload the page and try again.');
  }
  return drawUsageView(usage ? { ...view, usage } : view, previewHandle !== undefined);
}
