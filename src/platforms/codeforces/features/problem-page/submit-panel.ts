import { type browser } from 'wxt/browser';

import { type Children, el } from '@/core/dom/create-element';
import { shortcutKey, shortcutLabel } from '@/core/dom/keyboard';
import { insertManyLines, isComposingText, replaceAllText, runEditCommand } from '@/core/dom/text-area-editing';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser } from '@/core/dom/user-gesture';
import { logError } from '@/core/features/error-log';
import {
  isExtensionGone,
  onExtensionGone,
  reloadUnlessTextIsLost,
  showReloadNotice,
} from '@/core/features/extension-context';
import { keepForReload, onKeepTextsNow, takeKeptForReload } from '@/core/features/reload-text';
import { codeSize } from '@/core/format/code-size';
import { timeAgo } from '@/core/format/time';
import { playSound } from '@/core/sound/sound-player';
import { onStorageChanged } from '@/core/storage/storage-changes';
import { forgetUserSummary } from '@/platforms/codeforces/api/queries';
import { showInBox } from '@/platforms/codeforces/box-verdicts';
import { roundEndOnPage } from '@/platforms/codeforces/contest-clock';
import {
  type CodeLanguage,
  draftRecord,
  type EarlierCode,
  earlierCode,
  inTurn,
  readAcceptedCode,
  readDraft,
  removeDraft,
  saveDraft,
  saveSubmissionAsDraft,
  setSentDraftAside,
  type StoredDraft,
} from '@/platforms/codeforces/drafts';
import { offerSubmitBox } from '@/platforms/codeforces/editor-submit/submit-box';
import { startLivePoller } from '@/platforms/codeforces/live-poller';
import {
  canShowFailedTest,
  hasRunFacts,
  type LiveState,
  type LiveSubmission,
  liveSubmissionLink,
  newestSubmissionOf,
  readLiveState,
  trackSubmission,
  unknownState,
} from '@/platforms/codeforces/live-submissions';
import { type OpenSubmit, readLeftSubmit, type SubmitWatch, watchSubmit } from '@/platforms/codeforces/open-submit';
import { emitPageEvent, onPageEvent } from '@/platforms/codeforces/page-events';
import type { ProblemRoute } from '@/platforms/codeforces/page-routes';
import { fetchNow } from '@/platforms/codeforces/request-pace';
import {
  collectSampleTests,
  judgeSampleRun,
  reportSampleRun,
  type SampleOutcome,
  sampleRunObstacle,
  type SampleRunReport,
} from '@/platforms/codeforces/sample-tests';
import { currentHandle } from '@/platforms/codeforces/session';
import { focusedElement } from '@/platforms/codeforces/shortcut-keys';
import { hasAccountChanged } from '@/platforms/codeforces/signed-in-account';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { isCodeOfSubmission } from '@/platforms/codeforces/submission-source';
import { languagePicker } from '@/platforms/codeforces/ui/language-picker';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { readProblemTitle } from '@/platforms/codeforces/ui/problem-title';
import { playVerdictBloom, TONE_ICONS, verdictTone } from '@/platforms/codeforces/verdict-motion';
import { noticedVerdict, onVerdictNoticed } from '@/platforms/codeforces/verdict-notice';
import { playVerdictSoundOnce, verdictSound } from '@/platforms/codeforces/verdict-sound';
import { isFinalAccept, isOnPretests, judgedVerdictText, pendingVerdictText } from '@/platforms/codeforces/verdicts';
import { pasteBelongsToStrip } from '@/platforms/codeforces/zen-state';
import { onSettingsChanged, saveSettings } from '@/settings/settings';
import { count } from '@/telemetry/count';

import { createCodeEditor } from './code-editor';
import { CODE_HASH } from './code-hash';
import { optionForLanguage } from './code-language';
import { codeTextSizeControl } from './code-text-size';
import type { ProblemPageContext } from './context';
import { findSentSubmission } from './find-sent-submission';
import { crossIcon, expandIcon, fileIcon, playIcon } from './icons';
import { quickResubmitHint } from './quick-resubmit-hint';
import { runOnCodeforces, sampleRow, submitWaitRow } from './sample-runner';
import { followSiteCheck, isCheckRefusal } from './site-check';
import { formFields, takeSessionOf } from './site-form';
import { decodeSourceFile, languageForFile, type LanguageOption, SOURCE_FILE_TYPES } from './source-file';
import { type StoppedAction, StoppedRequest, stoppedText, stopReasonOf } from './stopped-request';
import { readSubmitAnswer } from './submit-answer';

/** Where the person was in the code. */
interface PlaceInCode {
  readonly selection: [start: number, end: number];
  readonly scroll: [top: number, left: number, topOfBox: number];
}

/** Tells which code is newer when another tab stored one before the reload. */
interface WrittenTime {
  readonly at: number;
  /** Save time of the draft that the code goes on from. */
  readonly over: number;
}

const BACK_AFTER_RELOAD = 'Overclock was loaded again. Your code is still here.';
const NOT_SENT_AFTER_UPDATE = 'Overclock was updated before your code was sent. Nothing was submitted.';

type SampleRun = { readonly ran: false; readonly canceled?: boolean } | CompletedSampleRun;

interface CompletedSampleRun {
  readonly ran: true;
  readonly passed: boolean;
  readonly failed: number;
  /** Tests whose output differs from the sample and can still be right. */
  readonly different: number;
  readonly total: number;
  readonly error?: string;
  readonly stopped?: StoppedRequest | undefined;
}

/** The code and language a sample run belongs to. */
interface SentCode {
  readonly code: string;
  readonly lang: string;
}

/** A sample run that a submit waits for. */
interface SubmitWait {
  readonly sent: SentCode;
  readonly run: AbortController;
  readonly submitNow: () => void;
}

/** `checking` and `unknown`: nobody knows yet whether Codeforces has the code. */
type ResultKind = 'ok' | 'bad' | 'warn' | 'plain' | 'error' | 'pending' | 'checking' | 'unknown';

interface Delivered {
  readonly id: string;
  /** The page of the person's submissions. */
  readonly page: string;
}

const NO_CODE = 'Write or paste a solution to run or submit it.';

/** A note in the bar. Where it does not fit the bar shows `short`, and its tooltip the whole note. */
const barNote = (text: string, short = ''): HTMLElement =>
  el('span', { class: 'oc-code-note', 'data-oc-short': short, title: text }, text);

/** The words of a button in a note. No tooltip of their own, because the button has one. */
const barAction = (text: string, short: string): HTMLElement =>
  el('span', { class: 'oc-code-note', 'data-oc-short': short }, text);

/** The foot text after a draft save: where it is kept and how large the code is. */
export function draftStatus(code: string): string {
  return `Draft saved in this browser. ${codeSize(code)}.`;
}

/** Fires on the language list of the card when the card shows the language of a draft. */
export const LANGUAGE_SHOWN_EVENT = 'oc-language-shown';

const OTHER_ACCOUNT = 'Nothing was submitted: another account is signed in now. Reload the page.';
const DRAFT_SAVE_DELAY_MS = 400;
/** The page's own form still works when its fresh copy takes longer than this. */
const FRESH_FORM_TIMEOUT_MS = 10_000;
/**
 * A server under the load of a contest can need tens of seconds, and a request that is cut loses its answer. Cloudflare
 * ends a request that got no answer for about 100 seconds, so a limit near that would never act.
 */
const SUBMIT_TIMEOUT_MS = 60_000;
/** How far the clock of this computer may be off when no answer of Codeforces told its time. */
const UNKNOWN_CLOCK_MS = 2 * 60_000;

/** Where `form` sends the code and the CSRF token, or an error when that is not this Codeforces site. */
function submitAddress(form: HTMLFormElement): URL {
  const action = form.getAttribute('action') ?? '';
  const address = URL.canParse(action, location.href) ? new URL(action, location.href) : null;
  if (address?.origin !== location.origin) {
    throw new Error('the form on this page does not lead to Codeforces. Reload the page and try again.');
  }
  return address;
}

/**
 * Where a tab of an Edu lesson leads. The address of these pages is not known for every course, and a theme and the
 * language of the site change the names, so both are read: "/edu/course/2/lesson/6/4/practice/submit Submit Code".
 */
function eduTab(tab: RegExp): string {
  const found = [...document.querySelectorAll<HTMLAnchorElement>('.second-level-menu a')].find((link) =>
    tab.test(`${link.pathname} ${link.textContent.trim()}`),
  );
  return found?.pathname ?? location.pathname;
}

/** Codeforces' own submit page for a problem. */
function submitPagePath(problem: ProblemRoute): string {
  if (problem.kind === 'edu') return eduTab(/\/submit |submit( code)?$/i);
  return problem.kind === 'problemset'
    ? `/problemset/submit/${problem.contestId}/${problem.index}`
    : `${problem.basePath}/submit/${problem.index}`;
}

/** The person's own submissions of the contest or problemset. */
function mySubmissionsPath({ kind, basePath }: ProblemRoute): string {
  if (kind === 'problemset') return '/problemset/status?my=on';
  if (kind === 'edu') return eduTab(/\/my |submissions$/i);
  return /^\/problemsets?(\/|$)/.test(basePath) ? `${basePath}/status?my=on` : `${basePath}/my`;
}

/** The draft of a Submit page without a chosen problem: one for each contest, and one for each lesson of Edu. */
function nameOfUnchosenDraft(contestId: number, path: string): string {
  if (contestId) return `submit-${contestId}`;
  const lesson = /^\/edu\/course\/(.+)\/submit/.exec(path)?.[1];
  return lesson ? `submit-edu-${lesson.replace(/\W+/g, '-').slice(0, 24)}` : 'submit';
}

/** `key` can be half of a problem code while the person writes it on `/problemset/submit`. */
function draftNameOnSubmitPage(key: string, contestId: number, unchosenName: string): string {
  if (key && unchosenName.startsWith('submit-edu-')) return `${unchosenName}-${key}`;
  return contestId ? key || unchosenName : /^\d+[A-Z]\d*$/.test(key) ? key : unchosenName;
}

const asSentence = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`);

/**
 * The page the editor card serves. `problem`: the inline submit under a statement, sent through the sidebar form.
 * `submit` and `customtest`: Codeforces' own submit and custom test pages, whose native form stays hidden in the
 * page and receives the code and the language.
 */
export type EditorCardPage =
  | { readonly kind: 'problem'; readonly unmounted?: AbortSignal }
  | {
      readonly kind: 'submit';
      readonly form: HTMLFormElement;
      readonly problemKey: () => string;
      readonly unmounted: AbortSignal;
    }
  | { readonly kind: 'customtest'; readonly form: HTMLFormElement; readonly unmounted: AbortSignal };

export function sidebarSubmitForm(root: Document = document): HTMLFormElement | undefined {
  return [...root.querySelectorAll<HTMLFormElement>('#sidebar form, form.submitForm')].find(
    (form) => form.querySelector('[name=submittedProblemIndex]') !== null,
  );
}

/**
 * The submit box under the statement: an editor with drafts, language choice, sample runs before submitting, and the
 * verdict of the submission once Codeforces judges it.
 */
export function submitPanel(
  context: ProblemPageContext,
  handle: string,
  page: EditorCardPage = { kind: 'problem' },
): HTMLElement {
  const { problem } = context;
  const onProblemPage = page.kind === 'problem';
  const form = onProblemPage ? sidebarSubmitForm() : page.form;
  const currentKey = (): string => (page.kind === 'submit' ? page.problemKey() : problem.key);
  const panel = el('section', {
    class: `oc oc-submit oc-submit--${page.kind}`,
    tabindex: '-1',
    'aria-label': page.kind === 'customtest' ? 'Run your code on custom input' : `Submit a solution for ${problem.key}`,
  });
  if (onProblemPage && (!handle || !form)) {
    if (import.meta.env.OC_EDITOR_SUBMIT) {
      offerSubmitBox({
        refusal: handle ? 'This page has no form to submit with.' : 'Log in to Codeforces, then submit it again.',
      });
    }
    panel.append(
      el(
        'div',
        { class: 'oc-editor-card' },
        el('div', { class: 'oc-editor-card__head' }, [
          el('h2', { class: 'oc-editor-card__title' }, 'Submit solution'),
          keepUntranslated(el('span', { class: 'oc-editor-card__sub' }, problem.key)),
          handle
            ? el('span', { class: 'oc-submit__closed' }, [
                'This page has no form to submit with. ',
                el('a', { href: submitPagePath(problem) }, 'Open the Submit page'),
              ])
            : el(
                'a',
                {
                  class: 'oc-submit__closed oc-submit__login',
                  href: `/enter?back=${encodeURIComponent(location.pathname)}`,
                },
                'Log in to submit from here.',
              ),
        ]),
      ),
    );
    return panel;
  }
  if (!form) return panel;
  const pageForm: HTMLFormElement = form;
  const nativeLanguage = pageForm.querySelector<HTMLSelectElement>('select[name=programTypeId]');
  if (!nativeLanguage) throw new Error('The Codeforces submit form has no language list');
  const languages: LanguageOption[] = [...nativeLanguage.options].map((option) => [option.value, option.text]);
  /** The draft of a Submit page before a problem is chosen. */
  const unchosenName = nameOfUnchosenDraft(problem.contestId, location.pathname);
  const draftNameOf = (key: string): string =>
    page.kind === 'submit' ? draftNameOnSubmitPage(key, problem.contestId, unchosenName) : key;
  const chosenDraftName = (): string => (page.kind === 'customtest' ? 'customtest' : draftNameOf(currentKey()));
  /** The draft that the box shows and saves to. On a Submit page it follows the chosen problem (`followProblem`). */
  let draftName = chosenDraftName();
  const languageSelect = el(
    'select',
    { class: 'oc-select oc-lang-select', title: 'Language' },
    languages.map(([value, name]) => el('option', { value }, name)),
  );
  const { lastLanguage } = context.settings;
  languageSelect.value =
    lastLanguage && languages.some(([value]) => value === lastLanguage) ? lastLanguage : nativeLanguage.value;
  const picker = languagePicker(languageSelect);
  const card = el('div', { class: 'oc-editor-card' });

  const editor = createCodeEditor(currentKey() || 'custom test', {
    onEscape: () => {
      if (panel.hasAttribute('data-oc-sheet')) {
        showSheet(false);
        expandButton.focus();
        return;
      }
      panel.focus({ preventScroll: true });
    },
    onSubmit: () => {
      void (page.kind === 'customtest' ? runCustomInput() : submit());
    },
    onRunSamples: () => {
      void runSamplesByHand();
    },
  });
  const code = editor.textarea;
  const colorByLanguage = (): void => {
    editor.setLanguage(languageSelect.selectedOptions[0]?.text ?? '');
  };
  colorByLanguage();
  /** The language of the code in the box while this page does not offer it and the person picked no other. */
  let languageNotOffered: CodeLanguage | null = null;
  const nameOfLanguage = (value: string): CodeLanguage => ({
    value,
    name: languages.find(([known]) => known === value)?.[1] ?? '',
  });
  const languageOfCode = (): CodeLanguage => languageNotOffered ?? nameOfLanguage(languageSelect.value);
  /** Picks a language for the person. The setting for new problems stays what the person picked last. */
  const showLanguage = (value: string): void => {
    languageNotOffered = null;
    if (languageSelect.value === value) return;
    languageSelect.value = value;
    picker.refresh();
    colorByLanguage();
    giveValuesToNativeForm();
    languageSelect.dispatchEvent(new Event(LANGUAGE_SHOWN_EVENT));
  };
  /** Code of an older version names no language and leaves the picker alone. */
  const showLanguageOf = ({ lang }: EarlierCode): void => {
    const value = lang ? optionForLanguage(lang, languages) : languageSelect.value;
    if (value !== null) showLanguage(value);
    else languageNotOffered = lang ?? null;
  };
  editor.setColors(context.settings.editorColors);
  const stopFollowingSettings = onSettingsChanged(({ editorColors }) => {
    editor.setColors(editorColors);
  });
  const fileInput = el('input', { type: 'file', accept: SOURCE_FILE_TYPES, hidden: true });
  const draftNote = el('span', { class: 'oc-editor-card__status' }, '');
  const submitButton = el(
    'button',
    {
      class: 'oc-button oc-button--primary',
      type: 'button',
      title:
        page.kind === 'customtest' ? `Run (${shortcutLabel('Mod-Enter')})` : `Submit (${shortcutLabel('Mod-Enter')})`,
      onclick: byUser(() => {
        void (page.kind === 'customtest' ? runCustomInput() : submit());
      }),
    },
    [page.kind === 'customtest' ? 'Run' : 'Submit', el('kbd', { class: 'oc-kbd' }, shortcutLabel('Mod-Enter'))],
  );
  const nativeSource = onProblemPage ? null : pageForm.querySelector<HTMLTextAreaElement>('textarea[name=source]');
  const giveValuesToNativeForm = (): void => {
    if (onProblemPage) return;
    if (nativeSource) nativeSource.value = code.value;
    nativeLanguage.value = languageSelect.value;
  };
  const result = el('div', { class: 'oc-result', role: 'status' });
  const samplesBox = el('div', { class: 'oc-runs', role: 'group', 'aria-label': 'Sample results' });

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  /** Null while the code in the box could not be stored, so nothing takes its place. */
  let lastStoredDraftCode: string | null = '';
  let replacedCode: StoredDraft['replaced'];
  /** The code of the newest submission from this box. */
  let sentDraft: { readonly id: string; readonly code: string } | null = null;
  const savedHereAt = new Set<number>();
  /** When the code in the box was last changed, and the save time of the draft that the box knows. */
  let writtenAt = 0;
  let knownDraftAt = 0;
  const saveFromHere = async (draft: StoredDraft, name: string): Promise<void> => {
    savedHereAt.add(draft.t);
    await saveDraft(name, handle, draft);
    if (name === draftName) knownDraftAt = draft.t;
  };
  const dropPendingSave = (): void => {
    clearTimeout(saveTimer);
    saveTimer = undefined;
  };
  /** Code that the person has copied, because this tab could not keep it over a reload. */
  let copiedCode = '';
  /** The field of Codeforces for the input of a custom test. */
  const customInput = (): HTMLTextAreaElement | null =>
    page.kind === 'customtest' ? pageForm.querySelector<HTMLTextAreaElement>('textarea[name=input]') : null;
  /** Keeps the code with its language, the place in it and the input of a custom test. Tells whether the tab holds the code. */
  const keepBoxForReload = (): boolean => {
    const reloadPlace = draftRecord(draftName, handle);
    const source = code.value === copiedCode ? '' : code.value;
    const place: PlaceInCode = {
      selection: [code.selectionStart, code.selectionEnd],
      scroll: [code.scrollTop, code.scrollLeft, editor.root.scrollTop],
    };
    const time: WrittenTime = { at: writtenAt || Date.now(), over: knownDraftAt };
    keepForReload('code', `${reloadPlace} input`, customInput()?.value ?? '');
    const parts = [
      keepForReload('code', reloadPlace, source),
      keepForReload('code', `${reloadPlace} language`, source && JSON.stringify(languageOfCode())),
      keepForReload('code', `${reloadPlace} place`, source && JSON.stringify(place)),
      keepForReload('code', `${reloadPlace} time`, source && JSON.stringify(time)),
    ];
    return parts.every(Boolean);
  };
  /** Tells whether the code in the box is stored now. */
  const saveTypedCode = async (): Promise<boolean> => {
    dropPendingSave();
    if (isExtensionGone()) {
      keepBoxForReload();
      return false;
    }
    lastStoredDraftCode = code.value;
    const keepsUndoNote = draftNote.querySelector('.oc-draft-note') !== null;
    if (!code.value) {
      if (!keepsUndoNote) void removeDraft(draftName, handle);
      return true;
    }
    const draft: StoredDraft = {
      code: code.value,
      t: Date.now(),
      lang: languageOfCode(),
      ...(sentDraft?.code === code.value && { sent: sentDraft.id }),
      ...(replacedCode && { replaced: replacedCode }),
    };
    const name = draftName;
    try {
      await saveFromHere(draft, name);
      if (name === draftName && !draftNote.querySelector('.oc-draft-note'))
        draftNote.replaceChildren(barNote(draftStatus(code.value), 'Draft saved'));
      return true;
    } catch {
      if (name === draftName) lastStoredDraftCode = null;
      const words = 'This code could not be saved in this browser. Copy it before you leave.';
      // The button in a note holds code that is nowhere else now.
      const offer = draftNote.querySelector('.oc-draft-note');
      const note = barNote(words, 'Not saved. Copy it.');
      if (!offer) draftNote.replaceChildren(note);
      else if (!offer.textContent.includes(words)) offer.prepend(note, ' ');
      return false;
    }
  };
  /** The code in the box was typed or pasted on this page. */
  let isTypedHere = false;
  code.addEventListener('input', () => {
    isTypedHere = true;
    writtenAt = Date.now();
    dropPendingSave();
    followProblem(true);
    saveTimer = setTimeout(() => void saveTypedCode(), DRAFT_SAVE_DELAY_MS);
  });
  window.addEventListener(
    'pagehide',
    () => {
      if (saveTimer !== undefined) void saveTypedCode();
    },
    page.unmounted && { signal: page.unmounted },
  );
  /** Code that a paste or a file replaced while the editor of the Zen strip was closed. */
  let replacedInStrip: { readonly by: string; readonly earlier: EarlierCode } | null = null;
  /** What the last paste or file put in the box, until a press of Submit. */
  let untouchedPaste: string | null = null;
  /** Undo works only for an edit in a visible editor, so the closed editor of the Zen strip opens for the edit. */
  function replaceCode(text: string): void {
    const old = code.value;
    // A wrong paste that nobody edited or submitted must not push out the code that it replaced.
    const kept =
      old === untouchedPaste && replacedCode ? replacedCode : { code: old, t: Date.now(), lang: languageOfCode() };
    const earlier = kept.code.trim() && kept.code !== text ? kept : null;
    if (earlier) replacedCode = earlier;
    const isClosed = document.documentElement.matches('[data-oc-zen~=strip]') && !panel.hasAttribute('data-oc-sheet');
    if (isClosed) panel.setAttribute('data-oc-sheet', '');
    replaceAllText(code, text);
    if (isClosed) panel.removeAttribute('data-oc-sheet');
    untouchedPaste = code.value;
    replacedInStrip = isClosed && earlier ? { by: code.value, earlier } : null;
    if (earlier) offerReplacedDraft(earlier, 'Your earlier code is kept.');
  }
  async function loadSourceFile(file: File): Promise<void> {
    const { text, hasBrokenLetters } = decodeSourceFile(await file.arrayBuffer());
    replaceCode(text);
    const language = languageForFile(file.name, languages, languageSelect.value);
    showLanguage(language ?? languageSelect.value);
    if (hasBrokenLetters)
      showResult(
        'unknown',
        `Some letters of ${file.name} could not be read, because it is not UTF-8. They show as \ufffd. Check them before you submit, or save the file as UTF-8 and open it again.`,
      );
  }
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    await loadSourceFile(file);
    fileInput.value = '';
    if (document.documentElement.matches('[data-oc-zen~=strip]')) submitButton.focus();
  });

  const pasteTarget = el(
    'button',
    {
      class: 'oc-zen-paste oc-submit__strip-only',
      type: 'button',
      title: 'Paste your code anywhere on the page, or open the editor',
      onclick: () => {
        showSheet(true);
      },
    },
    '',
  );
  const stopFocusingEditor = onPageEvent('oc-focus-editor', (_detail, event) => {
    const target = document.documentElement.matches('[data-oc-zen~=strip]') ? pasteTarget : code;
    event.preventDefault();
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target.focus({ preventScroll: true });
  });
  const stopRunningSamples = onPageEvent('oc-run-samples', () => {
    void runSamplesByHand();
  });
  const expandButton = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--sm oc-button--icon oc-submit__strip-only',
      type: 'button',
      title: 'Open the editor (Esc closes it)',
      'aria-label': 'Open the editor',
      'aria-expanded': 'false',
      onclick: () => {
        showSheet(!panel.hasAttribute('data-oc-sheet'));
      },
    },
    expandIcon(),
  );
  function showSheet(open: boolean): void {
    panel.toggleAttribute('data-oc-sheet', open);
    expandButton.setAttribute('aria-expanded', String(open));
    expandButton.setAttribute('aria-label', open ? 'Close the editor' : 'Open the editor');
    if (open) {
      editor.updateGutter();
      code.focus({ preventScroll: true });
    }
  }
  const isInZen = (): boolean => document.documentElement.matches('[data-oc-zen~=strip]');
  /** Zen takes a file dropped anywhere. Elsewhere the box takes it, and the browser would open it beside the code. */
  const takesDrop = (event: DragEvent): boolean =>
    isInZen() || (event.target instanceof Node && panel.contains(event.target));
  document.addEventListener(
    'dragover',
    (event) => {
      if (takesDrop(event) && event.dataTransfer?.types.includes('Files')) event.preventDefault();
    },
    page.unmounted && { signal: page.unmounted },
  );
  document.addEventListener(
    'drop',
    (event) => {
      const file = event.dataTransfer?.files[0];
      if (!file || !takesDrop(event)) return;
      event.preventDefault();
      void loadSourceFile(file).then(() => {
        (isInZen() ? submitButton : code).focus();
      });
    },
    page.unmounted && { signal: page.unmounted },
  );
  if (onProblemPage) {
    // On the closed strip Ctrl + Z uses up the undo step of the hidden text field and changes nothing.
    document.addEventListener(
      'keydown',
      (event) => {
        if (!replacedInStrip || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.code !== 'KeyZ') return;
        const focused = document.activeElement;
        const isInOtherField = focused !== code && !!focused?.matches('input, textarea, select, [contenteditable]');
        if (!event.isTrusted || isInOtherField || code.value !== replacedInStrip.by) return;
        event.preventDefault();
        restoreEarlierCode(replacedInStrip.earlier);
        replacedInStrip = null;
      },
      page.unmounted && { signal: page.unmounted },
    );
    document.addEventListener(
      'paste',
      (event) => {
        if (!pasteBelongsToStrip(document.documentElement, focusedElement())) return;
        const pasted = event.clipboardData?.getData('text/plain') ?? '';
        const file = event.clipboardData?.files[0];
        if (!pasted && !file) return;
        event.preventDefault();
        if (pasted) {
          replaceCode(pasted);
          submitButton.focus();
        } else if (file)
          void loadSourceFile(file).then(() => {
            submitButton.focus();
          });
      },
      page.unmounted && { signal: page.unmounted },
    );
    panel.addEventListener('keydown', (event) => {
      if (isComposingText(event)) return;
      if (event.key === 'Escape' && !event.defaultPrevented && event.target !== code) {
        if (document.documentElement.matches('[data-oc-zen~=strip]')) {
          showSheet(false);
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        } else panel.focus({ preventScroll: true });
        return;
      }
      if (!event.isTrusted || !(event.ctrlKey || event.metaKey) || event.target === code) return;
      if (event.key === 'Enter' && code.value.trim()) {
        event.preventDefault();
        void submit();
      } else if (shortcutKey(event) === "'" && code.value.trim()) {
        event.preventDefault();
        void runSamplesByHand();
      }
    });
  }
  languageSelect.addEventListener('change', () => {
    languageNotOffered = null;
    writtenAt = Date.now();
    if (code.value) void saveTypedCode();
    colorByLanguage();
    dropErrorOfOldCode();
    giveValuesToNativeForm();
    count('submit.lang_change');
    void saveSettings({ lastLanguage: languageSelect.value });
  });

  function offerReplacedDraft(replaced: NonNullable<StoredDraft['replaced']>, label: string, short = ''): void {
    draftNote.replaceChildren(
      el('span', { class: short ? 'oc-draft-note is-long' : 'oc-draft-note' }, [
        barNote(label, short),
        el(
          'button',
          {
            class: 'oc-button oc-button--ghost oc-button--xs',
            type: 'button',
            title: `Put back the draft you had before, saved ${timeAgo(replaced.t)}`,
            onclick: byUser(() => {
              restoreEarlierCode(replaced);
            }),
          },
          barAction('Restore my draft', short ? 'Restore' : 'Restore my draft'),
        ),
      ]),
    );
  }
  function restoreEarlierCode(replaced: EarlierCode): void {
    dropPendingSave();
    // Code that was typed or pasted here exists nowhere else, so the two change places.
    const typed: EarlierCode | null = isTypedHere ? { code: code.value, t: Date.now(), lang: languageOfCode() } : null;
    const next = inTurn(replaced.replaced, typed);
    const restored: StoredDraft = { ...earlierCode(replaced), ...(next && { replaced: next }) };
    void saveFromHere(restored, draftName);
    showStoredDraft(restored, 'Draft restored');
    // What comes back was unsent, so it changes places with the next one too.
    isTypedHere = true;
    code.focus();
  }
  /** The person typed before storage answered. That text stays in the box, and the older code is kept beside it. */
  function keepBesideTypedCode(older: StoredDraft): void {
    replacedCode = inTurn(older.sent ? older.replaced : older);
    if (!replacedCode) return;
    void saveTypedCode();
    offerReplacedDraft(replacedCode, 'Your earlier draft is kept.');
  }
  const showStoredDraft = (draft: StoredDraft, label: string, short = label): void => {
    code.value = draft.code;
    isTypedHere = false;
    showLanguageOf(draft);
    giveValuesToNativeForm();
    lastStoredDraftCode = draft.code;
    writtenAt = draft.t;
    knownDraftAt = draft.t;
    replacedCode = draft.replaced;
    if (draft.sent) sentDraft = { id: draft.sent, code: draft.code };
    const notOffered = languageNotOffered
      ? `Written in ${languageNotOffered.name}, which this page does not offer.`
      : '';
    const shortNotOffered = notOffered && 'Language not offered';
    if (draft.replaced)
      offerReplacedDraft(
        draft.replaced,
        `${notOffered} Your earlier draft is kept.`.trim(),
        notOffered && 'Pick language',
      );
    else draftNote.replaceChildren(barNote(notOffered || `${label} · ${timeAgo(draft.t)}`, shortNotOffered || short));
    editor.updateGutter();
    dropErrorOfOldCode();
    syncButtonsWithEditor();
  };
  const openedName = draftName;
  void readDraft(openedName, handle).then((draft) => {
    const name = openedName;
    if (name !== draftName) return;
    const reloadPlace = draftRecord(name, handle);
    // Versions 1 and 2 kept it under the problem alone.
    const kept = takeKeptForReload('code', reloadPlace) ?? takeKeptForReload('code', name);
    const keptLanguage = takeKeptForReload('code', `${reloadPlace} language`);
    const keptPlace = takeKeptForReload('code', `${reloadPlace} place`);
    const keptInput = takeKeptForReload('code', `${reloadPlace} input`);
    const keptTime = takeKeptForReload('code', `${reloadPlace} time`);
    const written = keptTime ? (JSON.parse(keptTime) as WrittenTime) : null;
    const isOfThisTab = draft?.t === written?.over;
    const isOlder = !!draft && !!written && !isOfThisTab && written.at < draft.t;
    const inputField = customInput();
    if (keptInput && inputField) {
      inputField.value = keptInput;
      inputField.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (kept && kept !== draft?.code) {
      const lang = keptLanguage ? (JSON.parse(keptLanguage) as CodeLanguage) : draft?.lang;
      const own: EarlierCode = { code: kept, t: written?.at ?? Date.now(), ...(lang && { lang }) };
      const other = draft?.sent ? draft.replaced : draft;
      if (code.value) {
        const beside = isOlder ? inTurn(other, own) : inTurn(own, other);
        if (beside) keepBesideTypedCode(beside);
        return;
      }
      if (draft && isOlder) {
        const replaced = inTurn(own, draft.replaced);
        // Not the save time that the other tab knows as its own, so that it takes over the code beside the draft.
        const newer: StoredDraft = { ...draft, t: draft.t + 1, ...(replaced && { replaced }) };
        void saveFromHere(newer, name);
        showStoredDraft(newer, 'Draft restored');
        isTypedHere = !draft.sent;
        return;
      }
      const replaced = inTurn(other);
      const restored: StoredDraft = { ...own, ...(replaced && { replaced }) };
      void saveFromHere(restored, name);
      // An earlier save of the same writing is not worth a word.
      showStoredDraft(isOfThisTab ? own : restored, BACK_AFTER_RELOAD, 'Code kept');
      replacedCode = replaced;
      isTypedHere = true;
      comeBackTo(keptPlace);
    } else if (draft?.code) {
      if (!code.value) {
        showStoredDraft(draft, 'Draft restored');
        if (kept) {
          if (keptLanguage && !isOlder) {
            const inLanguage: StoredDraft = { ...draft, t: Date.now(), lang: JSON.parse(keptLanguage) as CodeLanguage };
            showLanguageOf(inLanguage);
            void saveFromHere(inLanguage, name);
          }
          comeBackTo(keptPlace);
        }
      } else if (code.value !== draft.code) keepBesideTypedCode(draft);
    } else if (!code.value) void offerAcceptedCode();
  });
  /** After a reload that an update asked for, the box looks as the person left it. */
  function comeBackTo(keptPlace: string | null): void {
    const offer = draftNote.querySelector('.oc-draft-note');
    if (!languageNotOffered) {
      const note = barNote(`${BACK_AFTER_RELOAD}${offer ? ' Your earlier draft is kept.' : ''}`, 'Code kept');
      offer?.classList.add('is-long');
      if (offer) offer.firstElementChild?.replaceWith(note);
      else draftNote.replaceChildren(note);
    }
    if (!keptPlace) return;
    const { selection, scroll } = JSON.parse(keptPlace) as PlaceInCode;
    code.focus({ preventScroll: true });
    code.setSelectionRange(...selection);
    [code.scrollTop, code.scrollLeft, editor.root.scrollTop] = scroll;
  }
  /** The box of a solved problem opens empty, with a way back to the code that solved it. */
  async function offerAcceptedCode(): Promise<void> {
    const name = draftName;
    const accepted = await readAcceptedCode(name, handle);
    if (!accepted || code.value || name !== draftName) return;
    draftNote.replaceChildren(
      el('span', { class: 'oc-draft-note' }, [
        barNote('Your accepted code is kept.', 'Accepted'),
        el(
          'button',
          {
            class: 'oc-button oc-button--ghost oc-button--xs',
            type: 'button',
            onclick: byUser(() => {
              replaceCode(accepted.code);
              showLanguageOf(accepted);
              code.focus();
            }),
          },
          'Show it',
        ),
      ]),
    );
  }
  /**
   * On a Submit page the draft belongs to the problem that is chosen now. Takes up a change of the problem: the code in
   * the box is stored for the problem that was left, never for the new one, and then the new problem's draft shows.
   * `isTyped`: the person has already typed for the new problem. Tells whether the problem changed.
   */
  function followProblem(isTyped = false): boolean {
    const name = chosenDraftName();
    if (name === draftName) return false;
    const left = { name: draftName, code: code.value, lang: languageOfCode() };
    const isStored =
      !isTyped && (saveTimer !== undefined || lastStoredDraftCode === null) ? saveTypedCode() : Promise.resolve(true);
    draftName = name;
    replacedCode = undefined;
    sentDraft = null;
    draftNote.replaceChildren();
    dropErrorOfOldCode();
    void isStored.then((stored) => showDraftOfChosenProblem(left, stored && !isTyped));
    void tellLeftSubmit();
    return true;
  }

  async function showDraftOfChosenProblem(
    left: { readonly name: string; readonly code: string; readonly lang: CodeLanguage },
    isStored: boolean,
  ): Promise<void> {
    const name = draftName;
    if (isExtensionGone()) return;
    const draft = await readDraft(name, handle);
    if (name !== draftName || page.unmounted?.aborted) return;
    if (!code.value) {
      if (draft?.code) showStoredDraft(draft, 'Draft restored');
      else {
        syncButtonsWithEditor();
        void offerAcceptedCode();
      }
      return;
    }
    if (isStored && code.value === left.code && left.name !== unchosenName) {
      if (!draft?.code)
        draftNote.replaceChildren(
          barNote(`Still your code of ${left.name}. It is kept there too.`, `Code of ${left.name}`),
        );
      else {
        showStoredDraft(draft, 'Draft restored');
        if (draft.code !== left.code) offerCodeOfLeftProblem(left);
      }
      return;
    }
    // The person wrote this code before the problem was chosen, or typed since. It is for this problem.
    isTypedHere = true;
    if (draft?.code && draft.code !== code.value) keepBesideTypedCode(draft);
    const source = code.value;
    if (!(await saveTypedCode()) || left.name !== unchosenName || source !== left.code) return;
    // Another tab can have written other code there since.
    if ((await readDraft(unchosenName, handle))?.code === source) await removeDraft(unchosenName, handle);
  }

  function offerCodeOfLeftProblem(left: {
    readonly name: string;
    readonly code: string;
    readonly lang: CodeLanguage;
  }): void {
    draftNote.replaceChildren(
      el('span', { class: 'oc-draft-note' }, [
        barNote(`Draft restored. Your code of ${left.name} is kept there.`, `${left.name} is kept`),
        el(
          'button',
          {
            class: 'oc-button oc-button--ghost oc-button--xs',
            type: 'button',
            title: `Put the code of ${left.name} in the box for ${draftName}`,
            onclick: byUser(() => {
              replaceCode(left.code);
              showLanguageOf({ code: left.code, t: 0, lang: left.lang });
              code.focus();
            }),
          },
          barAction('Use it here', 'Use it'),
        ),
      ]),
    );
  }

  const adoptDraftFromOtherTab: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
    const draft = changes[STORAGE_KEYS.draft(draftRecord(draftName, handle))]?.newValue as StoredDraft | undefined;
    const typingHere = document.hasFocus() && document.activeElement === code;
    if (area !== 'local' || !draft?.code || draft.acceptedFrom || savedHereAt.has(draft.t)) return;
    if (draft.code === code.value || draft.code === lastStoredDraftCode) {
      if (!typingHere && draft.code === code.value) showLanguageOf(draft);
      replacedCode = draft.replaced ?? replacedCode;
      return;
    }
    if (code.value === lastStoredDraftCode && !typingHere) {
      showStoredDraft(draft, 'Draft from another tab', 'From another tab');
      return;
    }
    // The next save from here lands over that code, so it is kept beside it. Sent code is on Codeforces.
    if (draft.sent || replacedCode) return;
    replacedCode = earlierCode(draft);
    if (Math.max(...savedHereAt) >= draft.t) void saveTypedCode();
    // The Undo of Clear holds the only copy of the cleared code.
    if (!draftNote.querySelector('.oc-draft-note')) offerReplacedDraft(replacedCode, 'Code from another tab is kept.');
  };
  const stopAdoptingDrafts = onStorageChanged(adoptDraftFromOtherTab);
  // The old script can store nothing any more. The box goes on as a plain text field, and the next script takes over
  // what is in it.
  const stopWaitingForLoss = onExtensionGone(() => {
    editor.setColors(false);
    if (code.value && code.value !== lastStoredDraftCode) keepBoxForReload();
    draftNote.replaceChildren(
      // The button beside it says "Reload to submit", and a phone has no room for these words twice.
      barNote(page.kind === 'customtest' ? 'Reload the page to run.' : 'Reload the page to submit.', 'Updated'),
    );
    if (shown && !shown.isJudged)
      showResult('unknown', [
        'Codeforces has your code. Reload the page to see the verdict, or look in ',
        el('a', { class: 'oc-result__page', href: mySubmissionsPath(problem), target: '_blank' }, 'My submissions'),
        '.',
      ]);
    syncButtonsWithEditor();
  });
  const stopKeepingBox = onKeepTextsNow(() => {
    if (!isExtensionGone() || keepBoxForReload() || busy) return;
    // The person pressed Reload in the notice, which can only say that the code needs a copy.
    offerCopyBeforeReload();
    result.scrollIntoView({ block: 'nearest' });
  });
  page.unmounted?.addEventListener('abort', () => {
    stopWaitingForLoss();
    stopKeepingBox();
    stopFollowingSettings();
    editor.setColors(false);
    stopFocusingEditor();
    stopRunningSamples();
    stopAdoptingDrafts();
    // Later, this save would land over what the card that comes next has stored.
    if (saveTimer !== undefined) void saveTypedCode();
  });

  let busy = false;
  const sentFromHere = new Set<string>();
  const submitPage = onProblemPage ? submitPagePath(problem) : location.pathname;
  /** Set from a press of Submit until its answer is known. */
  let submitOnItsWay: SubmitWatch | null = null;
  let isAnswerKnown = true;
  let waitsToBeSent: (SentCode & { readonly key: string }) | null = null;
  const check = followSiteCheck({
    form: pageForm,
    moves: onProblemPage ? 'form' : 'check',
    afterwards: page.kind === 'customtest' ? 'Your code runs' : 'Your code is sent',
    submitPage: () => submitPageWithCode(),
    sendNatively: () => {
      if (!waitsToBeSent) return;
      const isSameProblem = draftNameOf(waitsToBeSent.key) === chosenDraftName() || page.kind === 'customtest';
      sendNatively(isSameProblem ? waitsToBeSent : { code: code.value, lang: languageSelect.value });
    },
  });
  page.unmounted?.addEventListener('abort', () => {
    check.release();
  });
  let samplesRunning = false;
  let lastRun: (SentCode & CompletedSampleRun) | null = null;
  let couldNotRun: SentCode | null = null;

  /**
   * Stands in for Submit once the extension is gone: loads the page again with the code, and never sends it by itself.
   * The page stays when the tab cannot give the code back.
   */
  function reloadWithCode(): void {
    if (busy) return;
    if (keepBoxForReload()) reloadUnlessTextIsLost();
    else offerCopyBeforeReload();
  }

  const buttonInResult = (label: string, press: () => void): HTMLElement =>
    el(
      'button',
      { class: 'oc-button', type: 'button', 'data-oc-works-alone': 'submit-answer', onclick: byUser(press) },
      label,
    );

  function offerCopyBeforeReload(): void {
    showResult('error', 'This browser cannot keep your code over a reload. Copy it first. The page stays as it is.');
    result.append(buttonInResult('Copy the code', () => void copyBeforeReload()));
    if (page.kind !== 'customtest')
      result.append(
        buttonInResult('Send with the form of Codeforces', () => {
          sendNatively({ code: code.value, lang: languageSelect.value });
        }),
      );
  }

  async function copyBeforeReload(): Promise<void> {
    const source = code.value;
    try {
      await navigator.clipboard.writeText(source);
    } catch {
      code.focus();
      code.select();
      showResult(
        'error',
        `The browser did not let Overclock copy your code. It is selected: press ${shortcutLabel('Mod-c')}, then reload the page.`,
      );
      return;
    }
    copiedCode = source;
    keepBoxForReload();
    showResult('plain', 'Your code is copied. Reload the page, then paste it in the box.');
    result.append(buttonInResult('Reload the page', () => void reloadUnlessTextIsLost()));
  }

  /** The request of the last press may have left, so Codeforces can have the code. */
  let mayHaveLeft = false;

  /**
   * Sends exactly `sent`, also from "Submit now" and "Submit anyway": those answer a check of that code, and the box
   * can hold other code by then, which nothing checked. Another tab can put its draft there.
   */
  async function submit(force = false, sent?: SentCode): Promise<void> {
    if (isExtensionGone()) {
      reloadWithCode();
      return;
    }
    try {
      await checkAndSend(force, sent ?? { code: code.value, lang: languageSelect.value });
    } catch (error) {
      // Whatever broke, "Sending" must not stay on the page as if the code were on its way.
      if (!isExtensionGone()) logError('submit', error);
      if (mayHaveLeft)
        showResult('unknown', [
          'Overclock lost track of this submit. Codeforces may already have your code. Look in ',
          el('a', { class: 'oc-result__page', href: mySubmissionsPath(problem), target: '_blank' }, 'My submissions'),
          ' before you press Submit again.',
        ]);
      else showResult('error', isExtensionGone() ? NOT_SENT_AFTER_UPDATE : 'Something broke. Nothing was submitted.');
    }
  }

  async function checkAndSend(force: boolean, sent: SentCode): Promise<void> {
    if (!busy) mayHaveLeft = false;
    if (busy || isBeingJudged(sent.code)) return;
    if (followProblem()) {
      showResult('error', 'You picked another problem. Look at the code, then press Submit again.');
      return;
    }
    const { code: source, lang: language } = sent;
    if (!source.trim()) {
      showResult('error', 'Write or paste a solution first.');
      code.focus();
      return;
    }
    const isThisCode = (run: SentCode | null): boolean => run?.code === source && run.lang === language;
    if (!force && context.settings.samplesBeforeSubmit && !isThisCode(couldNotRun)) {
      let check: SampleRun | null = lastRun;
      if (!isThisCode(lastRun)) {
        busy = true;
        submitButton.disabled = true;
        showResult('pending', 'Running the samples before submitting…');
        const run = new AbortController();
        const choice = { submitNow: false };
        const samplesWatch = watchSubmit(chosenDraftName(), handle);
        try {
          check = await runSamples({
            sent,
            run,
            submitNow: () => {
              choice.submitNow = true;
              run.abort();
            },
          });
        } finally {
          samplesWatch.end(true);
          busy = false;
          syncButtonsWithEditor();
        }
        if (choice.submitNow) {
          count('submit.anyway');
          await submit(true, sent);
          return;
        }
        if (!check.ran && check.canceled) {
          clearResult();
          return;
        }
      }
      if (check?.ran && !check.passed) {
        // After the check, the sign in or the wait the samples can run, so the next press tries them again.
        if (check.error && !check.stopped) couldNotRun = { code: source, lang: language };
        showResult(
          'error',
          check.stopped
            ? stoppedText(check.stopped, 'samples before submit')
            : check.error
              ? `Could not run the samples: ${asSentence(check.error)} Nothing was submitted.`
              : check.failed
                ? `${check.failed} of ${check.total} ${check.total === 1 ? 'test fails' : 'tests fail'}. Nothing was submitted.`
                : `${check.different} of ${check.total} ${check.different === 1 ? 'outputs is' : 'outputs are'} not the one of the sample, and can still be right. Nothing was submitted.`,
        );
        result.append(
          ...wayOut(check.stopped, 'samples before submit'),
          el(
            'button',
            {
              class: 'oc-button',
              type: 'button',
              onclick: byUser(() => {
                count('submit.anyway');
                void submit(true, sent);
              }),
            },
            'Submit anyway',
          ),
        );
        samplesBox
          .querySelector('.oc-run:is(.is-bad, .is-maybe)')
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return;
      }
    }
    busy = true;
    submitButton.disabled = true;
    if (saveTimer !== undefined) void saveTypedCode();
    const key = currentKey();
    waitsToBeSent = { ...sent, key };
    untouchedPaste = null;
    const watch = watchSubmit(chosenDraftName(), handle);
    submitOnItsWay = watch;
    isAnswerKnown = true;
    try {
      const delivered = await deliver(key, source, language);
      watch.end(isAnswerKnown);
      if (delivered) await follow(delivered, key, sent);
    } finally {
      watch.end(isAnswerKnown);
      submitOnItsWay = null;
      busy = false;
      syncButtonsWithEditor();
    }
  }

  /**
   * Hands the code to Codeforces' own form and lets the browser send it, with a change of the page. The way that is
   * left when Codeforces does not take what this card sends.
   */
  function sendNatively({ code: source, lang: language }: SentCode): void {
    if (hasAccountChanged()) {
      showResult('error', OTHER_ACCOUNT);
      return;
    }
    if (saveTimer !== undefined) void saveTypedCode();
    // The browser sends it with a new page, and that page brings the answer.
    submitOnItsWay?.end(true);
    const native = pageForm.querySelector<HTMLInputElement | HTMLTextAreaElement>('[name=source]');
    const file = pageForm.querySelector<HTMLInputElement>('input[name=sourceFile]');
    if (native) native.value = source;
    if (file) file.value = '';
    if (nativeLanguage) nativeLanguage.value = language;
    // On the form itself and after the site's own listener, which stops the event when it refuses.
    pageForm.addEventListener(
      'submit',
      (event) => {
        if (page.kind === 'customtest' || !event.defaultPrevented) return;
        showResult('error', 'The form of Codeforces did not send the code. It is safe in the box.');
        result.append(submitPageButton());
      },
      { once: true },
    );
    // Not `submit()`: the scripts of Codeforces fill the last fields on the submit event.
    pageForm.requestSubmit();
  }

  function submitPageWithCode(): string {
    return page.kind === 'customtest' ? submitPage : `${submitPage}${CODE_HASH}${currentKey()}`;
  }

  const submitPageButton = (): HTMLElement =>
    el('a', { class: 'oc-button', href: submitPageWithCode(), target: '_blank' }, 'Open the Submit page');

  function showCheckRefusal(reason: string, sent: SentCode): void {
    showResult(
      'error',
      `Codeforces did not take the code: "${asSentence(reason)}" The code is safe in the box. The form of Codeforces brings up its check: the page changes, then complete the check and press Submit.`,
    );
    result.append(
      el(
        'button',
        {
          class: 'oc-button',
          type: 'button',
          onclick: byUser(() => {
            sendNatively(sent);
          }),
        },
        'Send with the form of Codeforces',
      ),
      submitPageButton(),
    );
  }

  /**
   * Sends the code and says what is known about it. Null when Codeforces does not have it, or nobody knows. A refused
   * check is asked for again and the code sent a second time, once: Codeforces took nothing the first time.
   */
  async function deliver(key: string, source: string, language: string, isRepeat = false): Promise<Delivered | null> {
    if (check.isOnPage()) {
      showResult('pending', isRepeat ? 'Codeforces wants a new check…' : 'Waiting for the check…');
      if (!(await check.whenAnswered())) {
        clearResult();
        return null;
      }
    }
    // The form would send the code to the problem that is chosen now.
    if (page.kind === 'submit' && currentKey() !== key) {
      showResult('error', 'You picked another problem before the code was sent. Nothing was submitted.');
      return null;
    }
    showResult('pending', 'Sending to Codeforces…');
    let freshForm: HTMLFormElement | undefined;
    let serverAheadMs: number | null = null;
    if (onProblemPage) {
      try {
        const signal = AbortSignal.timeout(FRESH_FORM_TIMEOUT_MS);
        const response = await fetchNow(location.href, { credentials: 'include', signal });
        const servedAt = Date.parse(response.headers.get('date') ?? '');
        if (!Number.isNaN(servedAt)) serverAheadMs = servedAt - Date.now();
        const fresh = await response.text();
        const reason = stopReasonOf(response, fresh);
        if (reason) {
          showStopped(new StoppedRequest(reason, response.status), 'submit');
          return null;
        }
        const freshPage = new DOMParser().parseFromString(fresh, 'text/html');
        const sender = currentHandle(freshPage);
        if (sender && sender.toLowerCase() !== handle.toLowerCase()) {
          showResult('error', OTHER_ACCOUNT);
          return null;
        }
        freshForm = sidebarSubmitForm(freshPage);
      } catch {
        // Fall back to the form on this page.
      }
    }
    // Without a readable fresh copy, only the other tabs tell whose session this is.
    if (hasAccountChanged()) {
      showResult('error', OTHER_ACCOUNT);
      return null;
    }
    let address: URL;
    try {
      address = submitAddress(pageForm);
    } catch (error) {
      showResult('error', `Nothing was submitted: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
    giveValuesToNativeForm();
    const data = formFields(pageForm);
    // The answer of a check can belong to the token of its page, so with a check nothing comes from the fresh copy.
    if (freshForm && !check.isOnPage()) takeSessionOf(freshForm, address, data);
    data.set('source', source);
    data.set('programTypeId', language);
    data.delete('sourceFile');
    const known = await readLiveState().catch(() => null);
    if (isExtensionGone()) {
      showResult('error', NOT_SENT_AFTER_UPDATE);
      return null;
    }
    // From here to the request nothing may wait: this is the last moment that is certain.
    mayHaveLeft = true;
    const knownIds = new Set([...sentFromHere, ...Object.keys(known?.subs ?? {})]);
    const serverClock = serverAheadMs === null ? undefined : Date.now() + serverAheadMs;
    submitOnItsWay?.sending(serverClock);
    const sentAt = Date.now();
    const lookFor = (why: string, isBusy = false): Promise<Delivered | null> =>
      lookForCode(why, isBusy, {
        key,
        source,
        language: languages.find(([value]) => value === language)?.[1] ?? '',
        notBefore: serverAheadMs === null ? sentAt - UNKNOWN_CLOCK_MS : sentAt + serverAheadMs,
        knownIds,
      });
    let response: Response;
    let answerText: string;
    try {
      response = await fetchNow(address.href, {
        method: 'POST',
        body: data,
        credentials: 'include',
        signal: AbortSignal.timeout(SUBMIT_TIMEOUT_MS),
      });
      answerText = await response.text();
    } catch (error) {
      return await lookFor(
        error instanceof DOMException && error.name === 'TimeoutError'
          ? `Codeforces did not answer for ${SUBMIT_TIMEOUT_MS / 1000} seconds.`
          : 'The connection was lost while sending.',
      );
    } finally {
      submitOnItsWay?.answered();
      check.spend();
    }
    const answer = readSubmitAnswer(
      response,
      answerText,
      { address: address.href, key, handle, knownIds },
      Date.now() - sentAt,
    );
    switch (answer.kind) {
      case 'accepted':
        return { id: answer.id, page: response.url };
      case 'refused':
        if (answer.reason && isCheckRefusal(answer.reason)) {
          if (!isRepeat && check.isOnPage()) return await deliver(key, source, language, true);
          showCheckRefusal(answer.reason, { code: source, lang: language });
          return null;
        }
        showResult('error', answer.reason ?? refusedMessage(answer.status));
        return null;
      case 'stopped':
        showStopped(new StoppedRequest(answer.reason, answer.status), 'submit');
        return null;
      case 'unknown': {
        const isBusy = answer.status === 429 || answer.status === 503;
        return lookFor(
          isBusy
            ? `Codeforces is busy (HTTP ${answer.status}).`
            : answer.status >= 400
              ? `Codeforces answered with an error page (HTTP ${answer.status}).`
              : 'The answer of Codeforces does not show your code.',
          isBusy,
        );
      }
    }
  }

  /** Looks for code that Codeforces may or may not have. Submit stays off meanwhile, so nothing is sent twice. */
  async function lookForCode(
    why: string,
    isBusy: boolean,
    sent: { key: string; source: string; language: string; notBefore: number; knownIds: ReadonlySet<string> },
  ): Promise<Delivered | null> {
    const page = mySubmissionsPath(problem);
    const link = (): HTMLElement =>
      el('a', { class: 'oc-result__page', href: page, target: '_blank' }, 'My submissions');
    showResult('checking', [`${why} Codeforces may already have your code. Looking for it in `, link(), '…']);
    const [, contestId, index] = /^(\d+)(.+)$/.exec(sent.key) ?? [];
    const search =
      handle && contestId && index
        ? await findSentSubmission({ ...sent, contestId: Number(contestId), index, handle })
        : ({ kind: 'unreachable' } as const);
    switch (search.kind) {
      case 'found': {
        // It can also come from another browser or a phone, and then nothing here may count as sent.
        const isThisCode = await isCodeOfSubmission(search.id, sent.source);
        if (isThisCode) return { id: search.id, page };
        isAnswerKnown = false;
        showResult('unknown', [
          `${why} Submission #${search.id} in `,
          link(),
          isThisCode === null
            ? ' can be this code, and Overclock could not check it. Look there before you press Submit again.'
            : ' is new and holds other code. This code was not found. Look there before you press Submit again.',
        ]);
        return null;
      }
      case 'absent':
        showResult('unknown', [
          `${why} Your code was not found in `,
          link(),
          `. ${isBusy ? 'Wait a minute, then press Submit again.' : 'You can press Submit again.'}`,
        ]);
        return null;
      case 'several':
        isAnswerKnown = false;
        showResult('unknown', [
          `${why} More than one new submission in `,
          link(),
          ' can be this code. Look there before you press Submit again.',
        ]);
        return null;
      case 'unreachable':
        isAnswerKnown = false;
        showResult('unknown', [
          `${why} Codeforces may already have your code, and Overclock could not check it. Look in `,
          link(),
          ' before you press Submit again.',
        ]);
        return null;
    }
  }

  async function follow({ id, page: submissions }: Delivered, key: string, sent: SentCode): Promise<void> {
    sentFromHere.add(id);
    playSound('submit-sent');
    count(onProblemPage ? 'submit.inline' : 'submit.page');
    // The API has no Edu contests, so nobody can follow the verdict but the page of the submissions.
    const isFollowed = problem.kind !== 'edu';
    let state: LiveState | null = null;
    if (isFollowed)
      try {
        state = await trackSubmission({
          id,
          key,
          handle,
          name: onProblemPage ? readProblemTitle() || key : key,
          cid: Number(/^\d+/.exec(key)?.[0]) || problem.contestId,
          inline: onProblemPage ? location.pathname : undefined,
          listPage: mySubmissionsPath(problem),
          ...(problem.kind === 'group' && { base: problem.basePath, byPage: true }),
          roundEndsAt: roundEndOnPage() ?? undefined,
        });
      } catch {
        // Storage may fail. The submission is sent all the same, and the person has to know it.
      }
    if (!isExtensionGone()) {
      void saveSettings({ lastLanguage: languageSelect.value });
      void forgetUserSummary(handle);
    }
    await keepDraftUntilAccepted(key, sent, id);
    if (!onProblemPage || !isFollowed) {
      location.assign(submissions);
      return;
    }
    sentDraft = { id, code: sent.code };
    const submission = state?.subs[id];
    if (submission) {
      void startLivePoller(handle);
      showVerdictOf(submission, state);
      // The verdict may have come while the draft was saved.
      void readLiveState().then(followLiveState);
    } else
      showResult('unknown', [
        'Codeforces has your code. Overclock could not store it, so look for the verdict in ',
        el('a', { class: 'oc-result__page', href: submissions, target: '_blank' }, 'My submissions'),
        '.',
      ]);
  }

  /** Says what is known about a submit whose page the person left before the answer. Asks Codeforces nothing. */
  async function tellLeftSubmit(): Promise<void> {
    const name = draftName;
    const left = page.kind === 'customtest' ? null : await readLeftSubmit(name, handle);
    if (left && !busy && name === draftName) showLeftSubmit(left);
  }

  function showLeftSubmit({ step, seen, t }: OpenSubmit): void {
    const link = (words: string): HTMLElement =>
      el('a', { class: 'oc-result__page', href: mySubmissionsPath(problem), target: '_blank' }, words);
    if (seen)
      showResult('unknown', [
        `Submission #${seen} of this problem came after a submit that got no answer, ${timeAgo(t)}. Overclock did not check which code it holds. Look in `,
        link('My submissions'),
        ' before you press Submit again.',
      ]);
    else if (step === 'preparing')
      showResult(
        'unknown',
        'You left the page before the code was sent. Nothing was submitted. Press Submit to send what is in the box.',
      );
    else
      showResult('unknown', [
        `A submit got no answer, ${timeAgo(t)}. Codeforces may have it. Look in `,
        link('My submissions'),
        ' before you press Submit again.',
      ]);
  }
  const onSeenSubmit: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
    const left = changes[STORAGE_KEYS.openSubmit(draftRecord(draftName, handle))]?.newValue as OpenSubmit | undefined;
    if (area === 'local' && left?.seen) void tellLeftSubmit();
  };
  const stopSeeingSubmits = onStorageChanged(onSeenSubmit);
  page.unmounted?.addEventListener('abort', stopSeeingSubmits);

  /** The button to the page where the person can pass the check or sign in; none when only waiting helps. */
  function wayOut(stopped: StoppedRequest | undefined, action: StoppedAction): HTMLElement[] {
    if (!stopped || stopped.reason === 'busy') return [];
    const isSignIn = stopped.reason === 'signed-out';
    const page = action === 'submit' ? submitPage : '/problemset/customtest';
    return [
      el(
        'a',
        {
          class: 'oc-button',
          href: isSignIn ? `/enter?back=${encodeURIComponent(location.pathname)}` : page,
          target: '_blank',
        },
        isSignIn ? 'Sign in' : 'Open Codeforces',
      ),
    ];
  }

  function showStopped(stopped: StoppedRequest, action: StoppedAction): void {
    showResult('error', stoppedText(stopped, action));
    result.append(...wayOut(stopped, action));
  }

  function refusedMessage(status: number): Children {
    return [
      `Codeforces did not accept the submission (HTTP ${status}). Open the `,
      el(
        'a',
        {
          class: 'oc-result__page',
          href: submitPage,
          target: '_blank',
        },
        'Submit page',
      ),
      ' to see why.',
    ];
  }

  /**
   * Keeps the sent code under the problem it was sent to. The person can have picked another problem since, whose draft
   * is in the box then. Storage may fail; the submission is already sent, so its verdict must still show.
   */
  async function keepDraftUntilAccepted(key: string, { code: source, lang }: SentCode, id: string): Promise<void> {
    const name = draftNameOf(key);
    if (name !== draftName) {
      await saveFromHere({ code: source, t: Date.now(), lang: nameOfLanguage(lang), sent: id }, name).catch(
        () => undefined,
      );
      return;
    }
    dropPendingSave();
    const changed = code.value !== source;
    lastStoredDraftCode = code.value;
    const draft: StoredDraft = {
      code: code.value || source,
      t: Date.now(),
      lang: code.value ? languageOfCode() : nameOfLanguage(lang),
      ...((!changed || !code.value) && { sent: id }),
      ...(replacedCode && { replaced: replacedCode }),
    };
    try {
      await saveFromHere(draft, name);
      if (!replacedCode) draftNote.replaceChildren(barNote('Draft kept in this browser.', 'Draft kept'));
    } catch {
      draftNote.replaceChildren(barNote('The draft could not be saved in this browser.', 'Draft not saved'));
    }
  }

  /** The submission whose verdict the box shows, as last drawn. */
  let shown: {
    readonly id: string;
    readonly drawn: string;
    readonly isJudged: boolean;
    /** Codeforces lists it and judges it now. */
    readonly isOnItsWay: boolean;
  } | null = null;
  /** Submissions whose place in the box something newer took. They do not come back to it. */
  const leftToPill = new Set<string>();

  /** Codeforces refuses the same code twice, so a second press would only replace the coming verdict by an error. */
  function isBeingJudged(source: string): boolean {
    return !!shown?.isOnItsWay && sentDraft?.id === shown.id && sentDraft.code === source;
  }

  function showVerdictOf(submission: LiveSubmission, state: LiveState | null): void {
    const id = String(submission.id);
    const isJudged = !!submission.doneAt;
    const unknown = unknownState(submission, state);
    const noticed = noticedVerdict(submission);
    const known = isJudged ? submission : noticed;
    const text = known
      ? judgedVerdictText(known)
      : unknown === 'silent'
        ? 'Sent. Overclock cannot get the verdict now. It keeps asking.'
        : unknown
          ? 'Sent. Codeforces shows no verdict yet. Overclock keeps asking.'
          : pendingVerdictText(submission);
    // The result is a live region, so the same text is not written again on every poll.
    const drawn = `${id} ${isJudged ? 'judged' : 'open'} ${text}`;
    if (shown?.drawn === drawn) return;
    const hasJustLanded = isJudged && shown?.id === id && !shown.isJudged;
    drawResult(known ? verdictTone(known.verdict) : 'pending', text, {
      id,
      link:
        problem.kind === 'problemset'
          ? `/problemset/submission/${problem.contestId}/${id}`
          : liveSubmissionLink({ ...submission, base: problem.basePath }),
      ...(hasRunFacts(submission) && { meta: `${submission.ms ?? 0} ms · ${submission.kb ?? 0} KB` }),
      ...(canShowFailedTest(submission) && { failedTest: submission.passed + 1 }),
    });
    shown = { id, drawn, isJudged, isOnItsWay: !isJudged && !unknown };
    showInBox(id);
    syncButtonsWithEditor();
    if (!hasJustLanded) return;
    const { verdict, testset } = submission;
    void playVerdictSoundOnce(id, verdictSound(verdict), text);
    if (context.settings.verdictAnimation) {
      playVerdictBloom(card, verdict, {
        word: result.querySelector('.oc-result__text'),
        dot: result.querySelector('.oc-result__icon'),
      });
    }
    if (verdict !== 'OK') return;
    emitPageEvent('oc-accepted', { key: problem.key, id });
    const isFinal = isFinalAccept(verdict, testset);
    if (isFinal) void setSentDraftAside(problem.key, id, handle);
    if (draftNote.textContent.startsWith('Draft kept'))
      draftNote.replaceChildren(
        ...(isOnPretests(testset) ? [barNote('Draft kept until the full tests.', 'Draft kept')] : []),
      );
  }

  /**
   * Shows what the shared state says about this problem: the submission the box follows, or the newest one of this
   * person when the page was loaded again or another tab sent it.
   */
  function followLiveState(state: LiveState): void {
    if (busy) return;
    const newest = newestSubmissionOf(state, problem.key, handle);
    const current = shown && state.subs[shown.id];
    if (newest && !leftToPill.has(String(newest.id)) && (!current || newest.t > current.t)) {
      // An error or a question about the last press is more urgent than an older verdict.
      if (shown || !result.childElementCount) showVerdictOf(newest, state);
      return;
    }
    if (current) {
      const { passed, verdict } = current;
      if (verdict === 'TESTING' && passed > shownPassed && !noticedVerdict(current)) playSound('judging-progress');
      shownPassed = passed;
      showVerdictOf(current, state);
    } else if (shown && !shown.isJudged) {
      showResult('unknown', [
        'Overclock stopped waiting for the verdict. Look in ',
        el('a', { class: 'oc-result__page', href: mySubmissionsPath(problem), target: '_blank' }, 'My submissions'),
        '.',
      ]);
    }
  }
  let shownPassed = 0;
  if (onProblemPage && problem.kind !== 'edu') {
    const onLiveState: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
      const state = changes[STORAGE_KEYS.liveVerdicts]?.newValue as LiveState | undefined;
      if (area === 'local' && state) followLiveState(state);
    };
    const stopFollowingVerdicts = onStorageChanged(onLiveState);
    page.unmounted?.addEventListener('abort', stopFollowingVerdicts);
    const stopFollowingNotices = onVerdictNoticed(() => {
      if (!isExtensionGone()) void readLiveState().then(followLiveState);
    });
    page.unmounted?.addEventListener('abort', stopFollowingNotices);
    void readLiveState().then((state) => {
      followLiveState(state);
      if (shown && !shown.isJudged) void startLivePoller(handle);
    });
  }

  /** Whatever the box says next is not about the submission it followed, so the pill takes that one over. */
  function stopShowingVerdict(): void {
    if (shown) leftToPill.add(shown.id);
    shown = null;
    showInBox(null);
  }

  function clearResult(): void {
    stopShowingVerdict();
    result.className = 'oc-result';
    result.replaceChildren();
    card.classList.remove('is-invalid');
  }

  function showResult(kind: ResultKind, text: Children, meta?: string): void {
    stopShowingVerdict();
    drawResult(kind, text, { meta });
  }

  function drawResult(
    kind: ResultKind,
    text: Children,
    about: { id?: string; link?: string; meta?: string | undefined; failedTest?: number } = {},
  ): void {
    const { id, link, meta, failedTest } = about;
    // A note such as "Could not run" is about an earlier press than this result.
    if (samplesBox.querySelector('.oc-runs__note')) samplesBox.replaceChildren();
    result.className = `oc-result is-${kind}`;
    card.classList.toggle('is-invalid', kind === 'error');
    result.replaceChildren(
      ...[
        el(
          'span',
          { class: 'oc-result__icon' },
          kind === 'pending' || kind === 'checking'
            ? el('i', { class: 'oc-spinner' })
            : kind === 'error'
              ? crossIcon()
              : lineIcon(TONE_ICONS[kind === 'unknown' ? 'warn' : kind], 14),
        ),
        id
          ? keepUntranslated(el('span', { class: 'oc-result__text' }, text))
          : el('span', { class: 'oc-result__text' }, text),
        meta ? el('span', { class: 'oc-result__meta' }, meta) : null,
        id && failedTest
          ? el(
              'button',
              {
                class: 'oc-button oc-button--sm oc-live-view',
                type: 'button',
                title: `Show the input, expected answer and your output of test ${failedTest}`,
                onclick: byUser(() => {
                  emitPageEvent('oc-open-test', { id });
                }),
              },
              `View test ${failedTest}`,
            )
          : null,
        id
          ? el('a', { class: 'oc-result__link', href: link, target: '_blank', title: 'Open the submission' }, `#${id}`)
          : null,
      ].filter((node) => node !== null),
    );
  }

  const clearButton = el(
    'button',
    {
      class: 'oc-button oc-button--ghost',
      type: 'button',
      onclick: byUser(() => {
        const old = code.value;
        if (!old) return;
        code.focus();
        code.select();
        runEditCommand('delete');
        samplesBox.replaceChildren();
        clearResult();
        draftNote.replaceChildren(
          el('span', { class: 'oc-draft-note' }, [
            'Cleared.',
            el(
              'button',
              {
                class: 'oc-button oc-button--ghost oc-button--xs',
                type: 'button',
                onclick: () => {
                  code.focus();
                  code.select();
                  insertManyLines(code, old);
                  draftNote.textContent = 'Restored';
                },
              },
              'Undo',
            ),
          ]),
        );
        setTimeout(() => {
          if (draftNote.querySelector('.oc-draft-note')) draftNote.textContent = '';
        }, 6000);
      }),
    },
    'Clear',
  );
  const runButton = el(
    'button',
    {
      class: 'oc-button',
      type: 'button',
      title: `Run the samples on Codeforces (${shortcutLabel("Mod-'")})`,
      onclick: byUser(() => {
        void runSamplesByHand();
      }),
    },
    [
      playIcon(),
      el('span', {}, ['Run', el('span', { class: 'oc-bar-words' }, ' samples')]),
      el('kbd', { class: 'oc-kbd' }, shortcutLabel("Mod-'")),
    ],
  );

  async function runSamplesByHand(): Promise<void> {
    if (isExtensionGone()) {
      showReloadNotice();
      return;
    }
    if (samplesRunning) return;
    count('samples.run');
    await runSamples();
  }

  async function runSamples(wait?: SubmitWait): Promise<SampleRun> {
    const obstacle = sampleRunObstacle();
    if (obstacle) {
      samplesBox.replaceChildren(el('div', { class: 'oc-runs__note' }, obstacle));
      return { ran: false };
    }
    const tests = await collectSampleTests(problem.key);
    if (!tests.length) {
      samplesBox.replaceChildren(el('div', { class: 'oc-runs__note' }, 'This problem has no samples on the page.'));
      return { ran: false };
    }
    const { code: ranCode, lang: ranLanguage } = wait?.sent ?? { code: code.value, lang: languageSelect.value };
    if (!ranCode.trim()) {
      showResult('error', 'Write or paste a solution first.');
      return { ran: false };
    }
    samplesRunning = true;
    runButton.disabled = true;
    const cancelRun = wait?.run ?? new AbortController();
    const cancel = (): void => {
      cancelRun.abort();
    };
    const cards = tests.map((test, i) => sampleRow(problem.key, i, test, null, wait ? undefined : cancel));
    const waitRow = wait ? submitWaitRow(cancel, wait.submitNow) : null;
    samplesBox.replaceChildren(...(waitRow ? [waitRow] : []), ...cards);
    const outcomes = tests.map((): SampleOutcome | null => null);
    const report = (phase: SampleRunReport['phase']): void => {
      reportSampleRun({ phase, tests, outcomes: [...outcomes], cancel: wait ? undefined : cancel });
    };
    report('running');
    const runStartedAt = Date.now();
    const elapsedTimer = setInterval(() => {
      const seconds = Math.round((Date.now() - runStartedAt) / 1000);
      for (const node of samplesBox.querySelectorAll('.oc-run__elapsed')) node.textContent = `${seconds} s`;
    }, 1000);
    try {
      for (const [i, test] of tests.entries()) {
        const pending = cards[i];
        if (!pending || !samplesBox.contains(pending)) continue;
        const run = await runOnCodeforces(ranCode, ranLanguage, test.input, cancelRun.signal);
        if (samplesBox.contains(pending)) pending.replaceWith(sampleRow(problem.key, i, test, run));
        outcomes[i] = judgeSampleRun(test, run);
        report('running');
      }
      report('finished');
      const failed = samplesBox.querySelectorAll('.oc-run.is-bad').length;
      const different = samplesBox.querySelectorAll('.oc-run.is-maybe').length;
      const total = samplesBox.querySelectorAll('.oc-run').length;
      const passed = !failed && !different;
      lastRun = { code: ranCode, lang: ranLanguage, ran: true, passed, failed, different, total };
      couldNotRun = null;
      if (failed || passed) playSound(failed ? 'samples-failed' : 'samples-passed');
      return lastRun;
    } catch (error) {
      report('stopped');
      if (cancelRun.signal.aborted) {
        const note = wait ? 'Sample run canceled. Nothing was submitted.' : 'Sample run canceled.';
        samplesBox.replaceChildren(el('div', { class: 'oc-runs__note' }, note));
        return { ran: false, canceled: true };
      }
      const message = error instanceof Error ? error.message : String(error);
      const stopped = error instanceof StoppedRequest ? error : undefined;
      // What the finished samples said stays: the person waited for it.
      for (const row of samplesBox.querySelectorAll('.oc-run.is-run, .oc-runs__note')) row.remove();
      samplesBox.append(
        el('div', { class: 'oc-runs__note' }, [
          stopped ? stoppedText(stopped, 'samples') : `Could not run: ${message}`,
          ...wayOut(stopped, 'samples'),
        ]),
      );
      return { ran: true, passed: false, error: message, stopped, failed: 0, different: 0, total: tests.length };
    } finally {
      waitRow?.remove();
      clearInterval(elapsedTimer);
      samplesRunning = false;
      syncButtonsWithEditor();
    }
  }

  const quickHint = quickResubmitHint(currentKey(), handle, submitButton);

  async function runCustomInput(): Promise<void> {
    if (isExtensionGone()) {
      reloadWithCode();
      return;
    }
    if (busy) return;
    if (!code.value.trim()) {
      showResult('error', 'Write or paste a solution first.');
      code.focus();
      return;
    }
    const input = customInput();
    const output = pageForm.querySelector<HTMLTextAreaElement>('textarea[name=output]');
    giveValuesToNativeForm();
    busy = true;
    submitButton.disabled = true;
    const [ranCode, ranLanguage] = [code.value, languageSelect.value];
    waitsToBeSent = { code: ranCode, lang: ranLanguage, key: '' };
    try {
      if (check.isOnPage()) {
        showResult('pending', 'Waiting for the check…');
        if (!(await check.whenAnswered())) {
          clearResult();
          return;
        }
      }
      showResult('pending', 'Running on Codeforces…');
      // The site's own page sends its whole form with a run, so a field that it adds goes along.
      const fields = formFields(pageForm);
      const run = await runOnCodeforces(ranCode, ranLanguage, input?.value ?? '', undefined, fields).finally(() => {
        check.spend();
      });
      if (output) output.value = (run.output ?? '').replace(/\r/g, '');
      const failed = !!run.verdict && !run.verdict.includes('OK');
      showResult(failed ? 'bad' : 'ok', run.verdict ?? 'Finished', run.stat ? String(run.stat) : undefined);
    } catch (error) {
      if (error instanceof StoppedRequest) showStopped(error, 'custom input');
      else showResult('error', `Could not run: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      busy = false;
      syncButtonsWithEditor();
    }
  }

  /** An error is about the code and the language that were sent. Its "Submit anyway" must not outlive them. */
  function dropErrorOfOldCode(): void {
    if (code.value.trim() && result.classList.contains('is-error') && !busy) clearResult();
  }

  function offerReloadToSubmit(): void {
    submitButton.disabled = false;
    if (submitButton.hasAttribute('data-oc-works-alone')) return;
    submitButton.setAttribute('data-oc-works-alone', 'submit-reload');
    submitButton.title = 'Loads the page again. Your code comes back, and nothing is sent.';
    const label = page.kind === 'customtest' ? 'Reload to run' : 'Reload to submit';
    submitButton.replaceChildren(label, el('kbd', { class: 'oc-kbd' }, shortcutLabel('Mod-Enter')));
  }

  const foot = el('div', { class: 'oc-editor-card__foot' }, [
    draftNote,
    quickHint,
    clearButton,
    onProblemPage ? runButton : null,
    submitButton,
  ]);

  function syncButtonsWithEditor(): void {
    const empty = !code.value.trim();
    clearButton.disabled = !code.value;
    if (!busy && isExtensionGone()) offerReloadToSubmit();
    else if (!busy) submitButton.disabled = empty || isBeingJudged(code.value);
    if (!samplesRunning) runButton.disabled = empty;
    panel.toggleAttribute('data-oc-has-code', !empty);
    pasteTarget.replaceChildren(
      ...(empty
        ? ['Paste your code', el('kbd', { class: 'oc-kbd' }, shortcutLabel('Mod-v'))]
        : [
            el('span', { class: 'oc-zen-paste__size' }, [
              codeSize(code.value).split(', ')[0],
              el('span', { class: 'oc-zen-paste__bytes' }, `, ${codeSize(code.value).split(', ')[1]}`),
            ]),
          ]),
    );
    if (empty && !draftNote.querySelector('.oc-draft-note')) draftNote.replaceChildren(barNote(NO_CODE));
    else if (!empty && draftNote.textContent === NO_CODE) draftNote.replaceChildren();
    const reason = empty ? NO_CODE : isBeingJudged(code.value) ? 'This code is being judged now.' : '';
    // On the bar: a disabled button takes no pointer, so its own tooltip never shows.
    foot.title = reason;
    for (const button of [submitButton, runButton])
      if (button.disabled && reason) button.setAttribute('aria-description', reason);
      else button.removeAttribute('aria-description');
  }
  code.addEventListener('input', () => {
    dropErrorOfOldCode();
    syncButtonsWithEditor();
    giveValuesToNativeForm();
  });
  syncButtonsWithEditor();
  void tellLeftSubmit();

  const keyLabel = keepUntranslated(el('span', { class: 'oc-editor-card__sub' }, currentKey()));
  if (page.kind === 'submit')
    for (const field of pageForm.querySelectorAll('[name=submittedProblemIndex], [name=submittedProblemCode]'))
      for (const type of ['change', 'input'])
        field.addEventListener(type, () => {
          keyLabel.textContent = currentKey();
          // Each letter of a problem code fires `input`: 1932C on the way to 1932C1 is no choice yet.
          if (type === 'change') followProblem();
        });
  if (page.kind === 'submit') {
    // A script of the site, or the browser after a reload, can change the problem without an event.
    code.addEventListener('focus', () => followProblem());
    window.addEventListener('pageshow', () => followProblem(), { signal: page.unmounted });
  }
  card.append(
    el('div', { class: 'oc-editor-card__head' }, [
      el('h2', { class: 'oc-editor-card__title' }, onProblemPage ? 'Submit solution' : 'Source code'),
      page.kind === 'customtest' ? null : keyLabel,
      el('div', { class: 'oc-editor-card__tools' }, [
        picker.root,
        onProblemPage ? pasteTarget : null,
        codeTextSizeControl(editor.setTextSize, page.unmounted),
        onProblemPage ? expandButton : null,
        el(
          'button',
          {
            class: 'oc-button oc-button--ghost oc-button--sm',
            type: 'button',
            onclick: () => {
              fileInput.click();
            },
            title: 'Open file, or drop it on the editor',
          },
          [fileIcon(), el('span', { class: 'oc-bar-words' }, 'Open file')],
        ),
        fileInput,
      ]),
    ]),
    editor.root,
    check.root,
    foot,
  );
  panel.append(card, result, samplesBox);
  editor.updateGutter();
  if (import.meta.env.OC_EDITOR_SUBMIT && onProblemPage) {
    const submitFromEditor = async (source: string, language: string): Promise<void> => {
      dropPendingSave();
      try {
        // Text typed in the last moment is not saved yet, and only a saved draft can be set aside.
        if (code.value && code.value !== lastStoredDraftCode)
          await saveFromHere(
            {
              code: code.value,
              t: Date.now(),
              lang: languageOfCode(),
              ...(replacedCode && { replaced: replacedCode }),
            },
            draftName,
          );
        await saveSubmissionAsDraft(draftName, handle, source, nameOfLanguage(language));
      } catch {
        showResult('error', 'Your draft could not be set aside, so nothing was submitted.');
        return;
      }
      showLanguage(language);
      // Another tab can have saved other code since. That is set aside; only the code that the card showed is sent.
      const stored = await readDraft(draftName, handle);
      const replaced = stored && stored.code !== source ? earlierCode(stored) : stored?.replaced;
      const lang = nameOfLanguage(language);
      showStoredDraft({ code: source, t: Date.now(), lang, ...(replaced && { replaced }) }, 'From your editor');
      await submit();
    };
    offerSubmitBox({ panel, languageSelect, isBusy: () => busy, submit: submitFromEditor });
  }
  return panel;
}
