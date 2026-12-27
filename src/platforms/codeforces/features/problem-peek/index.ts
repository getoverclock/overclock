import { el } from '@/core/dom/create-element';
import { whenDocumentReady } from '@/core/dom/document-ready';
import { inertCopy } from '@/core/dom/inert-html';
import { shortcutKey } from '@/core/dom/keyboard';
import { keepUntranslated } from '@/core/dom/untranslated';
import type { ContentFeature } from '@/core/features/content-feature';
import { playSound } from '@/core/sound/sound-player';
import { readStoredAbility, type StoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import { getProblemset, peekUserSummary, type ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { requestTypeset } from '@/platforms/codeforces/mathjax-bridge';
import { isProblemsetListPath, parseContestListRoute } from '@/platforms/codeforces/page-routes';
import { askCodeforces } from '@/platforms/codeforces/request-pace';
import { currentHandle } from '@/platforms/codeforces/session';
import {
  focusedElement,
  followKeyHints,
  followSingleKeySetting,
  isKeyboardOverlayOpen,
  isSingleKeyPress,
} from '@/platforms/codeforces/shortcut-keys';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { columnCell } from '@/platforms/codeforces/table-columns';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { problemRowTools } from '@/platforms/codeforces/ui/problem-row-tools';
import { openSideSheet, type SideSheet } from '@/platforms/codeforces/ui/side-sheet';
import { DEFAULT_SETTINGS, getSettings, type Settings } from '@/settings/settings';
import { count } from '@/telemetry/count';

import { focusOwnsListKeys } from './list-keys';
import { statusChips } from './peek-chips';

const PROBLEM_LINK = 'td a[href*="/problem/"]';
const SHEET_BODY_ID = 'oc-sheet-body';

function eyeIcon(): SVGSVGElement {
  return lineIcon(['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', 'M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0']);
}

const linkOf = (row: Element): string => row.querySelector(PROBLEM_LINK)?.getAttribute('href') ?? '';

function startProblemPeek(): void {
  let rows: Element[] = [];
  let at = -1;
  let sheet: SideSheet | null = null;
  let settings: Settings = DEFAULT_SETTINGS;
  let problems: Map<string, ProblemsetProblem> | null = null;
  let progress: ReadonlyMap<string, ProblemProgress> | null = null;
  let ability: StoredAbility | null = null;
  const statements = new Map<string, HTMLElement>();

  function focusRow(i: number): void {
    rows[at]?.classList.remove('oc-row-focus');
    at = i;
    const row = rows[at];
    if (!row) return;
    row.classList.add('oc-row-focus');
    row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  async function loadMeta(): Promise<void> {
    try {
      problems = new Map((await getProblemset()).value.map((p) => [p.key, p]));
    } catch {
      problems = new Map();
    }
    const handle = currentHandle();
    if (!handle) return;
    const summary = (await peekUserSummary(handle))?.value;
    progress = summary ? new Map(summary.problems.map((p) => [p.key, p])) : null;
    ability = await readStoredAbility(handle);
  }

  async function openSheet(): Promise<void> {
    const row = rows[at];
    if (!row) return;
    if (!sheet) {
      playSound('peek-opened');
      count('peek.open');
    }
    const href = linkOf(row);
    const code = row.querySelector('td.id a, td a')?.textContent.trim() ?? '';
    const name =
      [...row.querySelectorAll(PROBLEM_LINK)].map((link) => link.textContent.trim()).find((t) => t && t !== code) ?? '';
    const match = /\/(\d+)\/problem\/(\w+)|\/problem\/(\d+)\/(\w+)/.exec(href);
    const key = match ? `${match[1] ?? match[3] ?? ''}${match[2] ?? match[4] ?? ''}` : code;
    const statement = el('div', { id: SHEET_BODY_ID }, el('div', { class: 'oc-skeleton', style: { height: '320px' } }));
    const stepButton = (direction: -1 | 1): HTMLElement =>
      el(
        'button',
        {
          class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm',
          title: direction < 0 ? 'Previous problem (↑)' : 'Next problem (↓)',
          'aria-label': direction < 0 ? 'Previous problem' : 'Next problem',
          disabled: (direction < 0 ? at <= 0 : at >= rows.length - 1) ? true : null,
          onclick: () => {
            focusRow(at + direction);
            void openSheet();
          },
        },
        lineIcon([direction < 0 ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6']),
      );
    const opened = openSideSheet({
      title: [keepUntranslated(el('span', { class: 'oc-sheet__key' }, code)), name],
      label: `Statement of ${code} ${name}`,
      widthSetting: 'problemPeekWidth',
      actions: [stepButton(-1), stepButton(1)],
      body: el('div', { class: 'oc-sheet__body oc-peek-body' }, [
        statusChips(key, { settings, problems, progress, ability }),
        statement,
      ]),
      onClose: () => {
        if (sheet === opened) {
          sheet = null;
          document.documentElement.classList.remove('oc-peek-open');
        }
      },
    });
    opened.element.append(
      el('div', { class: 'oc-sheet__foot' }, [
        el('a', { class: 'oc-button oc-button--primary', href }, 'Open problem'),
        el('a', { class: 'oc-button', href: href.replace('/problem/', '/submit/') }, 'Submit'),
        el('span', { class: 'oc-peek-open-hint' }, [el('kbd', { class: 'oc-kbd' }, '↵'), 'open']),
      ]),
    );
    sheet = opened;
    opened.element.classList.add('oc-peek-sheet');
    document.documentElement.classList.add('oc-peek-open');
    try {
      let copy = statements.get(href);
      if (!copy) {
        const address = new URL(href, location.origin);
        if (address.origin !== location.origin) throw new Error('not a Codeforces address');
        const page = await askCodeforces(address.href, { askedBy: 'press' }, (response) => response.text());
        const fetched = new DOMParser().parseFromString(page, 'text/html').querySelector('.problem-statement');
        if (!fetched) throw new Error('no statement');
        fetched.querySelector('.header .title')?.remove();
        copy = inertCopy(fetched, location.origin);
        statements.set(href, copy);
      }
      if (sheet !== opened) return;
      statement.replaceChildren(copy.cloneNode(true));
      requestTypeset(SHEET_BODY_ID);
    } catch {
      statement.replaceChildren(
        el('div', { class: 'oc-empty' }, [
          el('div', { class: 'oc-empty__title' }, 'Could not load the statement'),
          el('div', { class: 'oc-empty__text' }, 'Press Enter to open the page.'),
        ]),
      );
    }
  }

  function closeSheet(): void {
    sheet?.close();
  }

  void whenDocumentReady().then(async () => {
    settings = await getSettings();
    const table = document.querySelector('table.problems');
    if (!table) return;
    rows = [...table.querySelectorAll('tr')].filter((tr) => tr.querySelector(PROBLEM_LINK));
    if (!rows.length) return;
    void loadMeta();
    const key = (label: string): HTMLElement => el('kbd', { class: 'oc-kbd' }, label);
    const action = (label: string): HTMLElement => el('span', { class: 'oc-peek-hint__label' }, label);
    const hint = el('div', { class: 'oc oc-peek-hint' }, [
      key('j'),
      key('k'),
      action('move'),
      key('Space'),
      action('peek'),
      key('↵'),
      action('open'),
    ]);
    const placeHint = (): boolean => {
      const tools = document.querySelector('.oc-head__tools');
      tools?.append(hint);
      return !!tools;
    };
    const peekButtons: HTMLElement[] = [];
    for (const [i, tr] of rows.entries()) {
      const button = el(
        'button',
        {
          class: 'oc oc-button oc-button--ghost oc-button--icon oc-button--xs oc-peek-btn',
          'aria-label': 'Peek at the statement',
          onclick: (event) => {
            event.preventDefault();
            focusRow(i);
            void openSheet();
          },
        },
        eyeIcon(),
      );
      const nameCell = columnCell(tr, 'name') ?? tr.querySelector(PROBLEM_LINK)?.closest('td');
      if (!nameCell) continue;
      problemRowTools(nameCell).prepend(button);
      peekButtons.push(button);
    }
    followKeyHints((shown) => {
      for (const button of peekButtons) button.title = `Peek at the statement${shown ? ' (Space)' : ''}`;
      if (!shown) hint.remove();
      else if (!hint.isConnected && !placeHint()) {
        (table.closest('.datatable') ?? table).before(hint);
        requestAnimationFrame(() => {
          if (hint.isConnected) placeHint();
        });
      }
    });
  });

  followSingleKeySetting();
  document.addEventListener(
    'keydown',
    (event) => {
      if (!rows.length || event.metaKey || event.ctrlKey || event.altKey) return;
      // Before the look for overlays, which searches the page and would cost every key typed into a field.
      if (!sheet && focusOwnsListKeys(focusedElement())) return;
      if (isKeyboardOverlayOpen(sheet?.element)) return;
      if (event.key === 'Escape' && sheet) {
        event.preventDefault();
        closeSheet();
        return;
      }
      if (focusOwnsListKeys(focusedElement())) return;
      // The open sheet names its arrows and Enter as its own controls, so they stay without single-key shortcuts.
      if (!isSingleKeyPress(event) && !(sheet && event.key.length > 1)) return;
      const key = shortcutKey(event);
      if (key === 'j' || (sheet && event.key === 'ArrowDown')) {
        event.preventDefault();
        focusRow(Math.min(rows.length - 1, at + 1));
        if (sheet) void openSheet();
      } else if (key === 'k' || (sheet && event.key === 'ArrowUp')) {
        event.preventDefault();
        focusRow(Math.max(0, at - 1));
        if (sheet) void openSheet();
      } else if (event.key === ' ' && at >= 0) {
        event.preventDefault();
        if (sheet) closeSheet();
        else void openSheet();
      } else if (event.key === 'Enter' && at >= 0) {
        event.preventDefault();
        const row = rows[at];
        if (row) location.href = linkOf(row);
      }
    },
    true,
  );
}

/** Keyboard row navigation and a statement peek on problem lists: the problemset and contest pages. */
export const problemPeek: ContentFeature = {
  name: 'problem-peek',
  topFrameOnly: true,
  matches: (url) => isProblemsetListPath(url.pathname) || parseContestListRoute(url.pathname) !== null,
  start: startProblemPeek,
};
