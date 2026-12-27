import { browser } from 'wxt/browser';

import { readAvailability } from '@/core/availability/availability';
import { el } from '@/core/dom/create-element';
import { shortcutKey, shortcutLabel } from '@/core/dom/keyboard';
import { buildPaletteStylesheet } from '@/platforms/codeforces/themes/palette-css';
import {
  DEFAULT_SETTINGS,
  getSavedSettings,
  onSavedSettingsChanged,
  saveSettings,
  type Settings,
} from '@/settings/settings';
import { tellUsage } from '@/telemetry/messages';
import { ASK, WELCOME } from '@/telemetry/texts';
import type { PaletteTheme } from '@/themes/theme-model';
import {
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  findPaletteTheme,
  setUserThemes,
  themesOfKind,
} from '@/themes/themes';
import { getUserThemes } from '@/themes/user-themes';

import { offerFor, settingsForLook, type StepName, themeOnScreen } from './choices';
import { backIcon, checkIcon, drawGauge, miniature, moveNeedle, pinIcon, puzzleIcon, slidersIcon } from './drawings';
import { welcomePictureOffer } from './picture-offer';
import { drawScene, type Scene } from './preview';
import { drawReport } from './report';

const NOTIFICATIONS = { permissions: ['notifications'] } as const;
const STEP_LABELS: Readonly<Record<StepName, string>> = {
  look: 'Look',
  practice: 'Practice',
  counts: 'Counts',
  ready: 'Ready',
};
const DOT_THEMES = ['nord', 'catppuccin-mocha', 'gruvbox-light', 'dracula'];

type Tip = Extract<Scene, 'search' | 'submit' | 'read'>;
type Readout = readonly [title: string, text: string];

const TIP_READOUTS: Readonly<Record<Tip, Readout>> = {
  search: ['Search', 'Problems, contests, people, settings'],
  submit: ['Submit', 'Under the statement, with the verdict there'],
  read: ['Read', 'A statement beside the list'],
};
const LAYOUT_READOUTS: Readonly<Record<Settings['problemLayout'], Readout>> = {
  column: ['Column', 'Statement first, code below'],
  desk: ['Desk', 'Samples over your code'],
  bench: ['Bench', 'Your code over the tests'],
};

const text = (label: string, hint: string): HTMLElement => el('span', {}, [el('b', {}, label), el('small', {}, hint)]);

function part(id: string): HTMLElement {
  const node = document.querySelector<HTMLElement>(`#${id}`);
  if (!node) throw new Error(`The welcome page has no #${id}`);
  return node;
}

/** Runs the page. `leave` opens Codeforces in this tab, after the last choice is saved. */
export async function startWelcome(leave: () => void): Promise<void> {
  const [savedSettings, userThemes, { off }, isAllowed] = await Promise.all([
    getSavedSettings(),
    getUserThemes(),
    readAvailability(),
    browser.permissions.contains({ permissions: [...NOTIFICATIONS.permissions] }).catch(() => false),
  ]);
  setUserThemes(userThemes);
  document.head.append(el('style', {}, buildPaletteStylesheet(userThemes)));

  const root = document.documentElement;
  const darkQuery = matchMedia('(prefers-color-scheme: dark)');
  const gauge = document.querySelector<SVGElement>('#gauge');
  const preview = part('preview');
  const offer = offerFor(off);

  let settings = savedSettings;
  let notificationsAllowed = isAllowed;
  let isRefused = false;
  let step: StepName = 'look';
  let scene: Scene = 'list';
  let tip: Tip = 'search';
  let showsAllThemes = false;
  let isQuestionSeen = false;
  let lastPage = '';
  let saving: Promise<unknown> = Promise.resolve();

  const theme = (): PaletteTheme | null => (offer.themes ? themeOnScreen(settings, darkQuery.matches) : null);
  const isNotified = (): boolean => settings.verdictNotifications && notificationsAllowed;

  function save(patch: Partial<Settings>): void {
    settings = { ...settings, ...patch };
    saving = Promise.all([saving, saveSettings(patch)]).catch((error: unknown) => {
      console.error('[Overclock] saving a choice of the welcome page failed', error);
    });
  }

  /** One of the 3 times that Overclock may ask. The service worker keeps one a day, so telling it twice is safe. */
  async function countAsAsked(): Promise<void> {
    await tellUsage({ type: 'oc-usage-notice-shown' }).catch(() => undefined);
  }

  async function finish(): Promise<void> {
    if (isQuestionSeen && settings.usageCounts === 'unset') await countAsAsked();
    await saving;
    leave();
  }

  // ---------- The buttons at the foot ----------

  /** Whether the one button would really start with the defaults: a choice that is made already stays. */
  const isAllDefault = (): boolean =>
    (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]).every(
      (key) => key === 'usageCounts' || JSON.stringify(settings[key]) === JSON.stringify(DEFAULT_SETTINGS[key]),
    );

  function drawFoot(): void {
    const isUnanswered = step === 'counts' && settings.usageCounts === 'unset';
    part('go').textContent = step === 'ready' ? 'Open Codeforces' : isUnanswered ? WELCOME.goOn : 'Next';
    const start = isAllDefault() ? 'Start with defaults' : 'Start with my choices';
    part('skip').textContent = step === 'look' ? start : 'Skip the rest';
  }

  const scroller = part('scroll');
  /** Shows "More below" while a part of the step is under the foot. */
  function drawBelow(): void {
    part('below').hidden = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 16;
  }
  scroller.addEventListener('scroll', drawBelow, { passive: true });
  const sizes = new ResizeObserver(drawBelow);
  for (const node of [scroller, ...scroller.children]) sizes.observe(node);
  part('below').addEventListener('click', () => {
    scroller.scrollBy({ top: scroller.clientHeight * 0.8 });
  });

  // ---------- The preview ----------

  function readout(): Readout {
    if (step === 'look') {
      const shown = theme();
      if (!shown) return ['Classic', 'Codeforces as you know it'];
      if (settings.theme === 'auto') return ['Match my system', `${darkQuery.matches ? 'Dark' : 'Light'} right now`];
      return [shown.name.replace('Overclock ', ''), 'Every page redrawn'];
    }
    if (step === 'counts') {
      const { title, text: line } = WELCOME.states[settings.usageCounts];
      return [title, line];
    }
    if (step === 'ready') return TIP_READOUTS[tip];
    if (scene === 'problem') return LAYOUT_READOUTS[settings.problemLayout];
    if (scene === 'note') {
      return isNotified()
        ? ['Notification on', 'When no Codeforces tab is in front']
        : ['Notification off', 'The verdict still shows on the page'];
    }
    const hidden = [settings.hideTags && 'tags', settings.ratingDisplay === 'hidden' && 'ratings'].filter(Boolean);
    if (hidden.length > 0) {
      const names = hidden.join(' and ');
      const line = settings.revealAfterSolve ? 'Solved problems show everything again' : 'Also on problems you solved';
      return [`${names.charAt(0).toUpperCase()}${names.slice(1)} hidden`, line];
    }
    if (settings.ratingDisplay === 'color')
      return ['Ratings as colours', settings.revealAfterSolve ? 'Solved problems still show the number' : 'No numbers'];
    return ['Nothing hidden', 'Tags and ratings are in the list'];
  }

  function drawPreview(): void {
    const shown = theme();
    root.dataset.ocMode = shown?.kind ?? 'light';
    preview.dataset.kind = root.dataset.ocMode;
    if (shown) root.dataset.ocTheme = shown.id;
    else delete root.dataset.ocTheme;
    root.toggleAttribute('data-oc-vivid', settings.vividColors);

    const view = step === 'ready' ? tip : step === 'counts' ? 'report' : scene;
    const drawn =
      view === 'report'
        ? [drawReport(settings, shown?.kind ?? 'classic', notificationsAllowed)]
        : drawScene(view, shown, settings, isNotified());
    const page = `${view} ${shown ? 'theme' : 'classic'} ${settings.problemLayout}`;
    // Only a new page fades in. A choice on the same page changes it in place, so nothing flashes.
    preview.replaceChildren(el('div', { class: page === lastPage ? 'pv__in' : 'pv__in is-new' }, drawn));
    lastPage = page;

    const [title, line] = readout();
    preview.setAttribute('aria-label', `Preview. ${title}. ${line}`);
    const read = part('read');
    if (read.textContent !== title + line) read.replaceChildren(el('b', {}, title), el('span', {}, line));
  }

  // ---------- Step 1: the look ----------

  const lookInput = (value: string): HTMLInputElement => {
    const isChecked = (offer.themes ? settings.theme : 'classic') === value;
    return el('input', { type: 'radio', name: 'look', value, checked: isChecked });
  };

  function lookCard(value: string, name: string, hint: string, themes: readonly PaletteTheme[]): HTMLElement {
    const title = el('b', {}, [name, value === 'classic' ? el('span', { class: 'def' }, 'Default') : null]);
    return el('label', { class: 'look' }, [
      lookInput(value),
      miniature(themes),
      el('span', {}, [title, el('small', {}, hint)]),
      checkIcon(),
    ]);
  }

  const themeDot = ({ colors }: PaletteTheme): HTMLElement =>
    el('i', { style: { '--dot-bg': colors.bg, '--dot': colors.accent } });

  function themeChips(kind: 'light' | 'dark'): HTMLElement[] {
    return [
      el('h2', {}, kind === 'dark' ? 'Dark' : 'Light'),
      ...themesOfKind(kind)
        .filter(({ id }) => !id.startsWith('overclock-'))
        .map((each) => el('label', { class: 'chip' }, [lookInput(each.id), themeDot(each), each.name])),
    ];
  }

  function toggleAllThemes(): void {
    showsAllThemes = !showsAllThemes;
    drawLooks();
    const looks = part('looks');
    const first = looks.querySelector(showsAllThemes ? 'input' : 'button');
    const chosen = showsAllThemes ? looks.querySelector<HTMLElement>('input:checked') : null;
    (chosen ?? first)?.focus({ preventScroll: true });
  }

  function drawLooks(): void {
    const legend = (label: string): HTMLElement => el('legend', { class: 'vh' }, label);
    const more = (...children: (Node | string)[]): HTMLElement =>
      el('button', { class: 'more', id: 'more-themes', type: 'button', onclick: toggleAllThemes }, children);
    const known = (ids: readonly string[]): PaletteTheme[] => ids.flatMap((id) => findPaletteTheme(id) ?? []);
    const classic = lookCard('classic', 'Classic', 'Codeforces as you know it, with our tools.', []);
    if (!offer.themes) {
      const note = 'Themes are switched off for now while a problem is fixed.';
      part('looks').replaceChildren(
        el('fieldset', { class: 'looks' }, [legend('Look'), classic]),
        el('p', { class: 'aside' }, note),
      );
      return;
    }
    if (showsAllThemes) {
      part('looks').replaceChildren(
        more(backIcon(), el('span', {}, 'Back to the main looks')),
        el('fieldset', { class: 'chips' }, [legend('All themes'), themeChips('dark'), themeChips('light')]),
      );
      return;
    }
    const others = [...themesOfKind('light'), ...themesOfKind('dark')].filter(({ id }) => !id.startsWith('overclock-'));
    const chosen = others.find(({ id }) => id === settings.theme);
    const system = known([settings.lightTheme, settings.darkTheme]);
    part('looks').replaceChildren(
      el('fieldset', { class: 'looks' }, [
        legend('Look'),
        classic,
        lookCard(DEFAULT_LIGHT_THEME, 'Light', 'Every page redrawn, with more room.', known([DEFAULT_LIGHT_THEME])),
        lookCard(DEFAULT_DARK_THEME, 'Dark', 'The same redraw, on a dark page.', known([DEFAULT_DARK_THEME])),
        lookCard('auto', 'Match my system', 'Light or Dark, as your computer is set.', system),
      ]),
      more(
        el('span', { class: 'dots', 'aria-hidden': 'true' }, known(DOT_THEMES).map(themeDot)),
        el('span', {}, chosen ? `${chosen.name}. Change theme` : `${String(others.length)} more themes`),
      ),
    );
  }

  part('looks').addEventListener('change', (event) => {
    save(settingsForLook((event.target as HTMLInputElement).value, settings));
    drawFoot();
    drawPreview();
  });

  // ---------- Step 2: the practice ----------

  function choiceRow<K extends 'hideTags' | 'ratingDisplay' | 'problemLayout'>(
    key: K,
    [label, hint]: readonly [string, string],
    options: readonly (readonly [Settings[K], string])[],
    of: Scene,
  ): HTMLElement | null {
    if (!offer.has(key)) return null;
    const choices = options.map(([value, name]) =>
      el('label', {}, [
        el('input', {
          type: 'radio',
          name: key,
          value: String(value),
          checked: settings[key] === value,
          onchange: () => {
            save({ [key]: value });
            // `D` on a problem page goes back to the last layout with two columns.
            const { problemLayout } = settings;
            if (key === 'problemLayout' && problemLayout !== 'column') save({ problemLastSplit: problemLayout });
            scene = of;
            drawPreview();
          },
        }),
        name,
      ]),
    );
    return el('div', { class: options.length > 2 ? 'row wide' : 'row' }, [
      text(label, hint),
      el('fieldset', { class: 'seg' }, [el('legend', { class: 'vh' }, label), ...choices]),
    ]);
  }

  function switchRow(
    key: 'verdictNotifications' | 'problemRowColours',
    [label, hint]: readonly [string, string],
    isOn: boolean,
    of: Scene,
    turn: (on: boolean) => Promise<void> | void,
  ): HTMLElement | null {
    if (!offer.has(key)) return null;
    const onclick = async (): Promise<void> => {
      scene = of;
      await turn(!isOn);
      drawRows();
      drawPreview();
      part('rows').querySelector<HTMLElement>(`[data-switch="${key}"]`)?.focus({ preventScroll: true });
    };
    return el('div', { class: 'row' }, [
      text(label, hint),
      el('button', {
        class: 'sw',
        type: 'button',
        role: 'switch',
        'data-switch': key,
        'aria-checked': String(isOn),
        'aria-label': label,
        onclick: () => void onclick(),
      }),
    ]);
  }

  async function turnNotifications(on: boolean): Promise<void> {
    // Chrome asks only inside the press, so nothing may be awaited before this line.
    if (on) {
      notificationsAllowed = await browser.permissions
        .request({ permissions: [...NOTIFICATIONS.permissions] })
        .catch(() => false);
    }
    isRefused = on && !notificationsAllowed;
    save({ verdictNotifications: on && notificationsAllowed });
  }

  function drawRows(): void {
    const shown = theme();
    const tryThemes = (): void => {
      save(settingsForLook(darkQuery.matches ? DEFAULT_DARK_THEME : DEFAULT_LIGHT_THEME, settings));
      scene = 'problem';
      drawRows();
      drawPreview();
      part('rows').querySelector<HTMLElement>('[name="problemLayout"]:checked')?.focus();
    };
    const themeRows = [
      choiceRow(
        'problemLayout',
        ['Problem page', 'Desk and Bench put your code beside the statement.'],
        [
          ['column', 'Column'],
          ['desk', 'Desk'],
          ['bench', 'Bench'],
        ],
        'problem',
      ),
      switchRow(
        'problemRowColours',
        ['Green and red rows', 'Solved is green, tried is red.'],
        settings.problemRowColours,
        'list',
        (on) => {
          save({ problemRowColours: on });
        },
      ),
    ];
    const classicNote =
      offer.themes && offer.has('problemLayout')
        ? el('p', { class: 'aside' }, [
            'Themes also let you put your code beside the statement. That is not in Classic. ',
            el(
              'button',
              { class: 'lnk', type: 'button', onclick: tryThemes },
              `Change to ${darkQuery.matches ? 'Dark' : 'Light'} to choose it`,
            ),
          ])
        : null;
    const rows = [
      choiceRow(
        'hideTags',
        ['Problem tags', 'A tag can give the idea away.'],
        [
          [false, 'Shown'],
          [true, 'Hidden'],
        ],
        'list',
      ),
      choiceRow(
        'ratingDisplay',
        ['Problem ratings', 'The number, only its colour, or nothing until you solve it.'],
        [
          ['shown', 'Shown'],
          ['color', 'Colour'],
          ['hidden', 'Hidden'],
        ],
        'list',
      ),
      switchRow(
        'verdictNotifications',
        [
          'Desktop notification for a verdict',
          isRefused
            ? 'Chrome did not allow it, so this stays off. You can turn it on later in Overclock settings.'
            : 'When no Codeforces tab is in front. Chrome asks for permission when you turn this on.',
        ],
        isNotified(),
        'note',
        turnNotifications,
      ),
      ...(shown ? themeRows : []),
    ];
    part('rows').replaceChildren(el('div', { class: 'rows' }, rows), ...(shown || !classicNote ? [] : [classicNote]));
  }

  // ---------- Step 3: the question ----------

  async function answer(usageCounts: 'on' | 'off'): Promise<void> {
    settings = { ...settings, usageCounts };
    drawAnswer();
    drawPreview();
    // The day of the question is stored before the answer, as the question on Codeforces does it.
    const asked = countAsAsked();
    saving = Promise.all([saving, asked]);
    await asked;
    // A second press may have changed the answer meanwhile.
    if (settings.usageCounts === usageCounts) save({ usageCounts });
  }

  const answerButton = (value: 'on' | 'off', label: string): HTMLElement =>
    el('button', { type: 'button', 'data-answer': value, onclick: () => void answer(value) }, [checkIcon(), label]);

  part('h-counts').textContent = ASK.title;
  part('counts').replaceChildren(
    el(
      'dl',
      { class: 'facts' },
      ASK.text.map((fact, i) => el('div', {}, [el('dt', {}, WELCOME.headings[i]), el('dd', {}, fact)])),
    ),
    el('div', { class: 'yn', role: 'group', 'aria-labelledby': 'h-counts' }, [
      answerButton('off', ASK.no),
      answerButton('on', ASK.yes),
    ]),
  );

  function drawAnswer(): void {
    for (const button of part('counts').querySelectorAll<HTMLElement>('[data-answer]')) {
      button.setAttribute('aria-pressed', String(settings.usageCounts === button.dataset.answer));
    }
    drawFoot();
  }

  // ---------- Step 4: what to try first ----------

  function showTip(next: Tip): void {
    tip = next;
    for (const button of part('ready').querySelectorAll<HTMLElement>('[data-tip]')) {
      button.setAttribute('aria-pressed', String(button.dataset.tip === tip));
    }
    if (step === 'ready') drawPreview();
  }

  const tipButton = (id: Tip, keys: readonly string[], label: string, hint: string): HTMLElement =>
    el('li', {}, [
      el(
        'button',
        {
          class: 'tip',
          type: 'button',
          'data-tip': id,
          onclick: () => {
            showTip(id);
          },
        },
        [
          el(
            'span',
            {},
            keys.map((key) => el('kbd', {}, key)),
          ),
          text(label, hint),
        ],
      ),
    ]);

  part('ready').replaceChildren(
    el('ul', { class: 'tips' }, [
      offer.has('palette')
        ? tipButton('search', [shortcutLabel('Mod-k')], 'Jump to anything', 'Problems, contests, people and settings.')
        : null,
      offer.has('inlineSubmit')
        ? tipButton('submit', ['S'], 'Submit under the statement', 'Paste your code and see the verdict there.')
        : null,
      tipButton('read', ['J', 'K'], 'Read from the list', 'Move through the rows. Space opens a statement.'),
    ]),
    ...welcomePictureOffer(),
    el('div', { class: 'later' }, [
      el('p', {}, [
        puzzleIcon(),
        el('span', {}, [
          el('b', {}, 'Pin the icon.'),
          ...[' Click ', puzzleIcon('in'), " in Chrome's toolbar, then ", pinIcon(), ' beside Overclock.'],
        ]),
      ]),
      el('p', {}, [
        slidersIcon(),
        el('span', {}, [
          el('b', {}, 'Change anything later.'),
          ' Click the Overclock icon. This page is there too, under Welcome page.',
        ]),
      ]),
    ]),
  );

  document.body.addEventListener('keydown', (event) => {
    // Enter goes on, but on a button it presses that button. A held key must not run through the steps.
    if (event.key === 'Enter' && !event.repeat && !(event.target as Element).closest('button')) {
      event.preventDefault();
      goOn();
      return;
    }
    if (step !== 'ready') return;
    const key = shortcutKey(event).toLowerCase();
    if ((event.metaKey || event.ctrlKey) && key === 'k' && offer.has('palette')) {
      event.preventDefault();
      showTip('search');
    } else if (!event.metaKey && !event.ctrlKey && !event.altKey) {
      if (key === 's' && offer.has('inlineSubmit')) showTip('submit');
      if (key === 'j' || key === 'k') showTip('read');
    }
  });

  // ---------- The steps ----------

  part('steps').replaceChildren(
    ...offer.steps.map((name) =>
      el(
        'li',
        {},
        el(
          'button',
          {
            type: 'button',
            'data-go': name,
            onclick: () => {
              goTo(name);
            },
          },
          STEP_LABELS[name],
        ),
      ),
    ),
  );

  function pointNeedle(): void {
    if (gauge) moveNeedle(gauge, offer.steps.indexOf(step), offer.steps.length);
  }

  function drawStep(): void {
    if (step === 'look') drawLooks();
    if (step === 'practice') drawRows();
    drawAnswer();
    drawPreview();
  }

  function show(next: StepName): void {
    step = next;
    if (step === 'practice') scene = 'list';
    if (step === 'counts') isQuestionSeen = true;
    const index = offer.steps.indexOf(step);
    document.body.className = `on-${step}`;
    for (const section of document.querySelectorAll<HTMLElement>('.step'))
      section.hidden = section.dataset.step !== step;
    for (const [i, button] of [...part('steps').querySelectorAll('button')].entries()) {
      if (i === index) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      button.classList.toggle('was', i < index);
    }
    part('count').textContent = `${String(index + 1)} of ${String(offer.steps.length)}`;
    part('back').hidden = index === 0;
    part('skip').hidden = step === 'ready';
    drawStep();
    pointNeedle();
    scroller.scrollTop = 0;
    part(`h-${step}`).focus({ preventScroll: true });
    drawBelow();
  }

  /** Each step is an entry of the history, so the Back of the browser goes one step back too. */
  function goTo(next: StepName | undefined): void {
    if (!next || next === step) return;
    history.pushState({ step: next }, '');
    show(next);
  }

  function goOn(): void {
    if (step === 'ready') void finish();
    else goTo(offer.steps[offer.steps.indexOf(step) + 1]);
  }

  const stepOfHistory = (): StepName => {
    const { step: name } = (history.state ?? {}) as { step?: StepName };
    return name && offer.steps.includes(name) ? name : 'look';
  };
  addEventListener('popstate', () => {
    show(stepOfHistory());
  });

  part('back').addEventListener('click', () => {
    goTo(offer.steps[offer.steps.indexOf(step) - 1]);
  });
  part('go').addEventListener('click', goOn);
  part('skip').addEventListener('click', () => void finish());

  darkQuery.addEventListener('change', drawStep);
  // Another tab, or Chrome sync, may change a choice while the page is open.
  onSavedSettingsChanged((next) => {
    if (JSON.stringify(next) === JSON.stringify(settings)) return;
    settings = next;
    drawStep();
  });

  if (gauge) drawGauge(gauge);
  showTip(offer.has('palette') ? 'search' : 'read');
  show(stepOfHistory());
}
