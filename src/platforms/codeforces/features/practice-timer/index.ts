import { browser } from 'wxt/browser';

import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { whenElementParsed } from '@/core/dom/document-ready';
import { indentAtCaret } from '@/core/dom/text-area-editing';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser } from '@/core/dom/user-gesture';
import type { ContentFeature } from '@/core/features/content-feature';
import { isExtensionGone, onExtensionGone } from '@/core/features/extension-context';
import { keepForReload, takeKeptForReload } from '@/core/features/reload-text';
import { isBlankNote, markdownToPlainText } from '@/core/format/markdown-text';
import { withReadableLinks } from '@/core/format/web-links';
import { playSound } from '@/core/sound/sound-player';
import { updateStoredValue } from '@/core/storage/stored-value';
import { readStoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import { peekUserSummary } from '@/platforms/codeforces/api/queries';
import { draftRecord } from '@/platforms/codeforces/drafts';
import { clipLongNote } from '@/platforms/codeforces/notes/note-clip';
import { loadNoteEditor, type NoteEditor } from '@/platforms/codeforces/notes/note-editor-loader';
import { createNoteSaver, type NoteSaver } from '@/platforms/codeforces/notes/note-saver';
import { readAfterKeptNotes } from '@/platforms/codeforces/notes/reload-notes';
import type { StoredNote } from '@/platforms/codeforces/notes/saved-notes';
import { emitPageEvent, onPageEvent } from '@/platforms/codeforces/page-events';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { pageProblemRating } from '@/platforms/codeforces/rating-tag';
import { currentHandle } from '@/platforms/codeforces/session';
import { knownHandle } from '@/platforms/codeforces/signed-in-account';
import { oldTimerKey, STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { readProblemTitle } from '@/platforms/codeforces/ui/problem-title';
import { getSettings, saveSettings, type Settings } from '@/settings/settings';
import { count } from '@/telemetry/count';

import {
  elapsedMs,
  formatTimer,
  freshTimer,
  IDLE_PAUSE_MS,
  idleStretchMs,
  mergeTimerCopies,
  type PracticeTimerState,
  resumeStoredTimer,
  settleSolvedTimer,
  stuckChance,
  stuckCurveGroup,
} from './timer-math';

/** Below this chance of an accept in the next 30 minutes, the timer suggests the editorial. */
const STUCK_CHANCE = 0.15;
const IDLE_CHECK_MS = 15_000;
/** Chevron up: folds the rendered note away. */
const FOLD_ICON = ['m18 15-6-6-6 6'];
const FORMATTING_ICON = ['M4 7V4h16v3', 'M9 20h6', 'M12 4v16'];
/** A folded note stays folded on its problem for one practice session, then shows again on the next visit. */
const NOTE_FOLD_MS = 6 * 60 * 60 * 1000;
const NOTE_PLACEHOLDER =
  'Key idea, the bug you hit, the trick to remember… Paste a link, or type / for a list, table or video';

const penIcon = (): SVGSVGElement => lineIcon(['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z']);
const pauseIcon = (): SVGSVGElement => lineIcon(['M9 5v14', 'M15 5v14']);
const playIcon = (): SVGSVGElement => lineIcon(['M7 4.5v15l12-7.5z']);
const solvedIcon = (): SVGSVGElement => lineIcon(['m5 12.5 4.5 4.5L19 7.5']);
const UNDO_RESET_MS = 8_000;
const resetIcon = (): SVGSVGElement => lineIcon(['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5']);

/** The practice timer and the private note in the problem page's head. */
export const practiceTimer: ContentFeature = {
  name: 'practice-timer',
  matches: (url) => parseProblemRoute(url.pathname) !== null,
  async start(url) {
    const problem = parseProblemRoute(url.pathname);
    if (!problem) return;
    const onFreshSolve = listenForFreshSolve(problem.key);
    // Asked before anything else: other features read megabytes of cache, and storage answers in order.
    const likelyHandle = knownHandle();
    let reading = readAfterKeptNotes(() => readStored(problem.key, likelyHandle));
    const settings = await getSettings();
    // A group's problem gets the note only, with its own address, because the key alone cannot lead back to the group.
    const isGroup = problem.kind === 'group';
    const shown = isGroup ? { ...settings, practiceTimer: false } : settings;
    await whenElementParsed('.oc-problem-head__tools');
    const handle = currentHandle();
    if (handle.toLowerCase() !== likelyHandle.toLowerCase())
      reading = readAfterKeptNotes(() => readStored(problem.key, handle));
    keepToolbarRoom(shown);
    await startPracticeTimer(
      problem.key,
      handle,
      reading,
      shown,
      onFreshSolve,
      isGroup ? `${problem.basePath}/problem/${problem.index}` : undefined,
    );
  },
};

/**
 * Listens for the problem page's fresh progress from the first tick, because it can arrive before the timer has read
 * its storage. The returned function hands over a solve seen so far and every later one.
 */
function listenForFreshSolve(problemKey: string): (onSolved: (solvedAtMs: number) => void) => void {
  let solvedAtMs = 0;
  let notify: ((solvedAtMs: number) => void) | null = null;
  onPageEvent('oc-problem-progress', ({ key, solvedAt }) => {
    if (key !== problemKey || !solvedAt) return;
    solvedAtMs = solvedAt * 1000;
    notify?.(solvedAtMs);
  });
  return (onSolved) => {
    notify = onSolved;
    if (solvedAtMs) onSolved(solvedAtMs);
  };
}

/** When the cached submission summary says the problem was first accepted, in milliseconds, or 0. */
async function cachedSolvedAtMs(problemKey: string): Promise<number> {
  const handle = currentHandle();
  if (!handle) return 0;
  const summary = (await peekUserSummary(handle))?.value;
  return (summary?.problems.find((problem) => problem.key === problemKey)?.solvedAt ?? 0) * 1000;
}

/**
 * Keeps the room of the timer and the Note button while storage answers, a frame or two after the head is drawn, so
 * the tools do not grow then. {@link startPracticeTimer} puts the real toolbar in its place.
 */
function keepToolbarRoom({ practiceTimer, notes }: Settings): void {
  if (!practiceTimer && !notes) return;
  document
    .querySelector('.oc-problem-head__tools')
    ?.prepend(
      el('span', { class: 'oc oc-problem-head__toolbar oc-problem-head__toolbar--room', 'aria-hidden': 'true' }, [
        practiceTimer ? el('span', { class: 'oc-timer-slot' }) : null,
        notes ? el('span', { class: 'oc-button oc-button--ghost oc-button--sm' }, [penIcon(), 'Note']) : null,
      ]),
    );
}

function readStored(
  problemKey: string,
  handle: string,
): Promise<Record<string, Partial<PracticeTimerState> | StoredNote | Record<string, number> | undefined>> {
  return browser.storage.local.get([
    STORAGE_KEYS.timer(problemKey, handle),
    oldTimerKey(problemKey),
    STORAGE_KEYS.note(problemKey),
    STORAGE_KEYS.noteFolds,
  ]);
}

async function startPracticeTimer(
  problemKey: string,
  handle: string,
  reading: ReturnType<typeof readStored>,
  settings: Settings,
  onFreshSolve: (onSolved: (solvedAtMs: number) => void) => void,
  notePath?: string,
): Promise<void> {
  if (!settings.practiceTimer && !settings.notes) return;
  const timerKey = STORAGE_KEYS.timer(problemKey, handle);
  const noteKey = STORAGE_KEYS.note(problemKey);
  let timer = freshTimer();
  let lastActive = Date.now();
  let pausedByIdle = false;
  let note = '';
  let noteOpen = false;
  let noteHidden = false;
  /** The timer keeps its room and shows nothing until then, or it would run for a moment on a solved problem. */
  let isSolveKnown = false;
  let noteSaver: NoteSaver | null = null;
  let noteEditor: NoteEditor | null = null;
  let chip: HTMLElement | null = null;
  let chipLabel: Text | null = null;
  /** The chip's buttons only change with these states; between changes a tick rewrites the label text alone. */
  let chipShape = '';
  let noteButton: HTMLElement | null = null;
  let noteLine: HTMLButtonElement | null = null;
  let noteCard: HTMLElement | null = null;
  let noteTextarea: HTMLTextAreaElement | null = null;
  let stuckCurve: readonly (number | null)[] | null = null;

  const stored = await reading;
  const storedTimer = (stored[timerKey] ?? stored[oldTimerKey(problemKey)]) as Partial<PracticeTimerState> | undefined;
  if (storedTimer) timer = { ...timer, ...storedTimer };
  // The page from before an update counted on in this tab, where nothing could be stored.
  const reloadPlace = draftRecord(problemKey, handle);
  const counted = takeKeptForReload('timer', reloadPlace);
  if (counted) {
    const now = Date.now();
    timer = mergeTimerCopies(timer, resumeStoredTimer(JSON.parse(counted) as PracticeTimerState, now), now);
  }
  timer = resumeStoredTimer(timer, Date.now());
  /** Only the nudge needs the model, and only after minutes, so the timer is drawn without it. */
  const readStuckCurve = async (): Promise<void> => {
    const ability = handle ? await readStoredAbility(handle) : null;
    const rating = pageProblemRating();
    if (!ability?.stuck || !rating) return;
    // The gap to the person's level would make an early nudge say "hard for you" about a rating that does not show.
    const group = settings.ratingDisplay === 'shown' ? stuckCurveGroup(rating - ability.m) : 'all';
    stuckCurve = ability.stuck[group] ?? ability.stuck.all ?? null;
    paint();
  };
  note = (stored[noteKey] as StoredNote | undefined)?.text ?? '';
  // A note of only marks, such as one `- `, reads as no note; older versions saved such notes.
  if (note && isBlankNote(note)) {
    note = '';
    void browser.storage.local.remove(noteKey);
  }
  noteHidden = ((stored[STORAGE_KEYS.noteFolds] as Record<string, number> | undefined)?.[problemKey] ?? 0) > Date.now();

  const elapsed = (): number => elapsedMs(timer, Date.now());
  const save = (): void => {
    if (isExtensionGone()) {
      keepForReload('timer', reloadPlace, JSON.stringify(timer));
      return;
    }
    void updateStoredValue<PracticeTimerState>(timerKey, (stored) => mergeTimerCopies(stored, timer, Date.now()));
  };
  const currentStuckChance = (): number | null =>
    !stuckCurve || timer.done ? null : stuckChance(stuckCurve, elapsed() / 60_000);

  function startTimer(): void {
    if (timer.since === null && !timer.done) {
      timer.since = Date.now();
      timer.startedAt ??= timer.since;
      save();
      paint();
    }
  }
  function pauseTimer(): void {
    if (timer.since !== null) {
      timer.spent = elapsed();
      timer.since = null;
      save();
      paint();
    }
  }
  /** The user's own Pause or Resume, which holds across loads and tabs. */
  function chooseRunning(run: boolean): void {
    timer.pausedByUser = !run;
    timer.pauseChosenAt = Date.now();
    if (run) startTimer();
    else pauseTimer();
  }
  let timerBeforeReset: PracticeTimerState | null = null;
  let undoResetTimeout: ReturnType<typeof setTimeout> | undefined;
  function resetTimer(): void {
    timerBeforeReset = timer;
    timer = { ...freshTimer(), resetAt: Date.now() };
    save();
    startTimer();
    clearTimeout(undoResetTimeout);
    undoResetTimeout = setTimeout(() => {
      timerBeforeReset = null;
      paint();
    }, UNDO_RESET_MS);
    paint();
  }
  function undoReset(): void {
    if (!timerBeforeReset) return;
    timer = { ...timerBeforeReset, resetAt: Date.now() };
    timerBeforeReset = null;
    clearTimeout(undoResetTimeout);
    save();
    paint();
  }
  function finishTimer(solvedAtMs: number, fromSubmit: boolean): void {
    if (timer.done) return;
    timer = { ...settleSolvedTimer(timer, solvedAtMs, Date.now()), viaSubmit: fromSubmit };
    save();
    paint();
  }

  function paint(): void {
    if (chip) {
      const running = timer.since !== null;
      const chance = currentStuckChance();
      const stuck = chance !== null && chance < STUCK_CHANCE;
      const shownTime = formatTimer(elapsed());
      if (stuck && !chip.classList.contains('is-over')) playSound('timer-nudge');
      const label = timer.done ? formatTimer(timer.solvedIn || timer.spent) : shownTime;
      // Writing equal values still queues mutation records, which wake every page observer each second.
      const className =
        'oc-timer' +
        (timer.done ? ' is-done' : running ? ' is-running' : ' is-paused') +
        (stuck && !timer.done ? ' is-over' : '');
      if (chip.className !== className) chip.className = className;
      // Problems solved before the timer existed have no time to show; the state line already says Solved.
      const hidden = !isSolveKnown || (timer.done && (timer.solvedIn || timer.spent) < 60_000);
      if (chip.hidden !== hidden) chip.hidden = hidden;
      const title = stuck
        ? `From your Stuck clock model: after this long on a problem like this, you get an accept in the next 30 minutes ${Math.round(100 * chance)}% of the time. Consider the editorial, or park it in your upsolve inbox.`
        : timer.done
          ? `Solved in ${label}: the time you spent before the accepted submission`
          : 'Practice timer';
      if (chip.title !== title) chip.title = title;
      const shape = [running, timer.done, pausedByIdle, !!timerBeforeReset].join();
      if (shape === chipShape && chipLabel) {
        if (chipLabel.data !== label) chipLabel.data = label;
      } else {
        chipShape = shape;
        const focusedSlot = chip.contains(document.activeElement)
          ? document.activeElement?.getAttribute('data-oc-timer-slot')
          : null;
        chipLabel = document.createTextNode(label);
        const toggleTitle = running
          ? 'Pause the practice timer. It also pauses when you leave the tab or stay idle for 5 minutes.'
          : pausedByIdle
            ? 'Paused after 5 idle minutes. Move the mouse or press a key to resume.'
            : 'Resume the practice timer';
        const parts = [
          el('span', { class: 'oc-timer__time' }, chipLabel),
          timer.done
            ? el('span', { class: 'oc-timer__done', role: 'img', 'aria-label': 'Solved' }, solvedIcon())
            : el(
                'button',
                {
                  class: 'oc-button oc-button--ghost oc-button--xs oc-button--icon',
                  type: 'button',
                  title: toggleTitle,
                  'aria-label': running ? 'Pause the timer' : 'Resume the timer',
                  'data-oc-timer-slot': 'toggle',
                  onclick: byUser(() => {
                    pausedByIdle = false;
                    chooseRunning(!running);
                    playSound(running ? 'timer-paused' : 'timer-started');
                    count(running ? 'timer.stop' : 'timer.start');
                  }),
                },
                running ? pauseIcon() : playIcon(),
              ),
          timerBeforeReset
            ? el(
                'button',
                {
                  class: 'oc-button oc-button--ghost oc-button--xs',
                  type: 'button',
                  title: 'Put back the time from before the reset',
                  'data-oc-timer-slot': 'reset',
                  onclick: byUser(undoReset),
                },
                'Undo',
              )
            : el(
                'span',
                { class: 'oc-timer__more' },
                el(
                  'button',
                  {
                    class: 'oc-button oc-button--ghost oc-button--xs oc-button--icon',
                    type: 'button',
                    title: 'Reset the timer',
                    'aria-label': 'Reset the timer',
                    'data-oc-timer-slot': 'reset',
                    onclick: byUser(resetTimer),
                  },
                  resetIcon(),
                ),
              ),
        ];
        chip.replaceChildren(...parts);
        // The rebuild drops the focused button, so a keyboard user would land on the page body.
        if (focusedSlot)
          (
            chip.querySelector<HTMLElement>(`[data-oc-timer-slot="${focusedSlot}"]`) ??
            chip.querySelector<HTMLElement>('button')
          )?.focus();
      }
    }
    const hasNote = !isBlankNote(note);
    if (noteButton) {
      if (noteButton.getAttribute('aria-expanded') !== String(noteOpen))
        noteButton.setAttribute('aria-expanded', String(noteOpen));
      const dot = noteButton.querySelector('.oc-button__dot');
      if (hasNote && !dot) noteButton.append(el('span', { class: 'oc-button__dot', 'aria-label': 'A note exists' }));
      if (!hasNote) dot?.remove();
    }
    if (noteLine) {
      const text = hasNote
        ? withReadableLinks(
            markdownToPlainText(note)
              .split('\n')
              .find((line) => line.trim()) ?? '',
          )
        : 'Add a note';
      const label = noteLine.querySelector('span');
      if (label && label.textContent !== text) label.textContent = text;
      if (noteLine.classList.contains('is-empty') === hasNote) noteLine.classList.toggle('is-empty', !hasNote);
      if (noteLine.hidden !== noteOpen) noteLine.hidden = noteOpen;
    }
  }

  function mount(): void {
    const tools = document.querySelector('.oc-problem-head__tools');
    if (!tools) return;
    const toolbar = el('span', { class: 'oc oc-problem-head__toolbar' });
    if (settings.practiceTimer) {
      chip = el('span', { class: 'oc-timer', 'data-oc-works-alone': 'practice-timer' });
      toolbar.append(el('span', { class: 'oc-timer-slot' }, chip));
    }
    if (settings.notes) {
      noteButton = el(
        'button',
        {
          class: 'oc-button oc-button--ghost oc-button--sm',
          type: 'button',
          title: 'Private note for this problem (saved in this browser)',
          'aria-expanded': 'false',
          onclick: editNote,
        },
        [penIcon(), 'Note'],
      );
      toolbar.append(noteButton);
      noteLine = document.querySelector<HTMLButtonElement>('.oc-note-line');
      if (noteLine) {
        noteLine.disabled = false;
        noteLine.addEventListener('click', () => {
          if (!isBlankNote(note)) showNote();
          else toggleNote();
        });
      }
      // Starts loading the editor when the pointer or focus nears the note, so it is ready by the click.
      const preloadEditor = (): void => {
        void loadNoteEditor().catch(() => undefined);
      };
      for (const opener of [noteButton, noteLine]) {
        opener?.addEventListener('pointerenter', preloadEditor, { once: true });
        opener?.addEventListener('focus', preloadEditor, { once: true });
      }
    }
    tools.querySelector(':scope > .oc-problem-head__toolbar')?.remove();
    tools.prepend(toolbar);
    paint();
    // A saved note stays in view, rendered, so a glance at the problem shows it.
    if (settings.notes && !isBlankNote(note) && !noteOpen && !noteHidden) {
      noteOpen = true;
      placeNoteCard(noteCard ?? buildNoteCard(), true);
      paint();
    }
  }

  function placeNoteCard(card: HTMLElement, glance: boolean): void {
    if (!card.isConnected) {
      if (noteLine) noteLine.after(card);
      else document.querySelector('.oc-problem-head')?.append(card);
    }
    card.hidden = false;
    setNoteGlance(card, glance);
  }

  /** Shows the note rendered or open for editing. A rendered note is no tab stop, so Tab passes it. */
  function setNoteGlance(card: HTMLElement, glance: boolean): void {
    card.classList.toggle('oc-note--glance', glance);
    noteEditor?.setEditable(!glance);
    if (noteTextarea) noteTextarea.tabIndex = glance ? -1 : 0;
  }
  function focusNote(): void {
    if (noteCard) setNoteGlance(noteCard, false);
    if (noteEditor) noteEditor.focus();
    else noteTextarea?.focus();
  }

  /**
   * The Note button: shows a folded note rendered, opens the editor for a new note, switches the rendered note to
   * editing, or finishes editing.
   */
  function editNote(): void {
    const card = noteCard;
    if (!noteOpen && noteHidden && !isBlankNote(note)) {
      showNote();
      return;
    }
    if (!noteOpen || !card) {
      toggleNote();
      return;
    }
    if (card.classList.contains('oc-note--glance')) {
      playSound('note-opened');
      focusNote();
      return;
    }
    finishNote();
  }

  /** Folds the rendered note into the one-line summary under the title, and remembers it for this problem. */
  function hideNote(): void {
    if (!noteCard) return;
    noteHidden = true;
    noteOpen = false;
    noteCard.hidden = true;
    noteEditor?.stopVideos();
    playSound('note-hidden');
    paint();
    void saveNoteFold(true);
    // Classic has no summary line, so focus goes to the Note button there.
    (noteLine?.checkVisibility() ? noteLine : noteButton)?.focus();
  }

  /** The one-line summary: shows the rendered note again. */
  function showNote(): void {
    noteHidden = false;
    noteOpen = true;
    const card = noteCard ?? buildNoteCard();
    placeNoteCard(card, true);
    playSound('note-shown');
    paint();
    void saveNoteFold(false);
    card.querySelector<HTMLElement>('.oc-note__hide')?.focus();
  }

  /** Done, Esc or Cmd Enter: back to the rendered note, or closed when the note is empty. */
  function finishNote(): void {
    const card = noteCard;
    if (!card) return;
    if (isBlankNote(note)) {
      toggleNote();
      return;
    }
    const focusWasInNote = card.contains(document.activeElement);
    noteSaver?.flush();
    setNoteGlance(card, true);
    playSound('note-saved');
    if (focusWasInNote) (noteButton ?? noteLine)?.focus();
  }

  function toggleNote(): void {
    noteOpen = !noteOpen;
    const card = noteCard ?? buildNoteCard();
    if (noteOpen) {
      if (noteHidden) {
        noteHidden = false;
        void saveNoteFold(false);
      }
      placeNoteCard(card, false);
      playSound('note-opened');
      paint();
      focusNote();
      return;
    }
    const focusWasInNote = card.contains(document.activeElement);
    card.hidden = true;
    noteEditor?.stopVideos();
    playSound('note-hidden');
    paint();
    if (focusWasInNote) (noteButton ?? noteLine)?.focus();
  }

  function buildNoteCard(): HTMLElement {
    const status = el(
      'span',
      { class: 'oc-note__status' },
      note ? 'Saved in this browser' : 'Only you can see this. It stays in this browser.',
    );
    const saver = createNoteSaver({
      key: problemKey,
      text: note,
      record: () => ({ name: readProblemTitle() || problemKey, ...(notePath ? { path: notePath } : {}) }),
      status,
    });
    noteSaver = saver;
    noteEditor = null;
    let changeCounted = false;
    const noteChanged = (text: string): void => {
      if (!changeCounted) count(isBlankNote(note) ? 'note.create' : 'note.edit');
      changeCounted = true;
      note = text;
      saver.changed(text);
      paint();
    };
    const label = `Note for ${problemKey}`;
    // The plain text area answers at once; the live preview editor takes its place when its script has loaded.
    const textarea = el('textarea', {
      class: 'oc-note__text',
      placeholder: NOTE_PLACEHOLDER,
      spellcheck: 'true',
      rows: '3',
      'aria-label': label,
      'data-oc-works-alone': 'note-text',
    });
    textarea.value = note;
    noteTextarea = textarea;
    textarea.addEventListener('input', () => {
      noteChanged(textarea.value);
    });
    textarea.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' || ((event.ctrlKey || event.metaKey) && event.key === 'Enter')) {
        event.preventDefault();
        finishNote();
      } else if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        indentAtCaret(textarea, event.shiftKey);
      }
    });
    const body = keepUntranslated(el('div', { class: 'oc-note__body oc-syntax' }, textarea));
    let toolbarShown = settings.noteToolbar;
    // Shows or folds the formatting toolbar; the choice is saved, so people who type Markdown keep it folded.
    const toolbarToggle = el(
      'button',
      {
        class: 'oc-button oc-button--ghost oc-button--sm oc-button--icon',
        type: 'button',
        title: 'Formatting toolbar',
        'aria-label': 'Formatting toolbar',
        'aria-pressed': String(toolbarShown),
        hidden: true,
        onmousedown: (event) => {
          event.preventDefault();
        },
        onclick: () => {
          toolbarShown = !toolbarShown;
          if (noteEditor) noteEditor.toolbar.hidden = !toolbarShown;
          toolbarToggle.setAttribute('aria-pressed', String(toolbarShown));
          void saveSettings({ noteToolbar: toolbarShown });
        },
      },
      lineIcon(FORMATTING_ICON),
    );
    const clip = clipLongNote(
      () => card,
      body,
      (expanded) => noteEditor?.setFull(expanded),
    );
    const allNotesButton = (className: string): HTMLButtonElement | false =>
      !flagsOnPage().has(featureFlag('notes-view')) &&
      el(
        'button',
        {
          class: className,
          type: 'button',
          title: 'Every note you saved, with search and a revise mode',
          onclick: byUser(() => {
            emitPageEvent('oc-open-notes');
          }),
        },
        'All notes',
      );
    const hideButton = el(
      'button',
      {
        class: 'oc-note__hide',
        type: 'button',
        title: 'Hide the note for this visit. It shows again when you come back after 6 hours, or click the note line.',
        'aria-label': 'Hide note',
        onclick: hideNote,
      },
      lineIcon(FOLD_ICON),
    );
    const card = el('div', { class: 'oc oc-note', 'data-oc-head-slot': 'note', hidden: true }, [
      hideButton,
      body,
      el('div', { class: 'oc-note__links' }, [clip.button, allNotesButton('oc-note__all')]),
      el('div', { class: 'oc-note__foot' }, [
        toolbarToggle,
        status,
        allNotesButton('oc-button oc-button--ghost oc-button--sm'),
        el('button', { class: 'oc-button oc-button--sm', type: 'button', onclick: finishNote }, [
          'Done',
          el('kbd', { class: 'oc-kbd' }, 'Esc'),
        ]),
      ]),
    ]);
    // Esc closes the note only, not Zen mode or a panel behind it. The text and the tools handle it themselves.
    card.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (!event.defaultPrevented && !card.classList.contains('oc-note--glance')) finishNote();
    });
    // Clicking the rendered note edits it; leaving it saves it and shows it rendered again. This listener runs before
    // the editor's own mousedown, which puts the caret under the pointer and needs text that can take the focus.
    body.addEventListener(
      'mousedown',
      (event) => {
        if (event.button !== 0 || (event.target as Element).closest('button, input, iframe, [data-oc-href]')) return;
        noteEditor?.setEditable(true);
      },
      true,
    );
    card.addEventListener('focusin', (event) => {
      const target = event.target as Element;
      if (body.contains(target) && !target.closest('button, input, iframe')) setNoteGlance(card, false);
    });
    card.addEventListener('focusout', (event) => {
      if (card.contains(event.relatedTarget as Node | null)) return;
      saver.flush();
      // The user went to another tab or window, and finds the caret here again.
      if (!document.hasFocus()) return;
      if (!isBlankNote(note)) setNoteGlance(card, true);
      const joined = saver.joined();
      if (joined !== null) showNoteText(joined);
    });
    void loadNoteEditor().then(
      (createEditor) => {
        if (noteCard !== card) return;
        const hadFocus = document.activeElement === textarea;
        const editor = createEditor({
          parent: body,
          doc: note,
          label,
          placeholder: NOTE_PLACEHOLDER,
          editable: !card.classList.contains('oc-note--glance'),
          full: card.classList.contains('is-expanded'),
          onChange: noteChanged,
          onDone: finishNote,
          // A clipped note would cut the player.
          onPlay: () => {
            if (card.classList.contains('oc-note--glance')) clip.setExpanded(true);
          },
        });
        textarea.remove();
        clip.watchEditor();
        editor.toolbar.hidden = !toolbarShown;
        // Below the text: a toolbar shown above it would push the text down under the click that starts editing.
        card.querySelector('.oc-note__foot')?.before(editor.toolbar);
        toolbarToggle.hidden = false;
        noteEditor = editor;
        noteTextarea = null;
        if (hadFocus) editor.focus();
      },
      () => undefined,
    );
    noteCard = card;
    return card;
  }

  /** Folds or unfolds this problem's note for NOTE_FOLD_MS, and drops folds that have ended on other problems. */
  async function saveNoteFold(folded: boolean): Promise<void> {
    const now = Date.now();
    await updateStoredValue<Record<string, number>>(STORAGE_KEYS.noteFolds, (folds = {}) => {
      const kept = Object.fromEntries(
        Object.entries(folds).filter(([key, until]) => key !== problemKey && until > now),
      );
      if (folded) kept[problemKey] = now + NOTE_FOLD_MS;
      return kept;
    });
  }

  /**
   * Shows the note another tab saved. While the user writes here, the text here stays and the other text goes under it,
   * so neither is lost.
   */
  function adoptNoteSavedInOtherTab(stored: StoredNote | undefined): void {
    const text = stored?.text ?? '';
    if (text === note || noteSaver?.isFromElsewhere(stored) === false) return;
    const active = document.activeElement;
    const writing = document.hasFocus() && !!active && !!noteCard?.querySelector('.oc-note__body')?.contains(active);
    if (noteSaver && (noteSaver.isPending() || writing)) {
      noteSaver.keepBoth(text);
      return;
    }
    showNoteText(text);
  }

  /** Draws the note again with the text that is stored now. */
  function showNoteText(text: string): void {
    note = text;
    const card = noteCard;
    noteCard = null;
    noteSaver = null;
    noteEditor = null;
    noteTextarea = null;
    card?.remove();
    if (card && !card.hidden) {
      if (!isBlankNote(note)) placeNoteCard(buildNoteCard(), card.classList.contains('oc-note--glance'));
      else noteOpen = false;
    }
    paint();
  }

  // Before the wait: the submissions are hundreds of kilobytes, and a note drawn after them pushed the statement down
  // on a page that was painted already.
  mount();
  const solvedAtMs = await cachedSolvedAtMs(problemKey);
  isSolveKnown = true;
  if (solvedAtMs) finishTimer(solvedAtMs, false);
  onFreshSolve((freshSolvedAtMs) => {
    finishTimer(freshSolvedAtMs, false);
  });
  /** Ends an automatic pause: the tab shows. The user's own pause stays, on a load as well. */
  const resumeInView = (): void => {
    if (!settings.practiceTimer || timer.done || timer.pausedByUser || document.hidden) return;
    pausedByIdle = false;
    lastActive = Date.now();
    startTimer();
  };
  resumeInView();
  if (counted) save();
  onExtensionGone(save);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseTimer();
    else resumeInView();
  });
  window.addEventListener('pagehide', () => {
    if (timer.since !== null) pauseTimer();
  });
  const wake = (): void => {
    lastActive = Date.now();
    if (pausedByIdle && !timer.pausedByUser && !document.hidden) {
      pausedByIdle = false;
      startTimer();
    }
  };
  for (const type of ['keydown', 'pointerdown', 'pointermove', 'wheel', 'scroll'])
    window.addEventListener(type, wake, { passive: true, capture: true });
  setInterval(() => {
    if (timer.since === null || timer.done || Date.now() - lastActive < IDLE_PAUSE_MS) return;
    timer.spent += idleStretchMs(timer.since, lastActive);
    timer.since = null;
    pausedByIdle = true;
    save();
    paint();
  }, IDLE_CHECK_MS);
  onPageEvent('oc-accepted', () => {
    finishTimer(Date.now(), true);
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const changedTimer = changes[timerKey]?.newValue as PracticeTimerState | undefined;
    const adopted = mergeTimerCopies(changedTimer, timer, Date.now());
    if (adopted !== timer) {
      timer = adopted;
      paint();
    }
    const noteChange = changes[noteKey];
    if (settings.notes && noteChange) adoptNoteSavedInOtherTab(noteChange.newValue as StoredNote | undefined);
  });

  paint();
  void readStuckCurve().catch(() => undefined);
  setInterval(() => {
    if (timer.since !== null) paint();
  }, 1000);
}
