import { type Browser, browser } from 'wxt/browser';

import { readAvailability } from '@/core/availability/availability';
import { PAUSE_HOURS, pauseEndTime, type PauseLength } from '@/core/availability/pause';
import { requestPause, sitePages } from '@/core/availability/pause-keeper';
import { el } from '@/core/dom/create-element';
import { BAR_ICONS } from '@/platforms/codeforces/ui/bar-parts';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

/** The tab behind the popup when Overclock runs on its site, else null. */
async function codeforcesTab(): Promise<Browser.tabs.Tab | null> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true, url: sitePages() });
  return tab ?? null;
}

/** The two places of the pause: `paused` at the top while Overclock does not run, `offer` at the foot while it does. */
export interface PausePlaces {
  readonly paused: HTMLElement;
  readonly offer: HTMLElement;
}

const stateRow = (title: string, hint: string, button?: HTMLElement): HTMLElement =>
  el('div', { class: 'oc-settings__row oc-popup__state', role: 'status' }, [
    el('span', {}, [el('span', { class: 'oc-settings__text' }, title), el('small', {}, hint)]),
    button ?? null,
  ]);

/** Draws until when Overclock is paused and the way back, or the quiet row that opens the two ways to pause. */
export async function drawPause({ paused, offer }: PausePlaces): Promise<void> {
  const [{ pause, isStopped }, tab] = await Promise.all([readAvailability(), codeforcesTab()]);
  const show = (place: HTMLElement, ...nodes: HTMLElement[]): void => {
    for (const each of [paused, offer]) {
      each.hidden = each !== place;
      each.replaceChildren(...(each === place ? nodes : []));
    }
  };
  if (isStopped && !pause) {
    // Only a new flags file ends this, so the section offers nothing to press.
    show(
      paused,
      stateRow(
        'Overclock is switched off for now',
        'It comes back by itself when a problem is fixed. Your notes and settings are safe.',
      ),
    );
    return;
  }

  const button = (label: string, purpose: string, length: PauseLength | null): HTMLElement =>
    el(
      'button',
      {
        class: `oc-button oc-button--sm${length ? '' : ' oc-button--primary'}`,
        type: 'button',
        'aria-label': `${purpose}${tab ? ' and reload this tab' : ''}`,
        onclick: () => {
          const place = length ? offer : paused;
          for (const each of place.querySelectorAll('button')) each.disabled = true;
          void requestPause(length, tab?.id ?? null)
            .catch(() => undefined)
            .then(() => drawPause({ paused, offer }))
            .then(() => (paused.hidden ? offer : paused).querySelector('button')?.focus());
        },
      },
      label,
    );

  if (pause) {
    show(
      paused,
      stateRow(
        pause.until === null ? 'Overclock is paused' : `Paused until ${pauseEndTime(pause.until)}`,
        tab ? 'Turning it on reloads this tab.' : 'Open Codeforces tabs change when you reload them.',
        button('Turn on', 'Turn Overclock on', null),
      ),
    );
    return;
  }
  const choices = el('div', { class: 'oc-popup__pauses', id: 'pause-choices', hidden: true }, [
    el(
      'small',
      {},
      tab ? 'Reloads this tab. Save what you typed there first.' : 'Open Codeforces tabs change when you reload them.',
    ),
    button(`For ${PAUSE_HOURS} hours`, `Pause Overclock for ${PAUSE_HOURS} hours`, 'hours'),
    button('Until I turn it on', 'Pause Overclock until I turn it on', 'open'),
  ]);
  const opener = el(
    'button',
    {
      class: 'oc-popup__pause-opener',
      type: 'button',
      'aria-expanded': 'false',
      'aria-controls': choices.id,
      onclick: () => {
        choices.hidden = !choices.hidden;
        opener.setAttribute('aria-expanded', String(!choices.hidden));
      },
    },
    ['Pause Overclock', lineIcon(BAR_ICONS.chevron, 14)],
  );
  show(offer, opener, choices);
}
