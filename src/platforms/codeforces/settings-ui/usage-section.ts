import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { playSound } from '@/core/sound/sound-player';
import { deleteKeptComments } from '@/platforms/codeforces/kept-comments';
import { currentHandle } from '@/platforms/codeforces/session';
import type { Settings } from '@/settings/settings';
import { consentMode, isSwitchedOn } from '@/telemetry/consent';
import { type DeleteResult, readUsageView, tellUsage } from '@/telemetry/messages';
import { COUNTS_ROW, DELETE_ROW, handleCard, handleRowHint, SHARE_WITH_HANDLE, VIEW_ROW } from '@/telemetry/texts';

import { settingsSection, switchRow } from './settings-sections';
import { usageAnswers, usageText } from './usage-parts';
import { usageView } from './usage-view';

/** "Delete my data" also deletes the comments that were not posted, which only this computer holds. */
const DELETE_HINT = `${DELETE_ROW.hint} Also deletes your unposted comments on this computer.`;
const COMMENTS_DELETED = 'Your unposted comments are deleted from this computer.';
const COMMENTS_NOT_DELETED =
  'Your unposted comments could not be deleted. Use Delete all beside Unposted comments, under Storage.';

/** One row with a text and a button. */
const buttonRow = (label: string, hint: string, button: HTMLElement): HTMLElement =>
  el('div', { class: 'oc-settings__row oc-settings__row--data' }, [
    el('span', {}, [el('span', { class: 'oc-settings__text' }, label), el('small', {}, hint)]),
    button,
  ]);

/**
 * The Usage counts section: the switch for the anonymous counts, the exact data on request, "Delete my data" for a browser
 * that shared with a handle, and the switch for that sharing while `HANDLE_QUESTION_ON` is true.
 */
export function usageSection(settings: Settings, save: (patch: Partial<Settings>) => Promise<void>): HTMLElement {
  let usage = settings.usageCounts;
  const overTime = el('div', { class: 'oc-usage-over-time' });
  const details = el('div', { id: 'oc-usage-details', hidden: true });
  const showButton = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--sm',
      'aria-expanded': 'false',
      'aria-controls': details.id,
      onclick: byUser(() => {
        void showDetails(showButton.getAttribute('aria-expanded') !== 'true');
      }),
    },
    'Show',
  );

  async function showDetails(open: boolean): Promise<void> {
    if (open) details.replaceChildren(await usageView({ usage }));
    details.hidden = !open;
    showButton.textContent = open ? 'Hide' : 'Show';
    showButton.setAttribute('aria-expanded', String(open));
  }

  async function redraw(): Promise<void> {
    await drawOverTime();
    if (!details.hidden) await showDetails(true);
  }

  const setUsage = async (on: boolean): Promise<void> => {
    usage = on ? 'on' : 'off';
    playSound(on ? 'toggle-on' : 'toggle-off');
    await save({ usageCounts: usage });
    await redraw();
  };

  // The popup has no page to read the handle from: there the switch can only turn off, for every handle.
  const setOverTime = async (on: boolean, handle: string): Promise<void> => {
    playSound(on ? 'toggle-on' : 'toggle-off');
    await tellUsage({ type: 'oc-usage-over-time', on, handle });
    await redraw();
  };

  /** Asks what the card asks. Until the yes the switch stays off. */
  async function askForHandle(handle: string): Promise<void> {
    await drawOverTime();
    const { title, text, link, no, yes } = handleCard(handle);
    const preview = el('div', { class: 'oc-usage-preview', id: 'oc-usage-preview', hidden: true });
    const showPreview = async (open: boolean): Promise<void> => {
      if (open) preview.replaceChildren(await usageView({ usage, previewHandle: handle }));
      preview.hidden = !open;
      linkButton.setAttribute('aria-expanded', String(open));
    };
    const linkButton = el(
      'button',
      {
        type: 'button',
        class: 'oc-usage-link',
        'aria-expanded': 'false',
        'aria-controls': preview.id,
        onclick: byUser(() => void showPreview(linkButton.getAttribute('aria-expanded') !== 'true')),
      },
      link,
    );
    const question = el('div', { class: 'oc-usage-question', role: 'group', 'aria-label': title, tabindex: '-1' }, [
      ...text.map((line) => usageText(line)),
      linkButton,
      preview,
      usageAnswers(
        [
          { label: no, choose: () => void setOverTime(false, handle) },
          { label: yes, choose: () => void setOverTime(true, handle) },
        ],
        true,
      ),
    ]);
    overTime.firstElementChild?.after(question);
    question.focus({ preventScroll: true });
    question.scrollIntoView({ block: 'nearest' });
  }

  async function deleteData(): Promise<void> {
    const [comments, result] = await Promise.all([
      deleteKeptComments().then(
        () => COMMENTS_DELETED,
        () => COMMENTS_NOT_DELETED,
      ),
      tellUsage({ type: 'oc-usage-delete' }) as Promise<DeleteResult>,
    ]);
    await redraw();
    overTime.append(el('p', { class: 'oc-usage-status', role: 'status' }, `${DELETE_ROW[result]} ${comments}`));
  }

  async function drawOverTime(): Promise<void> {
    const view = await readUsageView();
    if (!view) return;
    const { people } = view.overTime;
    const handle = currentHandle();
    const sharing = people.filter(({ on }) => on).map((person) => person.handle);
    const isOn = handle ? sharing.includes(handle) : sharing.length > 0;
    const countsOn = isSwitchedOn(usage, consentMode());
    const onToggle = (on: boolean): void => void (on ? askForHandle(handle) : setOverTime(false, handle));
    const deleteButton = el(
      'button',
      {
        type: 'button',
        class: 'oc-button oc-button--sm',
        'aria-label': DELETE_ROW.label,
        onclick: byUser(() => {
          void deleteData();
        }),
      },
      'Delete',
    );
    overTime.replaceChildren(
      ...(import.meta.env.OC_HANDLE_QUESTION
        ? [
            switchRow(
              SHARE_WITH_HANDLE,
              handleRowHint({ handle, sharing, countsOn }),
              isOn,
              onToggle,
              !countsOn || (!handle && !isOn),
            ),
          ]
        : []),
      ...(people.length > 0 ? [buttonRow(DELETE_ROW.label, DELETE_HINT, deleteButton)] : []),
    );
  }

  void drawOverTime();
  return settingsSection(
    'Usage counts',
    switchRow(COUNTS_ROW.label, COUNTS_ROW.hint, isSwitchedOn(usage, consentMode()), (on) => void setUsage(on)),
    overTime,
    buttonRow(VIEW_ROW.label, VIEW_ROW.hint, showButton),
    details,
  );
}
