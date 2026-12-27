import '@/styles/tokens.css';
import '@/styles/components.css';
import '@/platforms/codeforces/themes/palette-themes.generated.css';
import '@/platforms/codeforces/themes/color-roles.generated.css';
import '@/platforms/codeforces/settings-ui/settings-ui.css';
import './style.css';

import { type Browser, browser } from 'wxt/browser';

import { type Availability, readAvailability } from '@/core/availability/availability';
import { ALL_FLAG, SKIN_FLAG } from '@/core/availability/remote-flags';
import { shortcutLabel } from '@/core/dom/keyboard';
import { dataPageUrl } from '@/platforms/codeforces/data-page';
import { pictureRow } from '@/platforms/codeforces/pictures/pack-control';
import { downloadBackup } from '@/platforms/codeforces/settings-ui/data-section';
import { icon, MORE_PRACTICE, SettingsSections } from '@/platforms/codeforces/settings-ui/settings-sections';
import { reportFacts, supportLinkNodes } from '@/platforms/codeforces/support-links';
import { buildPaletteStylesheet } from '@/platforms/codeforces/themes/palette-css';
import { openWelcomePage } from '@/platforms/codeforces/welcome-page';
import { getSavedSettings, saveSettings, type Settings } from '@/settings/settings';
import { count, startCounting } from '@/telemetry/count';
import { designSystemFile, normalizeDesignSystem, SKIN_TOKENS_FILE } from '@/themes/design-systems';
import { THEME_PREVIEW_PORT, type ThemePreviewMessage } from '@/themes/theme-controller';
import type { PaletteTheme } from '@/themes/theme-model';
import {
  type AppearanceMode,
  appearanceMode,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  findPaletteTheme,
  keptThemeId,
  resolveLook,
  settingsForAppearanceMode,
  settingsForKeptTheme,
  setUserThemes,
  type ThemeChoice,
  themesOfKind,
  themeSwatchStylesheet,
} from '@/themes/themes';
import { addUserTheme, getUserThemes, removeUserTheme } from '@/themes/user-themes';

import { drawPause } from './pause-row';
import { requireElement } from './popup-elements';

type Kind = 'light' | 'dark';

const MODES: readonly (readonly [AppearanceMode, string])[] = [
  ['classic', 'Classic'],
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'Match system'],
];

const CLASSIC_NOTE = `Codeforces keeps its own look. Overclock's tools stay on: the submit box, the timer, search with ${shortcutLabel('Mod-k')} and verdict messages.`;

const escapeText = (text: string): string => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const root = document.documentElement;
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const appearance = requireElement('#appearance');

let settings: Settings;
let availability: Availability;
let userThemes: readonly PaletteTheme[] = [];
/** The theme the popup and the page behind it show without saving, while the pointer or the arrow keys are on it. */
let previewing: string | null = null;
let openPicker: Kind | null = null;
let addThemeOpen = false;
let addThemeError = '';

const themeChoice = (): ThemeChoice => ({
  theme: settings.theme,
  lightTheme: settings.lightTheme,
  darkTheme: settings.darkTheme,
});

/**
 * Draws the popup in the theme the site shows, or in the previewed one. Classic has no palette of its own, so the
 * popup then takes Overclock Light or Overclock Dark by the system.
 */
function applyPopupLook(): void {
  const look = (previewing ? findPaletteTheme(previewing) : undefined) ?? resolveLook(themeChoice(), darkQuery.matches);
  const theme =
    typeof look === 'string' ? findPaletteTheme(darkQuery.matches ? DEFAULT_DARK_THEME : DEFAULT_LIGHT_THEME) : look;
  if (!theme) return;
  root.dataset.ocTheme = theme.id;
  root.dataset.ocMode = theme.kind;
  root.classList.toggle('oc-ui-dark', theme.kind === 'dark');
  root.dataset.ocDs = normalizeDesignSystem(settings.designSystem);
  root.toggleAttribute('data-oc-vivid', settings.vividColors);
  // The kit's reduced motion rule is not in skin/tokens.css, so the popup stops motion itself.
  root.style.setProperty('--oc-motion', matchMedia('(prefers-reduced-motion: reduce)').matches ? '0' : '1');
}

/** The design tokens of palette themes come from the skin build: its shared tokens and the design system's file. */
function loadSkinTokens(designSystem: string): Promise<unknown> {
  const files = [SKIN_TOKENS_FILE, designSystemFile(normalizeDesignSystem(designSystem))];
  return Promise.all(
    files.map(
      (file) =>
        new Promise((done) => {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = `/${file}`;
          link.addEventListener('load', done);
          link.addEventListener('error', done);
          document.head.append(link);
        }),
    ),
  );
}

let pagePort: Promise<Browser.runtime.Port | null> | null = null;

/** A port to the Codeforces tab behind the popup. Closing the popup closes the port, and the tab shows its saved theme. */
function connectPage(): Promise<Browser.runtime.Port | null> {
  pagePort ??= browser.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
    if (tab?.id === undefined || !tab.url || tab.url.startsWith(location.origin)) return null;
    const port = browser.tabs.connect(tab.id, { name: THEME_PREVIEW_PORT });
    port.onDisconnect.addListener(() => {
      pagePort = Promise.resolve(null);
      // Reading lastError keeps a tab without Overclock from logging an unchecked error.
      return browser.runtime.lastError;
    });
    return port;
  });
  return pagePort;
}

function preview(id: string | null): void {
  if (previewing === id) return;
  previewing = id;
  applyPopupLook();
  const message: ThemePreviewMessage = { id };
  void connectPage().then((port) => port?.postMessage(message));
}

function markPreviewRow(row: Element | null): void {
  for (const meta of appearance.querySelectorAll('.oc-theme__meta')) meta.remove();
  if (!row || row.getAttribute('aria-selected') === 'true') return;
  const meta = document.createElement('span');
  meta.className = 'oc-theme__meta';
  meta.textContent = 'Previewing';
  row.querySelector('.oc-theme__check')?.before(meta);
}

function restore(): void {
  markPreviewRow(null);
  preview(null);
}

async function saveThemeChoice(next: ThemeChoice): Promise<void> {
  count('theme.change');
  settings = { ...settings, ...next };
  previewing = null;
  drawAppearance();
  applyPopupLook();
  settings = await saveSettings(next);
  void connectPage().then((port) => port?.postMessage({ id: null } satisfies ThemePreviewMessage));
}

function swatch(id: string): string {
  return `<span class="oc-swatch" data-theme="${escapeText(id)}"><i></i><i></i></span>`;
}

function themeList(kind: Kind): string {
  const kept = keptThemeId(themeChoice(), kind);
  const rows = themesOfKind(kind)
    .map(
      (theme) =>
        `<div class="oc-theme" role="option" id="theme-${escapeText(theme.id)}" aria-selected="${theme.id === kept}" data-id="${escapeText(theme.id)}">${swatch(theme.id)}<span class="oc-theme__name">${escapeText(theme.name)}</span>${icon('check', 'oc-theme__check')}</div>`,
    )
    .join('');
  return `<div class="oc-themes" role="listbox" tabindex="0" aria-label="${kind === 'light' ? 'Light' : 'Dark'} themes" data-kind="${kind}">${rows}</div>`;
}

function themePicker(kind: Kind): string {
  const kept = keptThemeId(themeChoice(), kind);
  const open = openPicker === kind;
  return `<button class="oc-themepick" type="button" aria-expanded="${open}" data-kind="${kind}"><span class="oc-themepick__label">System ${kind}</span>${swatch(kept)}<span class="oc-theme__name">${escapeText(findPaletteTheme(kept)?.name ?? kept)}</span>${icon('chevron', 'oc-icon--sm')}</button>${open ? themeList(kind) : ''}`;
}

function addThemeBlock(): string {
  const mine = userThemes
    .map(
      (theme) =>
        `<div class="oc-addtheme__mine"><span>${escapeText(theme.name)}</span><button class="oc-button oc-button--ghost oc-button--xs" type="button" data-remove="${escapeText(theme.id)}">Remove</button></div>`,
    )
    .join('');
  const panel = addThemeOpen
    ? `<div class="oc-addtheme" id="add-theme"><div class="oc-addtheme__actions"><button class="oc-button oc-button--sm" type="button" data-add="file">Choose a theme file</button><input type="file" accept=".json,application/json" hidden></div><textarea class="oc-input" rows="3" spellcheck="false" aria-label="Theme JSON" placeholder="Or paste theme JSON"></textarea><div class="oc-addtheme__actions"><button class="oc-button oc-button--sm" type="button" data-add="paste">Add pasted theme</button></div><p class="oc-addtheme__error" role="alert">${escapeText(addThemeError)}</p>${mine}</div>`
    : '';
  return `<button class="oc-theme oc-themes__add" type="button" aria-expanded="${addThemeOpen}" aria-controls="add-theme"><span class="oc-theme__glyph">${icon('plus')}</span><span class="oc-theme__name">Add theme</span></button>${panel}`;
}

/** The popup is 600 px tall at most, so a theme list can get less room than it asks for: it takes the whole rows of it. */
function fitThemeLists(): void {
  const lists = [...appearance.querySelectorAll<HTMLElement>('.oc-themes')];
  for (const list of lists) list.style.maxHeight = '';
  const heights = lists.map((list) => {
    const row = list.querySelector<HTMLElement>('.oc-theme')?.offsetHeight ?? 0;
    const { paddingTop, paddingBottom } = getComputedStyle(list);
    const padding = parseFloat(paddingTop) + parseFloat(paddingBottom);
    return row > 0 ? Math.max(1, Math.floor((list.clientHeight - padding + 0.5) / row)) * row + padding : 0;
  });
  for (const [index, list] of lists.entries()) {
    const height = heights[index] ?? 0;
    if (height > 0) list.style.maxHeight = `${height.toString()}px`;
    const kept = list.querySelector<HTMLElement>('[aria-selected="true"]');
    if (kept) list.scrollTop = kept.offsetTop - (list.clientHeight - kept.offsetHeight) / 2;
  }
}

function drawAppearance(focus?: string): void {
  const mode = appearanceMode(themeChoice());
  const segments = MODES.map(
    ([id, label]) =>
      `<button type="button" aria-pressed="${mode === id}" tabindex="${mode === id ? 0 : -1}" data-mode="${id}">${label}</button>`,
  ).join('');
  let body = `<p class="oc-appearance__note">${escapeText(CLASSIC_NOTE)}</p>`;
  if (mode === 'system') {
    body = `<div class="oc-themepicks">${themePicker('light')}${themePicker('dark')}</div><p class="oc-appearance__note">Follows your system setting. The system is ${darkQuery.matches ? 'dark' : 'light'} now.</p>`;
  } else if (mode !== 'classic') {
    body = themeList(mode) + addThemeBlock();
  }
  appearance.innerHTML = `<div class="oc-segmented oc-segmented--sm oc-segmented--fill" role="group" aria-label="Theme">${segments}</div>${body}`;
  fitThemeLists();
  if (focus) appearance.querySelector<HTMLElement>(focus)?.focus();
}

async function addTheme(text: string, file: string): Promise<void> {
  try {
    const theme = await addUserTheme(text, file);
    userThemes = await getUserThemes();
    setUserThemes(userThemes);
    drawThemeStyles();
    addThemeError = '';
    count('theme.user_create');
    await saveThemeChoice(settingsForKeptTheme(theme.id, themeChoice()));
  } catch (error) {
    addThemeError = (error as Error).message;
    const message = appearance.querySelector('.oc-addtheme__error');
    if (message) message.textContent = addThemeError;
    else drawAppearance();
  }
}

async function removeTheme(id: string): Promise<void> {
  await removeUserTheme(id);
  userThemes = await getUserThemes();
  setUserThemes(userThemes);
  drawThemeStyles();
  const choice = themeChoice();
  const fallback = findPaletteTheme(choice.theme) ? choice.theme : DEFAULT_LIGHT_THEME;
  await saveThemeChoice({
    theme: choice.theme === id ? fallback : choice.theme,
    lightTheme: choice.lightTheme === id ? DEFAULT_LIGHT_THEME : choice.lightTheme,
    darkTheme: choice.darkTheme === id ? DEFAULT_DARK_THEME : choice.darkTheme,
  });
}

function drawThemeStyles(): void {
  let style = document.querySelector('#oc-theme-styles');
  if (!style) {
    style = document.createElement('style');
    style.id = 'oc-theme-styles';
    document.head.append(style);
  }
  style.textContent = `${buildPaletteStylesheet(userThemes)}\n${themeSwatchStylesheet([...themesOfKind('light'), ...themesOfKind('dark')])}`;
}

appearance.addEventListener('click', (event) => {
  const target = event.target as Element;
  const mode = target.closest<HTMLElement>('[data-mode]');
  const row = target.closest<HTMLElement>('.oc-theme[data-id]');
  const picker = target.closest<HTMLElement>('.oc-themepick');
  const add = target.closest<HTMLElement>('[data-add]');
  const remove = target.closest<HTMLElement>('[data-remove]');
  if (mode?.dataset.mode) {
    const next = settingsForAppearanceMode(mode.dataset.mode as AppearanceMode, themeChoice());
    openPicker = darkQuery.matches ? 'dark' : 'light';
    void saveThemeChoice(next).then(() => appearance.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus());
  } else if (row?.dataset.id) {
    const kind = closePickerOf(row);
    void saveThemeChoice(settingsForKeptTheme(row.dataset.id, themeChoice())).then(() => {
      if (kind) appearance.querySelector<HTMLElement>(`.oc-themepick[data-kind="${kind}"]`)?.focus();
    });
  } else if (picker?.dataset.kind) {
    openPicker = openPicker === picker.dataset.kind ? null : (picker.dataset.kind as Kind);
    drawAppearance(`.oc-themepick[data-kind="${picker.dataset.kind}"]`);
  } else if (target.closest('.oc-themes__add')) {
    if (addThemeOpen) closeAddTheme();
    else {
      addThemeOpen = true;
      drawAppearance('.oc-themes__add');
    }
  } else if (add?.dataset.add === 'file') {
    requireElement('input[type="file"]', appearance).click();
  } else if (add?.dataset.add === 'paste') {
    void addTheme(appearance.querySelector('textarea')?.value ?? '', 'The pasted text');
  } else if (remove?.dataset.remove) {
    void removeTheme(remove.dataset.remove);
  }
});

appearance.addEventListener('change', (event) => {
  const input = event.target as HTMLInputElement;
  const file = input.type === 'file' ? input.files?.[0] : undefined;
  if (file) void file.text().then((text) => addTheme(text, file.name));
});

appearance.addEventListener('pointerover', (event) => {
  const row = (event.target as Element).closest('.oc-themes > .oc-theme');
  if (!(row instanceof HTMLElement) || !row.dataset.id) return;
  markPreviewRow(row);
  preview(row.dataset.id);
});

appearance.addEventListener('pointerout', (event) => {
  const from = (event.target as Element).closest('.oc-themes');
  const to = event.relatedTarget instanceof Element ? event.relatedTarget.closest('.oc-themes') : null;
  if (from && from !== to) restore();
});

/** Closes the picker that holds `node`, if it is in one, and returns the kind of that picker. */
function closePickerOf(node: Element): Kind | null {
  const kind = node.closest<HTMLElement>('.oc-themepicks .oc-themes')?.dataset.kind as Kind | undefined;
  if (!kind || openPicker !== kind) return null;
  openPicker = null;
  return kind;
}

function closeAddTheme(): void {
  addThemeOpen = false;
  addThemeError = '';
  drawAppearance('.oc-themes__add');
}

function moveSegmentFocus(event: KeyboardEvent, segment: HTMLElement): void {
  const buttons = [...appearance.querySelectorAll<HTMLElement>('[data-mode]')];
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  event.preventDefault();
  const next = buttons[(buttons.indexOf(segment) + step + buttons.length) % buttons.length];
  for (const button of buttons) button.tabIndex = button === next ? 0 : -1;
  next?.focus();
}

function setCursor(list: HTMLElement, row: HTMLElement | undefined): void {
  for (const other of list.querySelectorAll('.is-active')) other.classList.remove('is-active');
  if (!row) {
    list.removeAttribute('aria-activedescendant');
    return;
  }
  row.classList.add('is-active');
  list.setAttribute('aria-activedescendant', row.id);
  row.scrollIntoView({ block: 'nearest' });
}

function moveListCursor(event: KeyboardEvent, list: HTMLElement): void {
  const rows = [...list.querySelectorAll<HTMLElement>('.oc-theme')];
  const active = rows.findIndex((row) => row.classList.contains('is-active'));
  const current = active >= 0 ? active : rows.findIndex((row) => row.getAttribute('aria-selected') === 'true');
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const next = rows[(current + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length];
    setCursor(list, next);
    markPreviewRow(next ?? null);
    if (next?.dataset.id) preview(next.dataset.id);
  } else if (event.key === 'Enter' && rows[current]?.dataset.id) {
    event.preventDefault();
    const kind = list.dataset.kind;
    const picker = closePickerOf(list);
    void saveThemeChoice(settingsForKeptTheme(rows[current].dataset.id, themeChoice())).then(() =>
      appearance
        .querySelector<HTMLElement>(picker ? `.oc-themepick[data-kind="${kind}"]` : `.oc-themes[data-kind="${kind}"]`)
        ?.focus(),
    );
  } else if (event.key === 'Escape') {
    const picker = closePickerOf(list);
    if (!previewing && !picker) return;
    event.preventDefault();
    restore();
    if (picker) drawAppearance(`.oc-themepick[data-kind="${picker}"]`);
    else
      setCursor(
        list,
        rows.find((row) => row.getAttribute('aria-selected') === 'true'),
      );
  }
}

/** Escape on an open picker button or in the open Add theme panel closes it and leaves focus on its button. */
function closeOnEscape(event: KeyboardEvent, target: HTMLElement): void {
  const picker = target.closest<HTMLElement>('.oc-themepick[aria-expanded="true"]');
  if (picker) {
    openPicker = null;
    drawAppearance(`.oc-themepick[data-kind="${picker.dataset.kind}"]`);
  } else if (addThemeOpen && target.closest('#add-theme, .oc-themes__add')) closeAddTheme();
  else return;
  event.preventDefault();
}

appearance.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement;
  if (target.dataset.mode) moveSegmentFocus(event, target);
  else if (target.matches('.oc-themes')) moveListCursor(event, target);
  else if (event.key === 'Escape') closeOnEscape(event, target);
});

appearance.addEventListener('focusin', (event) => {
  const list = event.target as HTMLElement;
  if (!list.matches('.oc-themes') || list.querySelector('.is-active')) return;
  setCursor(list, list.querySelector<HTMLElement>('[aria-selected="true"]') ?? undefined);
});

appearance.addEventListener('focusout', (event) => {
  const list = event.target as HTMLElement;
  if (!list.matches('.oc-themes')) return;
  setCursor(list, undefined);
  restore();
});

darkQuery.addEventListener('change', () => {
  applyPopupLook();
  if (appearanceMode(themeChoice()) === 'system') drawAppearance();
});

const more = requireElement('#more');
let revealAfterSolveRow: HTMLElement | null = null;

/** The popup opened as a page in a tab, where a file picker or a question of Chrome cannot close it. */
const DATA_PAGE = new URLSearchParams(location.search).has('data');
const DATA_ACTION = new URLSearchParams(location.search).get('data');
const EXPORT_ON_OPEN = DATA_ACTION === 'export';
const IMPORT_RESULT_KEY = 'oc-import-result';

let sections: SettingsSections;

/** Saves the backup the page opened for, once: a reload shows the page and saves nothing. */
async function exportOnOpen(): Promise<string> {
  history.replaceState(null, '', '?data');
  return downloadBackup().catch((error: unknown) => (error instanceof Error ? error.message : String(error)));
}

function settingsSections(exported: string | null): SettingsSections {
  const note = exported ?? sessionStorage.getItem(IMPORT_RESULT_KEY);
  sessionStorage.removeItem(IMPORT_RESULT_KEY);
  return new SettingsSections(settings, {
    notifications: {
      isGranted: () => browser.permissions.contains({ permissions: ['notifications'] }).catch(() => false),
      request: () => browser.permissions.request({ permissions: ['notifications'] }).catch(() => false),
    },
    backup: {
      note,
      openExport: null,
      // Some systems close an extension popup when a file picker opens, so the import runs in a tab.
      openImport: DATA_PAGE
        ? null
        : () => {
            void browser.tabs.create({ url: dataPageUrl('import') }).then(() => {
              window.close();
            });
          },
      afterImport: (summary) => {
        sessionStorage.setItem(IMPORT_RESULT_KEY, summary);
        location.reload();
      },
    },
    switchedOff: availability.off,
    onSaved: (next) => {
      settings = next;
      applyPopupLook();
    },
  });
}

async function drawMore(): Promise<void> {
  more.replaceChildren(...(await sections.moreSections()));
}

const allSettings = requireElement('#all-settings');
async function showAllSettings(open: boolean): Promise<void> {
  if (open && more.childElementCount === 0) await drawMore();
  more.hidden = !open;
  if (revealAfterSolveRow) revealAfterSolveRow.hidden = !open;
  allSettings.setAttribute('aria-expanded', String(open));
}

allSettings.addEventListener('click', async () => {
  const open = more.hidden !== false;
  await showAllSettings(open);
  if (open) count('settings.open');
  if (open) more.scrollIntoView({ block: 'start', behavior: 'smooth' });
});

requireElement('#open-welcome').addEventListener('click', () => {
  void openWelcomePage().then(() => {
    window.close();
  });
});

/** Says that a remote flag applies: in the words of the flags file, always as plain text, else in a standard line. */
function drawNotice(): void {
  const { off, notice } = availability;
  if (off.size === 0) return;
  const standard = off.has(ALL_FLAG)
    ? // The section below says it.
      ''
    : off.has(SKIN_FLAG)
      ? 'Themes are switched off for now while a problem is fixed. Your theme is kept.'
      : 'A part of Overclock is switched off for now while a problem is fixed.';
  const note = requireElement('#notice');
  note.textContent = notice || standard;
  note.hidden = note.textContent === '';
}

/** Offers the pictures that are not in the package, until they are here. The rows of each pack are in All settings. */
function drawPictureOffer(): void {
  const row = pictureRow();
  const section = document.createElement('section');
  section.className = 'oc-settings__section oc-popup__pictures';
  section.append(row);
  more.before(section);
}

/** The popup closes on any click outside it, so its counts leave sooner than a page's. */
const POPUP_BATCH_MS = 1000;

async function start(): Promise<void> {
  void startCounting({ batchMs: POPUP_BATCH_MS, source: 'popup' });
  [settings, userThemes, availability] = await Promise.all([getSavedSettings(), getUserThemes(), readAvailability()]);
  setUserThemes(userThemes);
  applyPopupLook();
  const tokens = loadSkinTokens(settings.designSystem);
  drawThemeStyles();
  openPicker = darkQuery.matches ? 'dark' : 'light';
  sections = settingsSections(EXPORT_ON_OPEN ? await exportOnOpen() : null);
  revealAfterSolveRow = sections.toggleRow(MORE_PRACTICE, true);
  revealAfterSolveRow.hidden = true;
  requireElement('#practice').append(...sections.practiceRows(false), revealAfterSolveRow);
  requireElement('#version').textContent = `v${browser.runtime.getManifest().version}`;
  requireElement('#support').replaceChildren(...supportLinkNodes(reportFacts(settings, null)));
  await Promise.all([tokens, document.fonts.ready]);
  drawAppearance();
  drawNotice();
  if (import.meta.env.OC_PICTURES_APART) drawPictureOffer();
  await drawPause({ paused: requireElement('#paused'), offer: requireElement('#pause') });
  if (DATA_PAGE) {
    root.classList.add('oc-popup-page');
    await showAllSettings(true);
  }
  root.classList.remove('oc-popup-loading');
  // The rows around the lists set the room that is left: a pause, a notice, "All settings".
  const roomChanges = new ResizeObserver(fitThemeLists);
  for (const part of ['#notice', '#paused', '#practice', '#more', '#pause']) roomChanges.observe(requireElement(part));
  if (!DATA_PAGE) return;
  const asksForNotifications = DATA_ACTION === 'notifications';
  const row = more.querySelector<HTMLElement>(
    asksForNotifications ? '[data-setting="verdictNotifications"]' : '.oc-settings__row:has([data-backup])',
  );
  row?.scrollIntoView({ block: 'center' });
  if (asksForNotifications) row?.querySelector('input')?.focus({ preventScroll: true });
}

void start();
