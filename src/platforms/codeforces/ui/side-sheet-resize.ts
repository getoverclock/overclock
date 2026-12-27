import { el } from '@/core/dom/create-element';
import { onSettingsChanged, saveSettings } from '@/settings/settings';

/** The settings that keep the width a user dragged a side sheet to, one per kind of sheet; `null` is the default. */
export type SheetWidthSetting = 'problemPeekWidth' | 'failedTestWidth';

export const SHEET_MIN_WIDTH = 360;
const SHEET_MAX_WIDTH = 960;
const SHEET_MAX_SHARE = 0.6;
const SAVE_DELAY_MS = 300;
const SHEET_KEY_STEP = 16;
const SHEET_KEY_STEP_LARGE = 64;

/** The widest a sheet may be in a window `windowWidth` px wide: 960 px or 60% of the window, never under 360 px. */
export function sheetMaxWidth(windowWidth: number): number {
  return Math.max(SHEET_MIN_WIDTH, Math.min(SHEET_MAX_WIDTH, Math.floor(windowWidth * SHEET_MAX_SHARE)));
}

/** The width a sheet is drawn at for a chosen `width`: held between 360 px and {@link sheetMaxWidth}. */
export function clampSheetWidth(width: number, windowWidth: number): number {
  return Math.min(sheetMaxWidth(windowWidth), Math.max(SHEET_MIN_WIDTH, Math.round(width)));
}

/**
 * The width after a key on the resize handle, or `null` for a key it does not use. The handle is the sheet's left
 * edge, so Arrow Left widens it: 16 px, 64 px with Shift. Home and End go to the limits.
 */
export function sheetWidthAfterKey(key: string, shift: boolean, width: number, windowWidth: number): number | null {
  const step = shift ? SHEET_KEY_STEP_LARGE : SHEET_KEY_STEP;
  if (key === 'ArrowLeft') return clampSheetWidth(width + step, windowWidth);
  if (key === 'ArrowRight') return clampSheetWidth(width - step, windowWidth);
  if (key === 'Home') return SHEET_MIN_WIDTH;
  if (key === 'End') return sheetMaxWidth(windowWidth);
  return null;
}

const localCopyKey = (setting: SheetWidthSetting): string => `oc-sheet-width:${setting}`;

/**
 * Gives an open sheet a drag handle on its inner edge. The sheet opens at the saved width from the page's
 * `localStorage` copy, so it never jumps; a drag writes one custom property per frame and saves once, on release.
 * Returns the function that removes the listeners when the sheet closes.
 */
export function makeSheetResizable(sheet: HTMLElement, setting: SheetWidthSetting): () => void {
  const defaultWidth = parseFloat(getComputedStyle(sheet).getPropertyValue('--oc-sheet-width')) || 420;
  let chosen: number | null = Number(localStorage.getItem(localCopyKey(setting))) || null;
  let shown = defaultWidth;
  const handle = el('div', {
    class: 'oc-sheet__resize',
    role: 'separator',
    'aria-orientation': 'vertical',
    'aria-label': 'Resize panel',
    'aria-valuemin': String(SHEET_MIN_WIDTH),
    tabindex: '0',
    title: 'Drag to resize. Double click to reset.',
  });

  const show = (width: number): void => {
    shown = clampSheetWidth(width, innerWidth);
    sheet.style.setProperty('--oc-sheet-size', `${String(shown)}px`);
    handle.setAttribute('aria-valuenow', String(shown));
    handle.setAttribute('aria-valuemax', String(sheetMaxWidth(innerWidth)));
  };
  const keepCopy = (key: string, width: number | null): void => {
    try {
      if (width === null) localStorage.removeItem(key);
      else localStorage.setItem(key, String(width));
    } catch {
      // The site may block storage; the sheet then takes its width a moment later.
    }
  };
  let waitingSave: ReturnType<typeof setTimeout> | undefined;
  const saveNow = (): void => {
    clearTimeout(waitingSave);
    waitingSave = undefined;
    void saveSettings({ [setting]: chosen });
  };
  const save = (width: number | null): void => {
    chosen = width;
    keepCopy(localCopyKey(setting), width);
    show(width ?? defaultWidth);
    document.documentElement.style.setProperty('--oc-sheet-w', `${String(shown)}px`);
    // A held arrow key repeats 30 times a second, and Chrome refuses synced writes after 120 in a minute.
    clearTimeout(waitingSave);
    waitingSave = setTimeout(saveNow, SAVE_DELAY_MS);
  };

  let frame = 0;
  let dragStart: { x: number; width: number } | null = null;
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    dragStart = { x: event.clientX, width: shown };
    handle.dataset.dragging = '';
    document.documentElement.style.userSelect = 'none';
  });
  handle.addEventListener('pointermove', (event) => {
    if (!dragStart) return;
    const next = dragStart.width + dragStart.x - event.clientX;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      show(next);
    });
  });
  const endDrag = (): void => {
    if (!dragStart) return;
    dragStart = null;
    cancelAnimationFrame(frame);
    delete handle.dataset.dragging;
    document.documentElement.style.removeProperty('user-select');
    save(shown);
  };
  handle.addEventListener('pointerup', endDrag);
  handle.addEventListener('pointercancel', endDrag);
  handle.addEventListener('dblclick', () => {
    save(null);
  });
  handle.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      save(null);
      return;
    }
    const next = sheetWidthAfterKey(event.key, event.shiftKey, shown, innerWidth);
    if (next === null) return;
    event.preventDefault();
    save(next);
  });

  const follow = (): void => {
    show(chosen ?? defaultWidth);
  };
  const stopFollowingSettings = onSettingsChanged((settings) => {
    if (waitingSave !== undefined) return;
    chosen = settings[setting];
    keepCopy(localCopyKey(setting), chosen);
    if (!dragStart) follow();
  });
  addEventListener('resize', follow);
  sheet.prepend(handle);
  follow();
  return () => {
    stopFollowingSettings();
    if (waitingSave !== undefined) saveNow();
    removeEventListener('resize', follow);
  };
}
