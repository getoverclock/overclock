import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { playSound } from '@/core/sound/sound-player';
import { askEditorKeeper, type EditorLinkState } from '@/platforms/codeforces/editor-submit/messages';
import {
  isRouterPort,
  readEditorSubmitOptions,
  saveEditorSubmitOptions,
} from '@/platforms/codeforces/editor-submit/options';
import { count } from '@/telemetry/count';

import { switchedOffRow, switchRow } from './settings-sections';

/** Submitting from VS Code, as Customize and the command palette name it. The store build has no such row. */
export const EDITOR_SUBMIT_ROW = {
  key: 'editorSubmit',
  label: 'Submit from VS Code',
  hint: 'With the cph-ng extension. The code opens on its problem page; nothing is sent until you press Submit.',
} as const;

const STATE_EVERY_MS = 1000;
const MOST_LOOKS_BEFORE_SHOWN = 5;
const SAFETY_HELP =
  'In VS Code, set cph-ng.companion.bindAddress to 127.0.0.1, so that no other device on your network can reach it.';
const PORT_HELP = 'A port is a number from 1024 to 65535.';

const stateText = (state: EditorLinkState, port: number): string =>
  ({
    off: 'Off.',
    stopped: 'Overclock is paused or this feature is switched off for now.',
    'no-tab': 'Connects when a Codeforces tab is open.',
    waiting: `Waiting for the editor: nothing answers on port ${String(port)}. Open VS Code with cph-ng.`,
    connected: 'Connected. Submissions from VS Code come to this browser.',
    elsewhere: 'Connected, but another browser extension receives the submissions.',
  })[state];

/** The switch and, while it is on, the row with the state of the connection, the port and the way to take over. */
export async function editorSubmitRows(isSwitchedOff: boolean): Promise<HTMLElement[]> {
  if (isSwitchedOff) return [switchedOffRow(EDITOR_SUBMIT_ROW.label)];
  let options = await readEditorSubmitOptions();
  const state = el('small', { role: 'status' });
  const takeOver = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--sm',
      hidden: true,
      onclick: byUser(() => {
        void askEditorKeeper('use').then(showState);
      }),
    },
    'Use Overclock',
  );
  const port = el('input', {
    class: 'oc-input',
    type: 'text',
    inputmode: 'numeric',
    size: 5,
    maxlength: 5,
    autocomplete: 'off',
    'aria-label': 'Port of cph-ng',
    onchange: byUser(() => {
      const next = Number(port.value);
      port.setAttribute('aria-invalid', String(!isRouterPort(next)));
      if (isRouterPort(next)) void save({ ...options, port: next });
      else state.textContent = PORT_HELP;
    }),
  });
  port.value = String(options.port);
  // Its label has no `oc-settings__text`: the palette lists what carries that class, and this is a part of the row above.
  const connection = el('div', { class: 'oc-settings__row oc-settings__row--data', hidden: !options.on }, [
    el('span', {}, [el('span', {}, 'Port and connection'), state, el('small', {}, SAFETY_HELP)]),
    el('span', { class: 'oc-settings__actions' }, [takeOver, port]),
  ]);

  async function showState(): Promise<void> {
    if (!options.on || port.getAttribute('aria-invalid') === 'true') return;
    const now = await askEditorKeeper('state');
    const text = stateText(now, options.port);
    if (state.textContent !== text) state.textContent = text;
    takeOver.hidden = now !== 'elsewhere';
  }

  async function save(next: typeof options): Promise<void> {
    count('settings.change');
    options = next;
    connection.hidden = !next.on;
    await saveEditorSubmitOptions(next);
    await showState();
  }

  let wasShown = false;
  let looksBeforeShown = 0;
  const watch = setInterval(() => {
    // A panel that closes or is drawn again in its first second never shows these rows.
    if (!connection.isConnected && (wasShown || ++looksBeforeShown > MOST_LOOKS_BEFORE_SHOWN)) {
      clearInterval(watch);
      return;
    }
    wasShown ||= connection.isConnected;
    if (wasShown) showState().catch(() => undefined);
  }, STATE_EVERY_MS);
  if (options.on) await showState();

  return [
    switchRow(EDITOR_SUBMIT_ROW.label, EDITOR_SUBMIT_ROW.hint, options.on, (on) => {
      playSound(on ? 'toggle-on' : 'toggle-off');
      void save({ ...options, on });
    }),
    connection,
  ];
}
