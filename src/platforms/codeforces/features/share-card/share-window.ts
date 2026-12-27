import { el } from '@/core/dom/create-element';
import { IS_MAC } from '@/core/dom/keyboard';
import { byUser, onUserToggle } from '@/core/dom/user-gesture';
import { cutButton } from '@/platforms/codeforces/promotion/crystal';
import type { Tone } from '@/platforms/codeforces/promotion/moment-ranks';
import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import { cardForClipboard, cardForDisk, type CardOrder, drawCard } from './card-drawing';
import { type CardPart, type Poster, type Shape, SHAPES } from './card-model';
import { fileAsCanvas } from './card-pictures';
import { logoOf, type PlaceId, placeOf, placesFor } from './places';
import { looksSoft } from './posters/drawing/photo';
import { savePicture } from './save-picture';
import type { ShareState } from './share-state';

const ICONS = {
  close: ['M18 6 6 18', 'm6 6 12 12'],
  down: ['m6 9 6 6 6-6'],
  on: ['m9 18 6-6-6-6'],
  back: ['m15 18-6-6 6-6'],
  tick: ['m5 12.5 4.5 4.5L19 7.5'],
  dots: ['M6 12h.01', 'M12 12h.01', 'M18 12h.01'],
  person: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M5 20c.6-3.6 3.4-5 7-5s6.4 1.4 7 5'],
  lock: ['M6 11h12v9H6z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3'],
} as const;

const SHAPE_NAMES: Readonly<Record<Shape, string>> = {
  post: 'Post',
  story: 'Story',
  wide: 'Wide',
  square: 'Square',
  tall: 'Tall',
};
const FIRST_SHAPES: readonly Shape[] = ['post', 'story', 'wide'];
const MORE_SHAPES = [
  ['square', '1:1'],
  ['tall', '3:4'],
] as const;

const PART_NAMES: Readonly<Record<CardPart, string>> = {
  photo: 'Photo',
  name: 'Name',
  handle: 'Handle',
  line: 'Announcement',
  rating: 'Rating',
  contest: 'Contest',
  place: 'Contest place',
  mark: 'Overclock mark',
};

const CARD_VIEW = 1100;
const POSTER_VIEW = 420;
const TOLD_MS = 2000;

export interface ShareWindowHost {
  readonly state: ShareState;
  readonly photo: { current: HTMLCanvasElement | null };
  /** Keeps what the person chose for the next rank. */
  readonly remember: () => void;
}

/** The share window: the card on the left, where to post it and what is on it on the right. Resolves when it closes. */
export function openShareWindow({ state, photo, remember }: ShareWindowHost): {
  readonly closed: Promise<void>;
  /** Draws again after something came from Codeforces. */
  readonly refresh: () => void;
  /** Says something in the line above the main button. */
  readonly tell: (words: string) => void;
} {
  const isDarkPage = document.documentElement.dataset.ocMode === 'dark';
  const { first, more } = placesFor(navigator.language);
  let said: string | null = null;
  let flash: string | null = null;
  let isBusy = false;

  const apply = (act: () => void): void => {
    act();
    said = null;
    remember();
    update();
    void drawCards();
  };
  const change = (act: () => void): ((event: Event) => void) =>
    byUser(() => {
      apply(act);
    });

  /* ---------- the card and the posters ---------- */
  const view = el('canvas', { class: 'oc-share__view', role: 'img' });
  const photoButton = el('button', { type: 'button', class: 'oc-button oc-button--sm oc-share__photo' });
  const otherPhoto = el(
    'button',
    { type: 'button', class: 'oc-button oc-button--ghost oc-button--sm', 'aria-label': 'Choose another photo' },
    'Change',
  );
  const smallNote = el('p', { class: 'oc-share__small-note' }, 'This photo is small. A larger one looks sharper.');
  const card = el('div', { class: 'oc-share__card' }, view);
  const minis = new Map<Poster, HTMLCanvasElement>(state.posters.map((poster) => [poster, el('canvas')]));
  const posterButtons = new Map(
    state.posters.map((poster) => [
      poster,
      el(
        'button',
        {
          type: 'button',
          class: 'oc-theme-card',
          onclick: change(() => {
            state.setPoster(poster.id);
          }),
        },
        [
          el('span', { class: 'oc-share__mini', 'aria-hidden': 'true' }, minis.get(poster)),
          el('span', { class: 'oc-theme-card__name' }, poster.name),
        ],
      ),
    ]),
  );
  /** They keep their room until the window closes, so nothing moves when the rating history does not come. */
  const awaited = new Set(state.posters.filter(state.awaits));
  const posters = el('div', { class: 'oc-share__posters', role: 'group', 'aria-label': 'Poster' }, [
    ...posterButtons.values(),
  ]);

  const order = (poster: Poster, shape: Shape): CardOrder => ({
    poster,
    facts: state.facts(poster),
    photo: state.shows('photo', poster) ? photo.current : null,
    shape,
    tone: state.tone(),
  });
  let photoVersion = 0;
  let lastPhoto = photo.current;
  let round = 0;
  const drawn = new WeakMap<HTMLCanvasElement, string>();
  /** Draws what changed, the large card first. A change in the meantime ends the round before it. */
  const drawCards = async (): Promise<void> => {
    const mine = ++round;
    const jobs = [
      { canvas: view, poster: state.poster(), shape: state.shape(), side: CARD_VIEW },
      // A poster that lacks its facts cannot be drawn.
      ...[...minis]
        .filter(([poster]) => state.offers(poster))
        .map(([poster, canvas]) => ({ canvas, poster, shape: 'post' as const, side: POSTER_VIEW })),
    ];
    for (const { canvas, poster, shape, side } of jobs) {
      const wanted = order(poster, shape);
      const { facts, tone } = wanted;
      const key = JSON.stringify([poster.id, shape, tone, facts, wanted.photo ? photoVersion : null]);
      if (drawn.get(canvas) === key) continue;
      try {
        const picture = await drawCard(wanted, side / Math.max(...SHAPES[shape]));
        if (mine !== round || !dialog.isConnected) return;
        canvas.width = picture.width;
        canvas.height = picture.height;
        canvas.getContext('2d')?.drawImage(picture, 0, 0);
        drawn.set(canvas, key);
      } catch (error) {
        console.error(`[Overclock] the card ${poster.name} was not drawn`, error);
        if (mine !== round) return;
        const isOneLeft = state.giveUpOn(poster);
        if (!isOneLeft) said = 'The card could not be drawn. Close this window and try again.';
        update();
        if (isOneLeft) return drawCards();
        // The next press tries them all again.
        state.tryAllAgain();
        return;
      }
      await new Promise(requestAnimationFrame);
      if (mine !== round) return;
    }
  };

  /* ---------- where to post it ---------- */
  const logo = (place: PlaceId): HTMLElement | null => {
    const file = logoOf(place);
    if (!file) return null;
    const [left, top, width, height] = file.box.map((value) => `${String((value / 24) * 100)}%`);
    const name = isDarkPage && file.darkFile ? file.darkFile : file.file;
    return el(
      'span',
      { class: 'oc-share__logo', 'aria-hidden': 'true' },
      el('img', { alt: '', src: extensionUrl(`/${name}`), style: { left, top, width, height } }),
    );
  };
  const check = (): HTMLElement => el('span', { class: 'oc-pack__check' }, lineIcon(ICONS.tick, 14));
  const placeButtons = new Map<PlaceId, HTMLElement>();
  const placeRow = (place: PlaceId, isInMenu: boolean): HTMLElement => {
    const button = el(
      'button',
      {
        type: 'button',
        class: isInMenu ? 'oc-menu__item' : 'oc-pack__pick',
        role: 'radio',
        onclick: change(() => {
          state.goTo(place);
          if (isInMenu) moreMenu.hidePopover();
        }),
      },
      isInMenu
        ? [logo(place), el('span', null, placeOf(place).name)]
        : [check(), logo(place), el('span', null, el('b', null, placeOf(place).name))],
    );
    placeButtons.set(place, button);
    return button;
  };
  const menuFor = (id: string, label: string, items: readonly HTMLElement[]): HTMLElement =>
    el('div', { class: 'oc-menu oc-share__menu', id, popover: 'auto', role: 'radiogroup', 'aria-label': label }, items);
  const moreMenu = menuFor(
    'oc-share-places',
    'More places',
    more.map((place) => placeRow(place, true)),
  );
  const moreName = el('span');
  const moreButton = el('button', { type: 'button', class: 'oc-pack__pick', popovertarget: moreMenu.id }, [
    check(),
    moreName,
    lineIcon(ICONS.down),
  ]);
  const places = el('div', { class: 'oc-packs oc-share__places', role: 'radiogroup', 'aria-label': 'Post it to' }, [
    ...first.map((place) => el('div', { class: 'oc-pack' }, placeRow(place, false))),
    el('div', { class: 'oc-pack' }, moreButton),
  ]);

  /* ---------- the shape ---------- */
  const shapeButtons = new Map<Shape, HTMLElement>();
  const shapeButton = (shape: Shape, isInMenu: boolean, hint?: string): HTMLElement => {
    const button = el(
      'button',
      {
        type: 'button',
        class: isInMenu ? 'oc-menu__item' : null,
        onclick: change(() => {
          state.setShape(shape);
          if (isInMenu) shapeMenu.hidePopover();
        }),
      },
      [SHAPE_NAMES[shape], hint && el('span', { class: 'oc-menu__hint' }, hint)],
    );
    shapeButtons.set(shape, button);
    return button;
  };
  const shapeMenu = menuFor(
    'oc-share-shapes',
    'More shapes',
    MORE_SHAPES.map(([shape, hint]) => shapeButton(shape, true, hint)),
  );
  shapeMenu.setAttribute('role', 'group');
  const moreShapeName = el('span');
  const moreShapes = el('button', { type: 'button', popovertarget: shapeMenu.id }, [
    moreShapeName,
    lineIcon(ICONS.down),
  ]);
  const shapes = el(
    'div',
    { class: 'oc-segmented oc-segmented--sm oc-share__shapes', role: 'group', 'aria-label': 'Shape' },
    [...FIRST_SHAPES.map((shape) => shapeButton(shape, false)), moreShapes],
  );

  /* ---------- what is on it ---------- */
  const row = (name: string, control: HTMLElement, note?: HTMLElement): HTMLElement =>
    el(control.matches('.oc-switch') ? 'label' : 'div', { class: 'oc-settings__row' }, [
      el('span', null, el('span', { class: 'oc-settings__text' }, [name, note])),
      control,
    ]);
  const toneButtons = (['dark', 'light'] as const).map((tone: Tone) =>
    el(
      'button',
      {
        type: 'button',
        onclick: change(() => {
          state.setTone(tone);
        }),
      },
      tone === 'dark' ? 'Dark' : 'Light',
    ),
  );
  const toneRow = row(
    'Card colour',
    el('div', { class: 'oc-segmented oc-segmented--sm', role: 'group', 'aria-label': 'Card colour' }, toneButtons),
  );
  const zoomValue = el('output');
  const zoom = el('input', {
    class: 'oc-volume',
    type: 'range',
    min: 1,
    max: 3,
    step: 0.05,
    'aria-label': 'Photo size',
    oninput: () => {
      apply(() => {
        state.setCrop({ zoom: Number(zoom.value) });
      });
    },
  });
  const zoomRow = row('Photo size', el('span', { class: 'oc-share__size' }, [zoomValue, zoom]));
  const photoNote = el('small');
  const switches = new Map<CardPart, { readonly row: HTMLElement; readonly input: HTMLInputElement }>();
  for (const part of Object.keys(PART_NAMES) as CardPart[]) {
    const input = el('input', { type: 'checkbox', role: 'switch' });
    onUserToggle(input, (isOn) => {
      apply(() => {
        state.setPart(part, isOn);
      });
    });
    const partRow = row(
      PART_NAMES[part],
      el('span', { class: 'oc-switch' }, input),
      part === 'photo' ? photoNote : undefined,
    );
    partRow.append(el('span', { class: 'oc-share__fixed' }, [lineIcon(ICONS.lock, 14), 'Always on']));
    switches.set(part, { row: partRow, input });
  }

  const label = (text: string): HTMLElement => el('h3', { class: 'oc-settings__label' }, text);
  const summary = el('small');
  const opener = el('button', { type: 'button', class: 'oc-settings__row oc-share__opener' }, [
    el('span', null, [el('span', { class: 'oc-settings__text' }, 'What is on it'), summary]),
    lineIcon(ICONS.on),
  ]);
  const text = el('textarea', {
    class: 'oc-input',
    rows: 2,
    autocomplete: 'off',
    'aria-label': 'Text to go with it',
    placeholder: 'Add a line if you like',
    onfocus: () => {
      state.settleText();
    },
    oninput: () => {
      state.setText(text.value);
      update();
    },
  });
  const copyText = el('button', { type: 'button', class: 'oc-button oc-button--ghost oc-button--sm' }, 'Copy text');
  const back = el(
    'button',
    { type: 'button', class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm', 'aria-label': 'Back' },
    lineIcon(ICONS.back),
  );
  const postPage = el('div', { class: 'oc-share__page' }, [
    label('Post it to'),
    places,
    label('Shape'),
    shapes,
    opener,
    el('div', { class: 'oc-share__texthead' }, [label('Text'), copyText]),
    text,
  ]);
  const partsPage = el('div', { class: 'oc-share__page', hidden: true }, [
    el('div', { class: 'oc-share__pagehead' }, [back, label('What is on it')]),
    el('div', { class: 'oc-share__parts', role: 'group', 'aria-label': 'What is on it' }, [
      toneRow,
      ...[...switches].flatMap(([part, { row: partRow }]) => (part === 'photo' ? [partRow, zoomRow] : [partRow])),
    ]),
  ]);

  /* ---------- the buttons ---------- */
  const told = el('p', { class: 'oc-share__told', role: 'status' });
  const mainName = el('span');
  const main = el(
    'button',
    { type: 'button', class: 'oc-gem lead oc-share__main', 'data-rank': state.facts().rank.id },
    mainName,
  );
  const second = el('button', { type: 'button', class: 'oc-button oc-button--lg' });
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true });

  const closeButton = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm',
      'aria-label': 'Close',
      title: 'Close (Esc)',
      onclick: () => {
        dialog.close();
      },
    },
    lineIcon(ICONS.close),
  );
  // Not on the card itself: each corner of a poster has something to say.
  const beside = el('div', { class: 'oc-share__beside' }, [
    posters,
    el('div', { class: 'oc-share__photo-row' }, [photoButton, otherPhoto]),
    smallNote,
  ]);
  const stage = el('div', { class: 'oc-share__stage' }, [card, beside]);
  const body = el('div', { class: 'oc-share__body' }, [
    stage,
    el('div', { class: 'oc-share__side' }, [
      postPage,
      partsPage,
      el('div', { class: 'oc-share__do' }, [told, main, second]),
    ]),
  ]);
  // An update can come while it is open. The card is drawn and saved in the page, so all of it works on.
  const attributes = {
    class: 'oc oc-dialog oc-share',
    'aria-label': 'Share your rank',
    'data-oc-works-alone': 'share-window',
  };
  const dialog: HTMLDialogElement = el('dialog', attributes, [
    el('div', { class: 'oc-sheet__head' }, [
      el('div', { class: 'oc-sheet__title' }, 'Share your rank'),
      el('div', { class: 'oc-sheet__actions' }, closeButton),
    ]),
    body,
    moreMenu,
    shapeMenu,
    file,
  ]);
  dialog.classList.toggle('light', !isDarkPage);

  const hint = (): string => {
    if (state.shape() === 'story')
      return state.place() === 'whatsapp'
        ? 'Save it, then add it to your status.'
        : 'Save it, then add it to your story.';
    return placeOf(state.place()).text === 'chat'
      ? 'Copy it, then paste it into your chat.'
      : 'Copy it, then paste it into a new post.';
  };

  /** Parts that came while the list of parts was open. Their rows wait, so no switch moves away from the pointer. */
  const lateParts = new Set<CardPart>();

  function update(): void {
    const [place, shape, poster] = [state.place(), state.shape(), state.poster()];
    const mark = (button: HTMLElement | undefined, name: string, isOn: boolean): void => {
      button?.setAttribute(name, String(isOn));
    };
    for (const [one, button] of posterButtons) {
      const isOffered = state.offers(one);
      button.hidden = !isOffered && !awaited.has(one);
      button.disabled = !isOffered;
      button.classList.toggle('is-coming', state.awaits(one));
      button.classList.toggle('is-gone', !isOffered && !state.awaits(one));
      mark(button, 'aria-pressed', one === poster);
    }
    for (const [one, button] of placeButtons) mark(button, 'aria-checked', one === place);
    for (const [one, button] of shapeButtons) mark(button, 'aria-pressed', one === shape);
    const isFar = more.includes(place);
    moreButton.toggleAttribute('data-oc-chosen', isFar);
    moreName.replaceChildren(el('b', null, isFar ? placeOf(place).name : 'More places'));
    const farShape = FIRST_SHAPES.includes(shape) ? null : shape;
    moreShapeName.textContent = farShape ? SHAPE_NAMES[farShape] : 'More';
    mark(moreShapes, 'aria-pressed', farShape !== null);
    toneRow.hidden = poster.isPainting === true;
    mark(toneButtons[0], 'aria-pressed', state.tone() === 'dark');
    mark(toneButtons[1], 'aria-pressed', state.tone() === 'light');

    const parts = state.parts();
    for (const [part, { row: partRow, input }] of switches) {
      partRow.hidden = !parts.includes(part) || lateParts.has(part);
      input.checked = state.shows(part);
      input.disabled = state.isFixed(part);
      partRow.classList.toggle('is-fixed', input.disabled);
    }
    const hasPhotoPart = poster.parts.includes('photo');
    const isPhotoOn = hasPhotoPart && state.shows('photo');
    zoomRow.hidden = !isPhotoOn;
    zoom.value = String(state.crop().zoom);
    zoom.style.setProperty('--at', `${String((state.crop().zoom - 1) * 50)}%`);
    zoomValue.textContent = `${String(Math.round(state.crop().zoom * 100))}%`;
    photoButton.hidden = !hasPhotoPart;
    otherPhoto.hidden = !isPhotoOn;
    smallNote.hidden = !isPhotoOn || !photo.current || !looksSoft(photo.current);
    const reason = state.isPhotoTooSmall() ? 'Your Codeforces photo is very small' : 'Stays on your computer';
    photoNote.textContent = reason;
    photoButton.title = isPhotoOn ? 'Take the photo off the card' : reason;
    const offer = state.hasPhoto() ? 'Add my photo' : 'Add a photo';
    photoButton.replaceChildren(lineIcon(isPhotoOn ? ICONS.close : ICONS.person, 14), isPhotoOn ? 'Photo' : offer);
    photoButton.setAttribute('aria-label', isPhotoOn ? 'Remove photo' : offer);
    summary.textContent = parts
      .filter((part) => state.shows(part) && part !== 'mark')
      .map((part, i) => (i ? PART_NAMES[part].toLowerCase() : PART_NAMES[part]))
      .join(', ');

    const [width, height] = SHAPES[shape];
    stage.style.setProperty('--ratio', String(width / height));
    stage.classList.toggle('is-wide', width > height);
    const { rank } = state.facts();
    view.setAttribute('aria-label', `The card: ${rank.title}, ${poster.name}, ${SHAPE_NAMES[shape]}`);
    view.classList.toggle('can-move', isPhotoOn);
    if (text.value !== state.text()) text.value = state.text();
    copyText.disabled = !text.value;
    const action = state.mainAction();
    mainName.textContent = flash ?? (action === 'copy' ? 'Copy picture' : 'Save picture');
    second.textContent = action === 'copy' ? 'Save picture' : 'Copy picture';
    told.textContent = said ?? hint();
    told.classList.toggle('is-done', said !== null);
  }

  /* ---------- what the person does ---------- */
  const tell = (words: string, short: string | null = null): void => {
    said = words;
    flash = short;
    update();
    if (short)
      setTimeout(() => {
        flash = null;
        update();
      }, TOLD_MS);
  };
  const pasteKeys = IS_MAC ? 'Cmd+V' : 'Ctrl+V';
  const copy = async (isMain: boolean): Promise<void> => {
    state.settleText();
    try {
      // The promise goes into the item, or the press is too old for the browser once the card is drawn.
      const picture = cardForClipboard(order(state.poster(), state.shape()));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]);
      const isChat = placeOf(state.place()).text === 'chat';
      tell(
        `Copied. ${isChat ? 'Open your chat' : 'Start a new post'} and press ${pasteKeys}.`,
        isMain ? 'Copied' : null,
      );
    } catch {
      tell('Copying did not work. Save the picture instead.');
    }
  };
  const save = async (isMain: boolean): Promise<void> => {
    try {
      savePicture(await cardForDisk(order(state.poster(), state.shape())));
      tell('Saved. The picture is in your downloads.', isMain ? 'Saved' : null);
    } catch {
      tell('Saving did not work. Try again.');
    }
  };
  const act = async (isMain: boolean): Promise<void> => {
    if (isBusy) return;
    isBusy = true;
    const isCopy = (state.mainAction() === 'copy') === isMain;
    await (isCopy ? copy(isMain) : save(isMain));
    isBusy = false;
  };
  main.addEventListener(
    'click',
    byUser(() => void act(true)),
  );
  second.addEventListener(
    'click',
    byUser(() => void act(false)),
  );
  copyText.addEventListener(
    'click',
    byUser(() => {
      state.settleText();
      navigator.clipboard.writeText(state.text()).then(
        () => {
          tell('Text copied.');
        },
        () => {
          tell('Copying did not work. Select the text and copy it.');
        },
      );
    }),
  );
  const showParts = (isShown: boolean): void => {
    lateParts.clear();
    update();
    postPage.hidden = isShown;
    partsPage.hidden = !isShown;
    dialog.classList.toggle('is-open', isShown);
    if (isShown) body.scrollTop = 0;
    (isShown ? back : opener).focus({ preventScroll: isShown });
  };
  opener.addEventListener('click', () => {
    showParts(true);
  });
  back.addEventListener('click', () => {
    showParts(false);
  });
  photoButton.addEventListener(
    'click',
    byUser(() => {
      if (state.hasPhoto())
        apply(() => {
          state.setPart('photo', !state.shows('photo'));
        });
      else file.click();
    }),
  );
  otherPhoto.addEventListener(
    'click',
    byUser(() => {
      file.click();
    }),
  );
  file.addEventListener('change', () => {
    const [chosen] = file.files ?? [];
    if (!chosen) return;
    fileAsCanvas(chosen).then(
      (picture) => {
        photo.current = picture;
        photoVersion++;
        state.photoCame('person', false);
        update();
        void drawCards();
      },
      () => {
        tell('This file is not a picture.');
      },
    );
  });

  let grip: { readonly fromX: number; readonly fromY: number; readonly x: number; readonly y: number } | null = null;
  view.addEventListener('pointerdown', (event) => {
    if (!view.classList.contains('can-move')) return;
    event.preventDefault();
    view.setPointerCapture(event.pointerId);
    const { x, y } = state.crop();
    grip = { fromX: event.clientX, fromY: event.clientY, x, y };
  });
  view.addEventListener('pointermove', (event) => {
    if (!grip) return;
    state.setCrop({
      x: grip.x + (2 * (event.clientX - grip.fromX)) / view.clientWidth,
      y: grip.y + (2 * (event.clientY - grip.fromY)) / view.clientHeight,
    });
    void drawCards();
  });
  for (const end of ['pointerup', 'pointercancel'] as const)
    view.addEventListener(end, () => {
      grip = null;
    });

  for (const [menu, button] of [
    [moreMenu, moreButton],
    [shapeMenu, moreShapes],
  ] as const)
    menu.addEventListener('beforetoggle', (event) => {
      if (event.newState !== 'open') return;
      requestAnimationFrame(() => {
        placeMenu(menu, button, main.getBoundingClientRect().top);
      });
    });

  dialog.addEventListener('keydown', (event) => {
    // The moment and the page behind must not hear a key.
    event.stopPropagation();
  });
  const closed = new Promise<void>((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve();
    });
  });

  document.body.append(dialog);
  dialog.showModal();
  cutButton(main);
  main.focus({ preventScroll: true });
  update();
  void drawCards();
  return {
    closed,
    tell,
    refresh() {
      if (photo.current !== lastPhoto) photoVersion++;
      lastPhoto = photo.current;
      if (!partsPage.hidden) for (const part of state.parts()) if (switches.get(part)?.row.hidden) lateParts.add(part);
      update();
      void drawCards();
    },
  };
}

const MENU_GAP = 6;
const LEAST_MENU = 180;

/** Under its button, or over it where the room is too small, and never over the main button. */
function placeMenu(menu: HTMLElement, button: HTMLElement, floor: number): void {
  const at = button.getBoundingClientRect();
  if (button.matches('.oc-pack__pick')) menu.style.width = `${String(at.width)}px`;
  const below = floor - at.bottom - MENU_GAP * 2;
  const above = at.top - MENU_GAP * 2;
  const isBelow = below >= Math.min(menu.scrollHeight, LEAST_MENU);
  menu.style.maxHeight = `${String(isBelow ? below : above)}px`;
  const { width, height } = menu.getBoundingClientRect();
  menu.style.left = `${String(Math.max(8, Math.min(at.left, innerWidth - width - 8)))}px`;
  menu.style.top = `${String(isBelow ? at.bottom + MENU_GAP : at.top - height - MENU_GAP)}px`;
}
