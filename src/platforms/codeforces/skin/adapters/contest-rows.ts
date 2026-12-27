import { el } from '@/core/dom/create-element';
import { addUnratedAllowed, drawContestCard } from '@/platforms/codeforces/components/contest-card/contest-cards';
import { showPageCount } from '@/platforms/codeforces/components/contest-grid';
import { contestsHeld, contestsRunning, isShortContestList } from '@/platforms/codeforces/contests-layout';
import { readSolvedCount, solvedCountText } from '@/platforms/codeforces/my-contests';
import { isColumnChoiceEmpty, kindOfTable } from '@/platforms/codeforces/table-column-choice';
import { COLUMN_ATTRIBUTE, columnCell } from '@/platforms/codeforces/table-columns';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import type { SkinAdapter } from './adapter';
import { startOfRow } from './contest-dates';

const LIST_PAGES = /^\/(?:contests|gyms)(?:\/|$)|^\/group\/[^/]+\/contests\/?$/;
const TRAILING_ARROW = /\s*»\s*$/;
const TRAILING_GROUP = /^(.*?)\s*(\([^()]*\))$/;
const COUNT = /^x(\d+)$/;
const REGISTERED = /registration completed|registered/i;
const OPENS_LATER = /before registration|до (?:начала )?регистрации/i;

type Undo = () => void;
const undoByRow = new WeakMap<HTMLElement, Undo[]>();

function moveTo(node: Node, parent: Node, before: Node | null, undo: Undo[]): void {
  const mark = (node.ownerDocument ?? document).createComment('oc');
  node.parentNode?.replaceChild(mark, node);
  parent.insertBefore(node, before);
  undo.push(() => {
    mark.parentNode?.replaceChild(node, mark);
  });
}

/** The people stand after the length, unless the person has chosen an order for this table. */
function moveWriters(writers: Element, length: Element, undo: Undo[]): void {
  const table = writers.closest('table');
  if (table && kindOfTable(table) === 'contests' && !isColumnChoiceEmpty('contests')) return;
  const next = writers.nextSibling;
  length.after(writers);
  undo.push(() => {
    // The columns can be back in the order of Codeforces already (skin/adapters/table-columns.ts).
    if (writers.nextElementSibling?.getAttribute(COLUMN_ATTRIBUTE) !== 'start') next?.before(writers);
  });
}

function wrap(nodes: Node[], wrapper: HTMLElement, undo: Undo[]): void {
  const first = nodes[0];
  if (!first?.parentNode) return;
  first.parentNode.insertBefore(wrapper, first);
  for (const node of nodes) wrapper.append(node);
  undo.push(() => {
    wrapper.replaceWith(...wrapper.childNodes);
  });
}

function setText(node: Text, value: string, undo: Undo[]): void {
  const original = node.nodeValue ?? '';
  node.nodeValue = value;
  undo.push(() => {
    node.nodeValue = original;
  });
}

function mark(element: Element, name: string, value: string, undo: Undo[]): void {
  element.setAttribute(name, value);
  undo.push(() => {
    element.removeAttribute(name);
  });
}

function stripArrow(link: Element, undo: Undo[]): void {
  for (const node of link.childNodes) {
    if (node instanceof Text && TRAILING_ARROW.test(node.nodeValue ?? '')) {
      setText(node, (node.nodeValue ?? '').replace(TRAILING_ARROW, ''), undo);
    }
  }
}

/** Shows a short label on a row action that repeats in every row; the full words stay its accessible name and title. */
function shortLabel(link: Element, label: string, undo: Undo[]): void {
  const full = link.textContent.replace(/\s+/g, ' ').trim();
  const text = [...link.childNodes].find(
    (node): node is Text => node instanceof Text && Boolean(node.nodeValue?.trim()),
  );
  if (!text || full === label) return;
  mark(link, 'aria-label', full, undo);
  if (!link.hasAttribute('title')) mark(link, 'title', full, undo);
  setText(text, label, undo);
}

/** Words right before a countdown ("Before start", "Running") only name it. Other words tell something of their own. */
function labelOf(words: ChildNode): '' | 'over' {
  let next = words.nextSibling;
  while (next instanceof Text && !next.data.trim()) next = next.nextSibling;
  const namesCountdown = next instanceof Element && (next.matches('.countdown') || next.querySelector('.countdown'));
  return namesCountdown ? '' : 'over';
}

/** Wraps the bare text of the state cell, so the stylesheet can hide or place it. */
function wrapLabels(cell: Element, undo: Undo[]): void {
  for (const node of [...cell.childNodes]) {
    if (node instanceof Text && node.nodeValue?.trim()) {
      const span = cell.ownerDocument.createElement('span');
      span.setAttribute('data-oc-contest-label', labelOf(node));
      wrap([node], span, undo);
    }
  }
}

function kindOf(row: HTMLElement): 'upcoming' | 'past' | 'gym' {
  if (columnCell(row, 'name')?.querySelector('a[href^="/gym/"]')) return 'gym';
  return row.closest('.contests-table') && !row.querySelector('.countdown') ? 'past' : 'upcoming';
}

const HEAD_LABELS = {
  upcoming: { state: 'Countdown', action: 'Registration' },
  past: { state: 'Solved', action: 'Actions' },
  mixed: { state: 'State', action: 'Actions' },
  gym: { state: 'Difficulty', action: 'Actions' },
} as const;

/** The state of a contest that is over is no countdown and no solved count, so a short page has the heads for both. */
function headLabels(table: Element, kind: 'upcoming' | 'past' | 'gym'): { state: string; action: string } {
  if (kind === 'gym') return HEAD_LABELS.gym;
  const held = contestsHeld(table);
  return HEAD_LABELS[held === 'past' && isShortContestList(table) ? 'mixed' : held];
}

function adaptHead(row: HTMLElement, kind: 'upcoming' | 'past' | 'gym', countTitle: string, undo: Undo[]): void {
  const table = row.closest('table');
  if (!table || table.hasAttribute('data-oc-contest-table')) return;
  // What the table holds, not where it stands: during a round the running contest is in the table of the past ones.
  mark(table, 'data-oc-contest-table', kind === 'gym' ? 'gym' : contestsHeld(table), undo);
  const head = [...table.querySelectorAll('tr')].find((tr) => tr.querySelector(':scope > th'));
  if (!head) return;
  const cells = [...head.querySelectorAll<HTMLElement>(':scope > th')];
  cells.forEach((cell) => {
    const column = cell.getAttribute(COLUMN_ATTRIBUTE) ?? '';
    // The cell of the writers holds the count of people once the writers stand under the name.
    const name = column === 'writers' ? 'count' : column;
    mark(cell, 'data-oc-contest-head', name, undo);
    if ((name === 'state' || name === 'action') && !cell.textContent.trim()) {
      const isRunningOnly = kind !== 'gym' && contestsRunning(table) === 'all';
      const label = name === 'action' && isRunningOnly ? 'Actions' : headLabels(table, kind)[name];
      const blank = [...cell.childNodes].find((node): node is Text => node instanceof Text);
      if (blank) setText(blank, label, undo);
      else {
        cell.append(label);
        const added = cell.lastChild;
        undo.push(() => {
          added?.remove();
        });
      }
    }
    const width = cell.style.width;
    if (width) {
      cell.style.removeProperty('width');
      undo.push(() => {
        cell.style.width = width;
      });
    }
  });
  if (kind === 'gym') return;
  const writers = columnCell(head, 'writers');
  const length = columnCell(head, 'length');
  if (!writers || !length) return;
  moveWriters(writers, length, undo);
  const label = [...writers.childNodes].find((node): node is Text => node instanceof Text);
  if (label && countTitle) setText(label, countTitle, undo);
}

export const contestUnratedAllowed: SkinAdapter = {
  name: 'contest-unrated-allowed',
  selector: 'tr[data-contestid] .unrated-allowed',
  reason: "Codeforces' script adds the note after the row is drawn, and on a phone the row has no column for it.",
  looks: 'skinned',
  adapt: addUnratedAllowed,
};

/**
 * Brings a contest, past contest or gym row to the mock's anatomy: the name as a link with the division quiet, the
 * writers (or the gym facts) as a second line under it, the registered count in its own column, the countdown
 * without its label, and one action at the right end of the row.
 */
export const contestRows: SkinAdapter = {
  name: 'contest-rows',
  selector: 'tr[data-contestid]',
  reason:
    'Codeforces puts the name, Enter and Virtual links in one cell, the writers in their own column and the count beside Register in another; the mock places them in different columns, which needs moved nodes.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => LIST_PAGES.test(url.pathname),
  adapt(row) {
    if (undoByRow.has(row)) return;
    const undo: Undo[] = [];
    undoByRow.set(row, undo);
    const kind = kindOf(row);
    const name = columnCell(row, 'name');
    const writers = kind === 'gym' ? null : columnCell(row, 'writers');
    const [start, length, state, action] = ['start', 'length', 'state', 'action'].map((column) =>
      columnCell(row, column),
    );
    if (!name || !start || !length || !state || !action) return;
    const doc = row.ownerDocument;
    mark(row, 'data-oc-contest-row', kind, undo);
    mark(name, 'data-oc-contest-cell', 'name', undo);
    mark(start, 'data-oc-contest-cell', 'start', undo);
    mark(length, 'data-oc-contest-cell', 'length', undo);
    mark(state, 'data-oc-contest-cell', 'state', undo);
    mark(action, 'data-oc-contest-cell', 'action', undo);

    const links = [...name.querySelectorAll(':scope > a')];
    const enter = links.find((link) => !link.getAttribute('href')?.endsWith('/virtual'));
    const virtual = links.find((link) => link.getAttribute('href')?.endsWith('/virtual'));
    const title = [...name.childNodes].filter((node) => node instanceof Text && node.nodeValue?.trim());
    const head = doc.createElement('div');
    head.setAttribute('data-oc-contest-title', '');
    name.prepend(head);
    undo.push(() => {
      head.remove();
    });
    const nameLink = doc.createElement(enter ? 'a' : 'span');
    nameLink.setAttribute('data-oc-contest-name', '');
    if (enter) nameLink.setAttribute('href', enter.getAttribute('href') ?? '');
    for (const node of title) moveTo(node, nameLink, null, undo);
    head.append(nameLink);
    nameLink.setAttribute('title', nameLink.textContent.replace(/\s+/g, ' ').trim());
    const lastText = [...nameLink.childNodes].reverse().find((node): node is Text => node instanceof Text);
    const group = TRAILING_GROUP.exec(lastText?.nodeValue?.trim() ?? '');
    if (lastText && group?.[1] && group[2]) {
      setText(lastText, `${group[1]} `, undo);
      const division = doc.createElement('span');
      division.setAttribute('data-oc-contest-division', '');
      division.textContent = group[2];
      nameLink.append(division);
      undo.push(() => {
        division.remove();
      });
    }

    const sub = doc.createElement('div');
    sub.setAttribute('data-oc-contest-sub', '');
    if (writers) {
      for (const node of [...writers.childNodes]) {
        if (node instanceof Element || node.nodeValue?.trim()) moveTo(node, sub, null, undo);
      }
    } else {
      for (const fact of [...action.querySelectorAll(':scope > div.small')]) moveTo(fact, sub, null, undo);
    }
    if (sub.textContent.trim()) {
      head.append(sub);
      undo.push(() => {
        sub.remove();
      });
    }

    const count = action.querySelector(':scope > a.contestParticipantCountLinkMargin');
    if (writers) {
      mark(writers, 'data-oc-contest-cell', 'count', undo);
      moveWriters(writers, length, undo);
      if (count) {
        moveTo(count, writers, null, undo);
        const number = [...count.childNodes].find(
          (node): node is Text => node instanceof Text && COUNT.test(node.nodeValue?.trim() ?? ''),
        );
        const digits = COUNT.exec(number?.nodeValue?.trim() ?? '')?.[1];
        if (number && digits) setText(number, Number(digits).toLocaleString('en-US'), undo);
      }
    }
    adaptHead(row, kind, count?.getAttribute('title') ?? '', undo);

    wrapLabels(state, undo);
    const running = enter?.classList.contains('red-link') === true;
    for (const div of state.querySelectorAll(':scope > div')) {
      if (div.querySelector('a'))
        mark(div, 'data-oc-contest-standings', div.querySelector('.countdown') ? 'with-state' : '', undo);
      else if (!div.querySelector('.countdown')) {
        // After the round only these words say what goes on, such as "System testing: 38%".
        const label = div.matches('.notice') ? '' : labelOf(div);
        mark(div, 'data-oc-contest-label', label, undo);
        const size = div.getAttribute('style');
        if (!label || size === null) continue;
        // The page writes a size in the element, smaller than any text of Overclock.
        div.removeAttribute('style');
        undo.push(() => {
          div.setAttribute('style', size);
        });
      }
    }
    if (running) mark(state, 'data-oc-contest-live', '', undo);

    for (const div of action.querySelectorAll(':scope > div')) {
      if (div.querySelector('img')) {
        mark(div, 'data-oc-contest-stars', '', undo);
        moveTo(div, state, null, undo);
      } else if (!div.classList.contains('unrated-allowed')) mark(div, 'data-oc-contest-note', '', undo);
    }
    const opens = [...action.childNodes].filter(
      (node) =>
        (node instanceof Text && Boolean(node.nodeValue?.trim())) ||
        (node instanceof Element && node.matches('span.countdown')),
    );
    if (opens.length) {
      const span = doc.createElement('span');
      span.setAttribute('data-oc-contest-opens', '');
      wrap(opens, span, undo);
    }
    const register = action.querySelector(':scope > a.red-link, :scope > a[href^="/contestRegistration/"]');
    const label = action.querySelector(':scope > .welldone, :scope > span[data-oc-contest-opens]');
    // The class and the bare countdown say it in every interface language; the words cover markup without them.
    const registered =
      !register && label !== null && (label.matches('.welldone') || REGISTERED.test(label.textContent));
    const opensLater =
      label !== null &&
      (OPENS_LATER.test(label.textContent) || (!running && label.querySelector('.countdown') !== null));
    if (registered) mark(label, 'data-oc-contest-registered', '', undo);
    // Its words say when registration opens. A button that nobody can press would add nothing.
    else if (!register && opensLater && kind === 'upcoming') mark(label, 'data-oc-contest-waits', '', undo);
    if (register) {
      mark(register, 'data-oc-contest-act', running ? 'hidden' : 'register', undo);
      stripArrow(register, undo);
    }
    if (enter && (running || kind === 'gym')) {
      mark(enter, 'data-oc-contest-act', running ? 'enter-primary' : 'enter', undo);
      stripArrow(enter, undo);
      moveTo(enter, action, action.firstChild, undo);
    } else if (enter) {
      mark(enter, 'data-oc-contest-act', 'hidden', undo);
    }
    const standings = state.querySelector(':scope > div[data-oc-contest-standings] > a');
    if (standings) {
      mark(standings, 'data-oc-contest-act', 'standings', undo);
      if (kind !== 'upcoming') shortLabel(standings, 'Standings', undo);
      moveTo(standings, action, null, undo);
    }
    if (virtual) {
      mark(virtual, 'data-oc-contest-act', 'virtual', undo);
      stripArrow(virtual, undo);
      shortLabel(virtual, 'Virtual', undo);
      moveTo(virtual, action, null, undo);
    }
    const acts = [
      ...action.querySelectorAll(
        ':scope > [data-oc-contest-act], :scope > span[data-oc-contest-opens], :scope > [data-oc-contest-registered]',
      ),
    ];
    if (acts.length) {
      const group = doc.createElement('span');
      group.setAttribute('data-oc-contest-actions', '');
      wrap(acts, group, undo);
    }
    if (!writers) return;
    const when = startOfRow(start);
    drawContestCard(
      {
        row,
        past: kind === 'past',
        nameLink,
        title: head,
        writers: sub,
        length,
        count: writers,
        state,
        action,
        running,
        day: when ? `${when.day}${when.far ? `, ${when.year}` : ''}` : '',
        clock: when?.clock ?? '',
        iso: when?.iso ?? '',
      },
      undo,
    );
  },
  revert(row) {
    const undo = undoByRow.get(row);
    if (!undo) return;
    undoByRow.delete(row);
    for (const step of undo.reverse()) step();
  },
};

const TO_ALL_CONTESTS = /^\/contests\/?(?:\?.*)?$/;
const ARROW_ICON = ['M5 12h14', 'm13 6 6 6-6 6'];
const buttonOfNote = new WeakMap<Element, Element>();

/**
 * The short page of a round leads to the full list only in a sentence under its table: "* To view the complete list,
 * click the link." It becomes a button in the title row, before the layouts, where it moves nothing that is drawn.
 */
export const contestsToAll: SkinAdapter = {
  name: 'contests-to-all',
  selector: '.contestList div.notice.small',
  reason: 'A stylesheet cannot move a link out of a sentence into the title row.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => LIST_PAGES.test(url.pathname),
  adapt(note) {
    if (buttonOfNote.has(note) || note.closest('tr')) return;
    const href = [...note.querySelectorAll('a')]
      .map((link) => link.getAttribute('href') ?? '')
      .find((address) => TO_ALL_CONTESTS.test(address));
    const tools = document.querySelector('.oc-head__tools');
    if (!href || !tools) return;
    const button = el('a', { class: 'oc-button oc-button--sm oc-contests-all', href }, [
      'All contests',
      lineIcon(ARROW_ICON, 14),
    ]);
    tools.prepend(button);
    buttonOfNote.set(note, button);
    note.setAttribute('data-oc-contests-to-all', '');
  },
  revert(note) {
    buttonOfNote.get(note)?.remove();
    buttonOfNote.delete(note);
    note.removeAttribute('data-oc-contests-to-all');
  },
};

const LIST_WAITS_ATTRIBUTE = 'data-oc-contest-list-waits';
const UPCOMING_LIST = '.contestList > .datatable, .contestList > .contests-table:not(.datatable ~ div) > .datatable';

/**
 * The list of upcoming contests gets the card of the next contest over its rows once the parser closes it, so a page
 * that is painted in the middle of the list would show Codeforces' rows and then move them down.
 */
export const contestListWaits: SkinAdapter = {
  name: 'contest-list-waits',
  selector: UPCOMING_LIST,
  reason: 'A stylesheet cannot tell that the rows of a list are still arriving.',
  looks: 'skinned',
  matches: (url) => LIST_PAGES.test(url.pathname),
  adapt(list) {
    if (document.readyState === 'loading') list.setAttribute(LIST_WAITS_ATTRIBUTE, '');
  },
  revert(list) {
    list.removeAttribute(LIST_WAITS_ATTRIBUTE);
  },
};

/** Shows the list in the task that also draws its rows, whether they could be drawn or not. */
export const contestListDrawn: SkinAdapter = {
  name: 'contest-list-drawn',
  selector: UPCOMING_LIST,
  reason: contestListWaits.reason,
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => LIST_PAGES.test(url.pathname),
  adapt(list) {
    list.removeAttribute(LIST_WAITS_ATTRIBUTE);
  },
};

/**
 * Turns the signed-in user's "Solved: 1 out of 6" line, which Codeforces appends to a past row after load, into a
 * short mark ("1/6") with the full sentence as its title, so the row keeps its height when the line arrives.
 */
export const contestSolvedMark: SkinAdapter = {
  name: 'contest-solved-mark',
  selector: 'tr[data-contestid] > td.state > div.notice',
  reason:
    'Codeforces writes the solved count as a sentence under the standings link after a request finishes; the short mark needs new text, which a stylesheet cannot write.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => LIST_PAGES.test(url.pathname),
  adapt(note) {
    if (note.hasAttribute('data-oc-contest-solved')) return;
    const original = note.textContent;
    const count = readSolvedCount(original);
    if (!count) return;
    note.setAttribute('data-oc-contest-solved', count.solved === count.total ? 'all' : 'some');
    note.setAttribute('data-oc-contest-solved-text', original);
    note.setAttribute('title', original.trim());
    note.textContent = solvedCountText(count);
    // The column of a short page without a state has something to say now.
    note.closest('table')?.removeAttribute('data-oc-contest-no-state');
    const contestId = Number(note.closest<HTMLElement>('tr')?.dataset.contestid);
    if (contestId) showPageCount(contestId, count);
  },
  revert(note) {
    const original = note.getAttribute('data-oc-contest-solved-text');
    if (original === null) return;
    note.textContent = original;
    for (const name of ['data-oc-contest-solved', 'data-oc-contest-solved-text', 'title']) note.removeAttribute(name);
  },
};
