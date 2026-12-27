import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';

import { comesWith, detailOf, packContents, type PacksSummary, pressOf, summarize } from './pack-words';
import {
  downloadedPacks,
  OFFER_CLOSED_KEY,
  onPackStatesChanged,
  type PackFacts,
  type PackId,
  PACKS_MESSAGE,
  type PacksRequest,
  type PackStates,
  readPackStates,
} from './picture-packs';

type Draw = (states: PackStates) => void;

/** Every control on this page, and whether it was on the page before: one that left it is forgotten. */
const controls = new Map<HTMLElement, { readonly draw: Draw; wasOnPage: boolean }>();
let latest: PackStates | null = null;

function drawAll(states: PackStates): void {
  latest = states;
  for (const [element, control] of controls) {
    if (element.isConnected) control.wasOnPage = true;
    else if (control.wasOnPage) {
      controls.delete(element);
      continue;
    }
    control.draw(states);
  }
}

function follow(element: HTMLElement, draw: Draw): void {
  if (controls.size === 0 && latest === null) {
    onPackStatesChanged(drawAll);
    void readPackStates().then(drawAll);
  }
  controls.set(element, { draw, wasOnPage: false });
  if (latest) draw(latest);
}

const isSavingData = (): boolean =>
  (navigator as { readonly connection?: { readonly saveData?: boolean } }).connection?.saveData === true;

function send(act: PacksRequest['act'], packs: Partial<Record<PackId, PackFacts>>): void {
  const request: PacksRequest = { type: PACKS_MESSAGE, act, packs: Object.keys(packs) as PackId[] };
  // The answer is the new state, which every page hears.
  void browser.runtime.sendMessage(request).catch(() => undefined);
}

interface ControlOptions {
  readonly title: string;
  /** Words before the title, which a narrow window leaves to screen readers. */
  readonly lead?: string;
  /** The line under the title before the first press, in place of the usual one. */
  readonly offer?: string;
  readonly packs: Partial<Record<PackId, PackFacts>>;
  readonly className: string;
  /** With a button that deletes the pictures. */
  readonly removes?: boolean;
  readonly onDraw?: (element: HTMLElement, summary: PacksSummary, states: PackStates) => void;
}

/** The title, the state, the progress and the button of some packs. It changes in place, so the button keeps the focus. */
function packControl({ title, lead, offer, packs, className, removes = false, onDraw }: ControlOptions): HTMLElement {
  const detail = el('small', { role: 'status' });
  const bar = el('progress', { 'aria-label': title, hidden: true });
  let summary: PacksSummary | null = null;
  const main = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--sm oc-button--primary',
      'data-oc-packs-press': '',
      onclick: byUser(() => {
        const press = summary && pressOf(summary);
        if (press) send(press.act, packs);
      }),
    },
    'Download',
  );
  const remove = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--sm',
      hidden: true,
      onclick: byUser(() => {
        send('remove', packs);
        main.focus();
      }),
    },
    'Remove',
  );
  const element = el('div', { class: `oc-picture-packs ${className}` }, [
    el('span', { class: 'oc-picture-packs__text' }, [
      el('span', { class: 'oc-picture-packs__title' }, [
        lead ? el('span', { class: 'oc-picture-packs__lead' }, `${lead} `) : null,
        title,
      ]),
      detail,
      bar,
    ]),
    el('span', { class: 'oc-settings__actions' }, [main, removes ? remove : null]),
  ]);
  follow(element, (states) => {
    summary = summarize(packs, states);
    const { status, received, bytes, canRemove } = summary;
    const press = pressOf(summary);
    element.dataset.ocStatus = status;
    // A screen reader hears that it started, stopped or ended, not every step.
    detail.setAttribute('aria-live', status === 'loading' ? 'off' : 'polite');
    detail.textContent = (status === 'offer' ? offer : null) ?? detailOf(summary, isSavingData());
    bar.hidden = status !== 'loading' && status !== 'paused';
    bar.max = bytes;
    bar.value = received;
    if (press && main.textContent !== press.label) main.textContent = press.label;
    main.hidden = !press;
    main.classList.toggle('oc-button--primary', press?.act === 'download');
    remove.hidden = !canRemove || status === 'loading';
    onDraw?.(element, summary, states);
  });
  return element;
}

/**
 * The offer where a photo would stand: named by what the photo shows, closed for good by its cross, and away by itself
 * when the photos are there. With the browser set to save data it does not come by itself.
 */
export function pagePictureOffer(landmark: string): HTMLElement {
  const packs = downloadedPacks();
  const place = el('div', { class: 'oc-picture-offer', hidden: true });
  let isClosed = true;
  let isWanted = false;
  const update = (): void => {
    place.hidden = isClosed || !isWanted;
  };
  const card = packControl({
    lead: 'See the photo:',
    title: landmark,
    offer: comesWith(packs),
    packs,
    className: 'oc-picture-offer__card',
    onDraw: (_, { status }, states) => {
      isWanted = !states.places?.shown && !(status === 'offer' && isSavingData());
      update();
    },
  });
  card.append(
    el(
      'button',
      {
        type: 'button',
        class: 'oc-picture-offer__close',
        'aria-label': 'Close. The pictures stay in Customize Overclock.',
        title: 'Close. The pictures stay in Customize Overclock.',
        onclick: byUser(() => {
          isClosed = true;
          update();
          void browser.storage.local.set({ [OFFER_CLOSED_KEY]: true });
        }),
      },
      '\u00d7',
    ),
  );
  place.append(card);
  void browser.storage.local.get<Record<string, boolean | undefined>>(OFFER_CLOSED_KEY).then((stored) => {
    isClosed = stored[OFFER_CLOSED_KEY] === true;
    update();
  });
  return place;
}

const ROW_CLASS = 'oc-settings__row oc-settings__row--data';

/** One row a pack, for Customize Overclock and the settings of the popup. */
export function pictureRows(): HTMLElement[] {
  const packs = downloadedPacks();
  return (Object.keys(packs) as PackId[]).map((pack) => {
    const one = { [pack]: packs[pack] };
    const contents = packContents(one);
    return packControl({ title: contents, packs: one, className: ROW_CLASS, removes: true });
  });
}

/** One row for all packs, which leaves when they are here. */
export function pictureRow(className = ROW_CLASS): HTMLElement {
  const packs = downloadedPacks();
  return packControl({
    title: 'Get the photos and logos',
    packs,
    className,
    onDraw: (element, { status }) => {
      element.hidden = status === 'ready';
    },
  });
}
