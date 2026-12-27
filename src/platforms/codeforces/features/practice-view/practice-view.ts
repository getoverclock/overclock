import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { continueLine, runningRun } from '@/platforms/codeforces/practice/continue-line';
import type { PracticeChoice } from '@/platforms/codeforces/practice/practice-choices';
import type { PracticeLog } from '@/platforms/codeforces/practice/practice-log';
import type { PracticeFrame, PracticeLoad, PracticeStatus } from '@/platforms/codeforces/practice/practice-sources';
import { onProblemIdFormChanged } from '@/platforms/codeforces/problem-id';
import { problemUrl } from '@/platforms/codeforces/problem-url';
import { attachHoverTooltip } from '@/platforms/codeforces/ui/hover-tooltip';
import { markLegend, showNoteInLegend } from '@/platforms/codeforces/ui/problem-mark';

import { createAside } from './aside';
import { FILTERS } from './frame';
import { createHead } from './head';
import { listenForKeys } from './keys';
import { addDays, continueWords, dayOf, splitKey } from './labels';
import { coverPage } from './layer';
import { createLogList } from './log-list';
import type { NoteFacts, OpenPracticeView, PracticeView } from './practice-view-host';
import { contestProblemUrl, contestUrl, type RowContext } from './rows';
import { emptyCard, errorCard, loadingShape, nothingHere, signedOutCard, staleNotice } from './states';
import { type Filter, filteredDays, stepEnd, timeline } from './timeline';

const SCROLL_KEY = 'oc-practice-scroll';
const OPEN_STEP = 50;
/** Earlier days are added when the reader is this near the end of the log. */
const NEAR_END = '600px';
const MINUTE_MS = 60_000;
/** Under this width the marks of a contest wrap, so a row grows when its missing problems arrive. */
const WRAPPING_MARKS_PX = 652;
/** A planned day shows on its row until it is this long gone. */
const PLAN_SHOWN_DAYS = 6;
/** The first paint draws at most this many cards of the log. */
const MAX_FRAME_CARDS = 8;

const END_WORDS: Readonly<Record<Exclude<Filter, 'open'>, string>> = {
  all: 'First day in your log',
  contests: 'First contest in your log',
  problems: 'First problem in your log',
};

interface Place {
  readonly top: number;
  readonly lastDay: string;
}

function readPlace(): Place | null {
  try {
    const place = JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? 'null') as Partial<Place> | null;
    return typeof place?.top === 'number' && typeof place.lastDay === 'string'
      ? { top: place.top, lastDay: place.lastDay }
      : null;
  } catch {
    return null;
  }
}

function storePlace(place: Place): void {
  try {
    sessionStorage.setItem(SCROLL_KEY, JSON.stringify(place));
  } catch {
    // The site may block storage; the view then opens at the top.
  }
}

/** The log with the notes as they are now. A note on a problem the log does not hold waits for the next load. */
function withNotes(log: PracticeLog, { keys, notReviewed }: NoteFacts): PracticeLog {
  const marked = <T extends { readonly key: string; readonly hasNote: boolean }>(item: T): T =>
    item.hasNote === keys.has(item.key) ? item : { ...item, hasNote: !item.hasNote };
  return {
    ...log,
    days: log.days.map((day) => ({
      ...day,
      items: day.items.map((item) =>
        item.type === 'problem' ? marked(item) : { ...item, marks: item.marks.map(marked) },
      ),
    })),
    open: log.open.map(marked),
    notes: { total: keys.size, notReviewed },
  };
}

/** One surface for the life of the page: its tooltip adds listeners and a popover that nothing removes. */
let surface: HTMLElement | null = null;
function viewSurface(): HTMLElement {
  if (!surface) {
    surface = el('main', { class: 'oc oc-practice', 'aria-label': 'My practice' });
    attachHoverTooltip(surface);
  }
  return surface;
}

/** Opens the view over the page, drawn from the stored snapshot, and then loads what is new. */
export const openPracticeView: OpenPracticeView = (host): PracticeView => {
  const closed = new AbortController();
  const { signal } = closed;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  let { settings, choices, ui } = host;
  let log = host.snapshot?.value ?? null;
  let notes: NoteFacts | null = null;
  let status: PracticeStatus = { loadedAt: host.snapshot?.at ?? null, stale: false, error: null };
  let filter: Filter = host.ui.filter;
  /** The oldest day drawn. A day, not a count, so fresh days on top push nothing out at the end. */
  let lastDay: string | null = null;
  let openShown = OPEN_STEP;
  let place = host.isReturn ? readPlace() : null;
  let load: PracticeLoad | null = null;
  let loading = new AbortController();
  const drawnLate = new Set<string>();
  /** Submissions, contests and the problemset are in, or will not come. */
  let isSettled = false;
  /** On a first visit the Continue line comes after the log, so its room is there from the start. */
  const keepsNextRoom = host.snapshot === null && host.handle !== '';
  const seenContests = new Set<number>();
  const reloadedAfterEnd = new Set<string>();

  const root = viewSurface();

  // ---------- Parts ----------

  const head = createHead({ reload, close: host.leave, openKeys: host.openKeys, showDay });
  const openNote = (key: string): void => {
    host.emitPageEvent('oc-open-notes', { key });
  };
  const aside = createAside({
    showAllOpen: () => {
      setFilter('open');
      root.scrollTo({ top: 0 });
    },
    openNotes: (mode) => {
      host.emitPageEvent('oc-open-notes', mode ? { mode } : null);
    },
  });

  const listWhenSeen = new IntersectionObserver(
    (seen) => {
      const ids = seen.flatMap(({ isIntersecting, target }) => {
        if (!isIntersecting) return [];
        listWhenSeen.unobserve(target);
        return [Number((target as HTMLElement).dataset.contest)];
      });
      if (!ids.length) return;
      for (const id of ids) seenContests.add(id);
      load?.showContests(ids);
    },
    { root },
  );
  const list = createLogList((row) => {
    listWhenSeen.observe(row);
  });

  const openCount = el('span', { class: 'oc-practice__segment-count' });
  const segments = FILTERS.map(([value, label]) =>
    el(
      'button',
      {
        type: 'button',
        'aria-pressed': 'false',
        onclick: byUser(() => {
          setFilter(value);
        }),
      },
      value === 'open' ? [label, openCount] : label,
    ),
  );
  const legend = markLegend('oc-practice__legend');
  const tools = el('div', { class: 'oc-practice__tools' }, [
    el('div', { class: 'oc-segmented oc-segmented--sm', role: 'group', 'aria-label': 'Show' }, segments),
    legend,
  ]);
  const next = el('div', { class: 'oc-practice__next' });
  const endLabel = el('span', { class: 'oc-practice__divider-label' });
  const end = el('div', { class: 'oc-practice__divider oc-practice__log-end' }, endLabel);
  const more = el('button', { type: 'button', class: 'oc-button oc-practice__more', onclick: showMore });
  const allContests = el('a', { class: 'oc-practice__all-contests', href: '/contests' }, 'All contests');
  const legendBelow = markLegend('oc-practice__legend oc-practice__legend--below');
  /** The notice or the card of a state, above the log. */
  const stateSlot = el('div', { class: 'oc-practice__slot' });
  const nothingSlot = el('div', {});
  const logColumn = el('div', { class: 'oc-practice__log' }, [
    stateSlot,
    tools,
    next,
    list.element,
    nothingSlot,
    more,
    end,
    allContests,
    legendBelow,
  ]);
  const columns = el('div', { class: 'oc-practice__columns' }, [logColumn, aside.element]);
  /** The filters are the log's own row, lent to the shape until there is a log. They have nothing to filter before. */
  const shape = host.snapshot ? null : loadingShape(settings.practiceLeftOpen, tools);
  const markPressed = (): void => {
    segments.forEach((segment, i) => {
      segment.setAttribute('aria-pressed', (FILTERS[i]?.[0] === filter).toString());
    });
  };
  if (shape) {
    markPressed();
    tools.inert = true;
    legend.hidden = true;
  }
  const page = el('div', { class: 'oc-practice__page' }, [head.element, ...(shape ? [shape] : []), columns]);

  const growNearEnd = new IntersectionObserver(
    (seen) => {
      if (seen.at(-1)?.isIntersecting) showMore();
    },
    { root, rootMargin: `0px 0px ${NEAR_END} 0px` },
  );

  // ---------- Drawing ----------

  let drawnSlot = '';
  let drawnNext = '';
  let drawnNothing = '';

  const tryAgain = (): void => {
    reload();
  };

  function drawSlot(shownLog: PracticeLog): 'log' | 'card' {
    const isEmpty = shownLog.days.length === 0 && shownLog.open.length === 0;
    const form = !host.handle
      ? isEmpty
        ? 'signed-out/empty'
        : 'signed-out'
      : status.error !== null
        ? `error/${status.error}`
        : status.stale
          ? `stale/${(status.loadedAt ?? 0).toString()}`
          : isEmpty
            ? 'empty'
            : '';
    if (form !== drawnSlot) {
      drawnSlot = form;
      const node = !host.handle
        ? signedOutCard(!isEmpty)
        : form === 'empty'
          ? emptyCard()
          : status.error !== null
            ? errorCard(status.error, tryAgain)
            : form
              ? staleNotice(status.loadedAt ?? 0, tryAgain)
              : null;
      stateSlot.replaceChildren(...(node ? [node] : []));
    }
    return isEmpty ? 'card' : 'log';
  }

  function drawNext(shownLog: PracticeLog, nowMs: number): void {
    const today = dayOf(new Date(nowMs));
    const line = filter === 'open' ? null : continueLine(shownLog, choices, nowMs);
    const hasRoom = keepsNextRoom && filter !== 'open' && shownLog.days.length > 0 && status.error === null;
    next.hidden = !line && !hasRoom;
    next.toggleAttribute('data-empty', !line);
    next.toggleAttribute('data-room', keepsNextRoom);
    if (!line) {
      drawnNext = '';
      next.replaceChildren();
      return;
    }
    const { sentence, button } = continueWords(line, today, nowMs);
    const href =
      line.type === 'running'
        ? contestUrl(line.run.contestId)
        : line.item.contestName
          ? contestProblemUrl(line.item.key)
          : problemUrl(splitKey(line.item.key));
    const signature = [sentence, button, href].join('\n');
    if (signature === drawnNext) return;
    drawnNext = signature;
    const hadFocus = next.contains(document.activeElement);
    const key = line.type === 'problem' ? line.item.key : null;
    const go = el('a', { class: 'oc-button oc-button--sm', href }, button);
    next.replaceChildren(
      el('span', {}, sentence),
      el('span', { class: 'oc-practice__next-actions' }, [
        key &&
          el(
            'button',
            {
              type: 'button',
              class: 'oc-button oc-button--ghost oc-button--sm',
              'data-tip': 'Name another problem. This one comes back when you work on it again',
              'aria-label': `Skip ${key}`,
              onclick: byUser(() => {
                choose(key, { at: Date.now() });
                host.count('practice.skip');
              }),
            },
            'Skip',
          ),
        go,
      ]),
    );
    if (hadFocus) go.focus({ preventScroll: true });
  }

  function draw(isPatch = false): void {
    const now = new Date();
    const today = dayOf(now);
    const isHeld = host.snapshot === null && !isSettled && root.clientWidth < WRAPPING_MARKS_PX;
    const shownLog = isHeld ? null : log;
    if (shownLog && shape?.isConnected) {
      shape.remove();
      stateSlot.after(tools);
      tools.inert = false;
    }
    columns.hidden = shownLog === null;
    head.draw(shownLog, today, settings.practiceStrip);
    head.setLoadedAt(status.loadedAt);
    if (!log || !shownLog) return;

    const context: RowContext = {
      settings,
      today,
      nowMs: now.getTime(),
      openNote,
      retryOf,
      setRetry,
      drawnLate,
    };
    const settingsKey = [
      settings.ratingDisplay,
      settings.revealAfterSolve,
      settings.practiceFacts,
      settings.favouriteIcon,
    ].join('/');
    const options = { context, settingsKey, isPatch };
    const hasLog = drawSlot(log) === 'log';
    tools.hidden = !hasLog;
    drawNext(log, now.getTime());
    markPressed();
    openCount.textContent = log.openRecent ? log.openRecent.toString() : '';

    const days = filter === 'open' ? [] : filteredDays(log, filter);
    let hasMore: boolean;
    if (filter === 'open') {
      list.drawOpen(log.open.slice(0, openShown), options);
      hasMore = log.open.length > openShown;
    } else {
      const canRestore = place !== null && log.complete;
      if (canRestore && place && (!lastDay || place.lastDay < lastDay)) lastDay = place.lastDay;
      lastDay ??= days[stepEnd(days, 0, 2) - 1]?.day ?? null;
      list.drawDays(lastDay ? timeline(log, days, lastDay, today) : [], options);
      hasMore = lastDay !== null && (days.at(-1)?.day ?? lastDay) < lastDay;
    }
    const isBare = filter === 'open' ? !log.open.length : !days.length;
    // A stored log is only the newest part, so it cannot say that nothing fits the filter.
    const nothing = hasLog && isBare && log.complete ? filter : '';
    if (nothing !== drawnNothing) {
      drawnNothing = nothing;
      nothingSlot.replaceChildren(...(nothing ? [nothingHere(nothing)] : []));
    }
    more.hidden = !hasMore;
    more.textContent = filter === 'open' ? `Show ${OPEN_STEP.toString()} more` : 'Show earlier days';
    allContests.hidden = filter !== 'contests' || hasMore || !hasLog;
    end.hidden = filter === 'open' || hasMore || !log.complete || !days.length;
    if (filter !== 'open') endLabel.textContent = END_WORDS[filter];
    const hasMarks = days.some((day) => day.items.some((item) => item.type === 'contest'));
    legend.hidden = legendBelow.hidden = !hasMarks;
    const hasNotedMark = list.element.querySelector('.oc-mark[data-note]') !== null;
    showNoteInLegend(legend, hasNotedMark);
    showNoteInLegend(legendBelow, hasNotedMark);

    const hasAside = aside.draw(log, context, settingsKey, host.handle !== '') && hasLog && settings.practiceLeftOpen;
    aside.element.hidden = !hasAside;
    columns.toggleAttribute('data-single', !hasAside);

    // An observer reports only a change, so it looks again after each draw while the end is still near.
    growNearEnd.unobserve(more);
    if (hasMore && filter !== 'open') growNearEnd.observe(more);

    if (place) {
      root.scrollTop = place.top;
      if (log.complete) place = null;
    }
  }

  // ---------- Actions ----------

  function choose(key: string, choice: PracticeChoice | null): void {
    choices = Object.fromEntries(
      Object.entries({ ...choices, [key]: choice }).filter(
        (entry): entry is [string, PracticeChoice] => entry[1] !== null,
      ),
    );
    draw();
    void host.storeChoice(key, choice);
  }

  function setRetry(key: string, day: string | null): void {
    choose(key, day ? { at: Date.now(), retryOn: day } : null);
    host.count('practice.retry');
  }

  function retryOf(key: string): string | null {
    const day = choices[key]?.retryOn;
    return day && addDays(day, PLAN_SHOWN_DAYS) >= dayOf(new Date()) ? day : null;
  }

  function setFilter(value: Filter): void {
    if (value === filter) return;
    filter = value;
    place = null;
    lastDay = null;
    openShown = OPEN_STEP;
    draw();
    host.count('practice.filter');
    if (value === 'open') return;
    ui = { ...ui, filter: value };
    void host.storeUi(ui);
    requestAnimationFrame(() => {
      if (!signal.aborted) keepFrame();
    });
  }

  function showMore(): boolean {
    if (!log) return false;
    if (filter === 'open') {
      if (log.open.length <= openShown) return false;
      openShown += OPEN_STEP;
    } else {
      const days = filteredDays(log, filter);
      const from = days.filter((day) => lastDay !== null && day.day >= lastDay).length;
      const last = days[stepEnd(days, from) - 1]?.day;
      if (from >= days.length || !last) return false;
      lastDay = last;
    }
    draw();
    return true;
  }

  function showDay(day: string): void {
    if (!log) return;
    if (filter === 'open' || !filteredDays(log, filter).some((block) => block.day === day)) setFilter('all');
    if (!lastDay || day < lastDay) {
      lastDay = day;
      draw();
    }
    list.dayGroup(day)?.scrollIntoView({ block: 'start' });
  }

  function start(force: boolean, full = false): void {
    loading.abort();
    loading = new AbortController();
    const { signal: loadSignal } = loading;
    head.setReloading(force);
    load = host.load(host.handle, {
      force,
      full,
      signal: loadSignal,
      onChange(fresh, freshStatus) {
        if (loadSignal.aborted) return;
        // Without stored submissions a failed read gives local work only; what is drawn from the snapshot says more.
        if (freshStatus.error !== null && log?.days.length) {
          status = { ...status, stale: true };
          draw();
          return;
        }
        const isPatch = log !== null;
        log = notes ? withNotes(fresh, notes) : fresh;
        status = freshStatus;
        draw(isPatch);
      },
    });
    load.showContests([...seenContests]);
    void load.loaded.then(() => {
      if (loadSignal.aborted) return;
      head.setReloading(false);
      if (isSettled) return;
      isSettled = true;
      if (log) draw();
      keepFrame();
    });
  }

  function reload(full = false): void {
    start(true, full);
  }

  // ---------- Life of the view ----------

  /** Stores where the parts are for the first paint of the next page that starts here. */
  const keepFrame = (): void => {
    if (!log || columns.hidden) return;
    const heightOf = (box: Element | null | undefined): number => box?.getBoundingClientRect().height ?? 0;
    const boxes = aside.element.hidden ? [] : [...aside.element.querySelectorAll('.oc-practice__card')];
    const openBox = boxes.find((box) => box.querySelector('.oc-practice__open-rows'));
    const pixels = (name: string): number => Number.parseFloat(root.style.getPropertyValue(name)) || 0;
    // The page may be scrolled now and opens at its top.
    const logTop = logColumn.getBoundingClientRect().top;
    const windowEnd = root.getBoundingClientRect().bottom - root.scrollTop;
    const shown = [...list.element.querySelectorAll('.oc-practice__day > .oc-practice__card')]
      .map((dayCard) => ({ dayCard, box: dayCard.getBoundingClientRect() }))
      .filter(({ box }) => box.top < windowEnd)
      .slice(0, MAX_FRAME_CARDS);
    const heads = shown.flatMap(({ dayCard }) => {
      const before = dayCard.previousElementSibling;
      return before?.classList.contains('oc-practice__day-head') ? [before.getBoundingClientRect().top - logTop] : [];
    });
    // How the view opens is never the Left open filter, so its rows say nothing of the next first paint.
    const daysShown =
      filter === 'open'
        ? { cards: ui.frame?.cards, heads: ui.frame?.heads }
        : { cards: shown.map(({ box }) => [box.top - logTop, box.height] as const), heads };
    const frame: PracticeFrame = {
      ...daysShown,
      top: pixels('--oc-practice-top'),
      band: pixels('--oc-practice-band'),
      coversWindow: !head.windowBar.hidden,
      strip: head.element.querySelector('.oc-practice__strip') !== null,
      open: heightOf(openBox),
      links: heightOf(boxes.find((box) => box !== openBox)),
    };
    if (JSON.stringify(frame) === JSON.stringify(ui.frame)) return;
    ui = { ...ui, frame };
    void host.storeUi(ui);
  };

  const stopKeys = listenForKeys(list.element, { close: host.leave, reload, setFilter, openNote, showMore });
  const stopNotes = host.onNotesChanged((changed) => {
    notes = changed;
    if (!log) return;
    log = withNotes(log, changed);
    draw(true);
  });
  const stopChoices = host.onChoicesChanged((changed) => {
    choices = changed;
    draw();
  });
  const stopSettings = host.onSettingsChanged((changed) => {
    settings = changed;
    draw();
  });
  const stopIdForm = onProblemIdFormChanged(draw);

  let drawnDay = dayOf(new Date());
  const everyMinute = (): void => {
    if (document.hidden || !log) return;
    const now = Date.now();
    const today = dayOf(new Date(now));
    if (today !== drawnDay) {
      drawnDay = today;
      draw();
    } else {
      list.tick(now);
      if (runningRun(log, now)) drawNext(log, now);
    }
    // The end of a contest changes its row, so the log is built again, once per contest.
    const ended = log.days
      .flatMap((day) => day.items)
      .find(
        (item) =>
          item.type === 'contest' &&
          item.phase === 'running' &&
          (item.startAt + (item.durationSeconds ?? 0)) * 1000 <= now &&
          !reloadedAfterEnd.has(item.id),
      );
    if (!ended) return;
    reloadedAfterEnd.add(ended.id);
    start(false);
  };
  const clock = setInterval(everyMinute, MINUTE_MS);
  document.addEventListener('visibilitychange', everyMinute, { signal });

  const keepPlace = (): void => {
    storePlace({ top: root.scrollTop, lastDay: filter === 'open' ? '' : (lastDay ?? '') });
  };
  window.addEventListener('pagehide', keepPlace, { signal });
  // Once the reader moves, the stored place no longer matters.
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    root.addEventListener(
      type,
      () => {
        place = null;
      },
      { signal, passive: true },
    );
  }

  root.replaceChildren(head.windowBar, page);
  draw();
  document.body.append(root);
  const uncoverPage = coverPage(root, (coversWindow) => {
    head.setCoversWindow(coversWindow);
  });
  root.scrollTop = place?.top ?? 0;
  head.title.focus({ preventScroll: true });

  // The first frame comes from storage alone; reading and reducing the submissions waits until it is painted.
  const begin = (): void => {
    if (!signal.aborted) start(false);
  };
  if (document.hidden) begin();
  else
    requestAnimationFrame(() => {
      setTimeout(begin);
    });

  return {
    close() {
      if (signal.aborted) return;
      keepPlace();
      keepFrame();
      closed.abort();
      loading.abort();
      clearInterval(clock);
      stopKeys();
      stopNotes();
      stopSettings();
      stopIdForm();
      stopChoices();
      listWhenSeen.disconnect();
      growNearEnd.disconnect();
      uncoverPage();
      root.remove();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    },
  };
};
