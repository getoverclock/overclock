import type { HomeMarkDrawing } from './home-marks/drawing';
import type { OPEN_ACTIVITY_STYLE_EVENT, OPEN_CARD_STYLE_EVENT } from './profile-contract';

/** What a feature asks the live verdict to open with `oc-open-test`: a submission id, or a failed run in full. */
export interface OpenTestRequest {
  readonly id?: string | number;
  readonly key?: string;
  readonly cid?: number;
  readonly verdict?: string;
  readonly passed?: number;
}

/** What the Notes view shows first: the note of one problem, or the notes one at a time. */
export interface OpenNotesRequest {
  readonly key?: string;
  readonly mode?: 'revise';
}

/** The events features send each other, by name, with what each carries. */
interface PageEvents {
  /** The problem page knows the user's progress from a fresh summary: `solvedAt` is the Unix time of the first accept, or 0. */
  'oc-problem-progress': { readonly key: string; readonly solvedAt: number };
  /** The inline submit panel saw its submission accepted. */
  'oc-accepted': { readonly key: string; readonly id: string };
  'oc-open-test': OpenTestRequest;
  /** The person moved, hid or showed a column of `table`, and its head and rows agree again. */
  'oc-columns-changed': { readonly table: HTMLTableElement };
  'oc-toggle-full-screen': null;
  'oc-toggle-palette': null;
  /** Asks the settings panel to open. */
  'oc-open-settings': null;
  /** Asks the settings panel for the credits of the place pictures, at the picture with this key. */
  'oc-open-picture-credits': string;
  /** Asks the site header to open the editor of the main menu tabs. */
  'oc-edit-tabs': null;
  /** Asks the bar to show this home mark until the next one or null, which brings back the saved mark. */
  'oc-try-home-mark': HomeMarkDrawing | null;
  /** The bar drew the saved home mark anew. */
  'oc-home-mark-drawn': null;
  /** Asks the Notes view to open, on what the detail says. */
  'oc-open-notes': OpenNotesRequest | null;
  /** Asks the My practice view to open. */
  'oc-open-practice': null;
  /** Asks the rank up moment to play the last promotion again. */
  'oc-relive-promotion': null;
  /** The promotion to watch again, or the place of its button, changed on this page. */
  'oc-promotion-changed': null;
  /** Asks the Save button of the problem head to save the problem or to remove it. */
  'oc-toggle-favourite': null;
  /** Asks Zen mode to toggle. */
  'oc-zen-request': null;
  /** Sent on every Zen toggle; `on` says whether Zen is now on. */
  'oc-zen-toggled': { readonly on: boolean };
  /** Asks the submit panel to run the samples. */
  'oc-run-samples': null;
  /** Asks the submit panel to focus its code field, or the paste target while Zen hides the editor. */
  'oc-focus-editor': null;
  /** Asks the sidebar of a country's ratings to open the colleges of the city with this name. */
  'oc-ratings-open-city': string;
  /** Asks the profile card's picker to open from `anchor`, a row of Customize profile, and to return there. */
  [OPEN_CARD_STYLE_EVENT]: { readonly anchor: HTMLElement };
  /** The same for the picker of the rating graph. */
  /** The same for the picker of the activity. */
  [OPEN_ACTIVITY_STYLE_EVENT]: { readonly anchor: HTMLElement };
}

type PageEventName = keyof PageEvents;

/**
 * Lives in the content script's own world and hangs on nothing in the page. On `window` a page script could send
 * these events too, and open the settings, list every note or run code with one line.
 */
const channel = new EventTarget();

/**
 * Sends a page event to every feature that listens on this page. Returns false when a listener called
 * `preventDefault`, which a listener does to say it handled the event.
 */
export function emitPageEvent<Name extends PageEventName>(
  name: Name,
  ...detail: PageEvents[Name] extends null
    ? []
    : null extends PageEvents[Name]
      ? [PageEvents[Name]?]
      : [PageEvents[Name]]
): boolean {
  return channel.dispatchEvent(new CustomEvent(name, { detail: detail[0] ?? null, cancelable: true }));
}

/** Calls `listener` with the detail of every page event `name` sent on this page; the returned function stops it. */
export function onPageEvent<Name extends PageEventName>(
  name: Name,
  listener: (detail: PageEvents[Name], event: Event) => void,
): () => void {
  const listenToEvent = (event: Event): void => {
    listener((event as CustomEvent<PageEvents[Name]>).detail, event);
  };
  channel.addEventListener(name, listenToEvent);
  return () => {
    channel.removeEventListener(name, listenToEvent);
  };
}
