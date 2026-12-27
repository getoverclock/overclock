import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { parseProblemRoute, type ProblemRoute } from '@/platforms/codeforces/page-routes';
import {
  isSplitDrawn,
  onProblemLayoutChanged,
  problemLayoutSwitch,
  runAroundLayoutChange,
  withholdProblemLayout,
} from '@/platforms/codeforces/problem-layout';
import {
  collectSampleTests,
  onSampleRun,
  readPageSamples,
  reportSampleRun,
  type SampleTest,
} from '@/platforms/codeforces/sample-tests';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { contestTimeLeftLabel } from '@/platforms/codeforces/ui/contest-time-left';

import { splitLine } from './divider';
import { keepReadingPlace } from './reading-place';
import { sidebarButton } from './sidebar-sheet';
import { runSummary, testsPanel } from './tests-panel';
import { deskSamples } from './work-side';

/** The least width of a side, the gutter between them, and the room the code box and the tests panel keep. */
const SIDE_MIN = 480;
const GUTTER = 48;
const TESTS_MIN = 160;
const CODE_AND_GAPS = 374;
/** The least height of the samples in Desk. The style sheet holds the one of the code box. */
const SAMPLES_MIN = 96;

const SWITCH_FADE_MS = 200;

/** The right side of the split layouts, Desk and Bench. In Column its nodes are on the page and not drawn. */
export const problemDesk: ContentFeature = {
  name: 'problem-desk',
  topFrameOnly: true,
  matches: (url) => parseProblemRoute(url.pathname) !== null,
  async start(url) {
    const problem = parseProblemRoute(url.pathname);
    if (!problem) return;
    // Read before the page is parsed, so the kept tests are there when the samples are drawn.
    const early: { kept?: SampleTest[] } = {};
    void collectSampleTests(problem.key).then((all) => {
      early.kept = all.filter((test) => test.kept);
    });
    await whenDocumentReady();
    const holder = document.querySelector<HTMLElement>('#pageContent > .problemindexholder');
    if (!holder?.querySelector('.problem-statement')) {
      withholdProblemLayout();
      return;
    }
    const side = mountWorkSide(problem, holder);
    side.setTests([...readPageSamples(), ...(early.kept ?? [])]);
    if (import.meta.env.DEV && location.hash.includes('oc-run=')) setTimeout(showMadeUpRun);
    if (!early.kept) side.setTests(await collectSampleTests(problem.key));
  },
};

/** Development builds only: `#oc-run=failed` or `#oc-run=passed` shows the results of a run that never took place. */
function showMadeUpRun(): void {
  const tests = readPageSamples();
  const bad = location.hash.includes('oc-run=failed') ? Math.min(1, tests.length - 1) : -1;
  const outcomes = tests.map((test, i) => ({
    passed: i !== bad,
    crashed: false,
    verdict: i === bad ? 'Different from the sample' : 'Passed',
    output: i === bad ? `${test.output.trimEnd()}\n0\n` : test.output,
    time: '31 ms, 0 KB',
  }));
  reportSampleRun({ phase: 'running', tests, outcomes: tests.map(() => null) });
  reportSampleRun({ phase: 'finished', tests, outcomes });
}

function mountWorkSide(problem: ProblemRoute, holder: HTMLElement): { setTests(tests: SampleTest[]): void } {
  const content = holder.parentElement ?? holder;
  // The split draws the messages of the site in one row over both sides, where two of them would cover each other.
  const messages = [...content.children].filter((child) =>
    child.matches('div:not([class*="oc-"], .problemindexholder, .diff-popup)'),
  );
  if (messages.length > 1) {
    const row = el('div', { class: 'oc-desk-messages' });
    messages[0]?.before(row);
    row.append(...messages);
  }
  const samples = deskSamples(problem.key);
  const panel = testsPanel(problem.key);
  // No class `oc`: its rule for less motion would stop the scroll from giving this side the room of the header.
  const work = el('div', { class: 'oc-work-side' });
  keepWheelInside(work);
  const workHeight = (): number => work.clientHeight - parseFloat(getComputedStyle(work).paddingTop);
  const sides = splitLine({
    setting: 'problemDeskRatio',
    kind: 'sides',
    label: 'Resize the two sides',
    follows: [content, holder],
    measure: () => {
      const total = content.clientWidth - parseFloat(getComputedStyle(content).paddingRight) - GUTTER;
      const min = Math.max(Math.min(SIDE_MIN, total / 2), total * 0.3);
      const size = sides.getBoundingClientRect().left - (GUTTER - sides.offsetWidth) / 2;
      return { size: size - content.getBoundingClientRect().left, total, min, max: total - min };
    },
  });
  const samplesLine = splitLine({
    setting: 'problemSamplesRatio',
    kind: 'samples',
    label: 'Resize the samples',
    follows: [work, samples.list],
    measure: () => {
      const total = workHeight();
      const { list } = samples;
      const size = list.getBoundingClientRect().height;
      const whole = list.scrollHeight > list.clientHeight ? list.scrollHeight : size;
      const card = content.querySelector('.oc-submit > .oc-editor-card');
      // The site's check against bots stands in the card and takes no room from the code.
      const check = card?.querySelector('.oc-check')?.getBoundingClientRect().height ?? 0;
      const code = (card?.getBoundingClientRect().height ?? 0) - check;
      const rest = Math.max(
        size,
        Math.min(whole, size + code - (card ? parseFloat(getComputedStyle(card).minHeight) || 0 : 0)),
      );
      return { size, total, min: Math.min(SAMPLES_MIN, whole), max: rest, rest };
    },
  });
  const testsLine = splitLine({
    setting: 'problemBenchRatio',
    kind: 'tests',
    label: 'Resize the tests',
    follows: [work, panel.root],
    measure: () => {
      const total = workHeight();
      const min = Math.max(TESTS_MIN, total * 0.15);
      const max = Math.max(min, Math.min(total - CODE_AND_GAPS, total * 0.6));
      return { size: panel.root.getBoundingClientRect().height, total, min, max };
    },
  });

  /** Puts the nodes around the submit box in reading order: samples before it for Desk, tests after it for Bench. */
  const place = (): void => {
    const submit = content.querySelector(':scope > .oc-submit');
    content.toggleAttribute('data-oc-no-code', !submit?.querySelector('.oc-editor'));
    if (!work.isConnected) holder.after(sides, work);
    work.replaceChildren(samples.label, samples.list, samplesLine, ...(submit ? [submit] : []), testsLine, panel.root);
    if (submit) followSubmitBox(submit);
  };
  place();
  followRoomOverSplit(holder);
  if (!work.querySelector(':scope > .oc-submit')) {
    // The submit box mounts in the same task as this feature, before or after it.
    const waiting = new MutationObserver(() => {
      if (!content.querySelector(':scope > .oc-submit')) return;
      waiting.disconnect();
      place();
    });
    waiting.observe(content, { childList: true });
  }

  function followSubmitBox(submit: Element): void {
    const summary = el('div', { class: 'oc-tests-summary', role: 'status' });
    submit.querySelector('.oc-editor-card__foot')?.prepend(summary);
    const hideSummary = (): void => {
      submit.removeAttribute('data-oc-tests-summary');
      summary.textContent = '';
    };
    // Capture, because code from a file or the clipboard arrives with an input event that does not bubble.
    submit.addEventListener(
      'input',
      () => {
        panel.markStale();
        samples.markStale();
        hideSummary();
      },
      true,
    );
    const result = submit.querySelector('.oc-result');
    // The foot has room for one line, so the verdict of a submit replaces the words about the tests.
    if (result) new MutationObserver(hideSummary).observe(result, { childList: true });
    onSampleRun((report) => {
      panel.showRun(report);
      samples.showRun(report);
      hideSummary();
      if (report.phase !== 'finished') return;
      summary.textContent = runSummary(report.outcomes);
      summary.toggleAttribute(
        'data-oc-passed',
        report.outcomes.every((outcome) => outcome?.passed),
      );
      submit.setAttribute('data-oc-tests-summary', '');
    });
  }

  const clock = contestTimeLeftLabel(problem);
  const sidebar = document.querySelector<HTMLElement>('#sidebar');
  const tools = document.querySelector('.oc-head__tools');
  tools?.setAttribute('data-oc-layout-slot', '');
  // In one step: a Sidebar that came later would push the control to the left.
  tools?.append(
    problemLayoutSwitch(),
    el('span', { class: 'oc oc-sidebar-tools' }, [clock.element, sidebar ? sidebarButton(sidebar) : null]),
  );

  // The place of the clock while everything over the problem is out of view, in every layout.
  const clockWhileReading = contestTimeLeftLabel(problem);
  clockWhileReading.element.classList.add('oc-reading-clock');
  document.body.append(clockWhileReading.element);
  clockWhileReading.start();

  followSplit(holder, (isSplit) => {
    if (isSplit) clock.start();
    else clock.stop();
  });

  const setTests = (tests: SampleTest[]): void => {
    content.toggleAttribute('data-oc-no-tests', !tests.length);
    samples.setTests(tests);
    panel.setTests(tests);
  };
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && STORAGE_KEYS.keptTests(problem.key) in changes)
      void collectSampleTests(problem.key).then(setTests);
  });
  return { setTests };
}

/**
 * Tells the style sheet how much stands over the statement: the bar, the tab row, a notice and the title. The right side
 * starts under it, and the scroll of the page gives it that room. The page grows with every such part, so its height is
 * all there is to watch.
 */
/** `overscroll-behavior` holds the wheel only in a part that has something to scroll, not in a code box with 2 lines. */
function keepWheelInside(work: HTMLElement): void {
  work.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey || !isSplitDrawn()) return;
      for (let part = event.target as Element | null; part && work.contains(part); part = part.parentElement)
        if (part.scrollHeight > part.clientHeight && /auto|scroll/.test(getComputedStyle(part).overflowY)) return;
      event.preventDefault();
    },
    { passive: false },
  );
}

function followRoomOverSplit(holder: HTMLElement): void {
  let room = -1;
  const measure = (): void => {
    if (!isSplitDrawn()) return;
    const now = Math.round(holder.getBoundingClientRect().top + window.scrollY);
    if (now === room) return;
    room = now;
    document.documentElement.style.setProperty('--oc-over-split', `${String(room)}px`);
  };
  measure();
  onProblemLayoutChanged(measure);
  new ResizeObserver(measure).observe(document.body);
}

/**
 * Follows every way the page enters or leaves two sides (the control, another tab, Zen, the window's width): the
 * reader stays at the same line, and the keys that scroll work on the statement.
 */
function followSplit(holder: HTMLElement, onChange: (isSplit: boolean) => void): void {
  const place = keepReadingPlace();
  let wasSplit = false;
  const sync = (): void => {
    const isSplit = isSplitDrawn();
    if (isSplit === wasSplit) return;
    wasSplit = isSplit;
    // The place of the focus after Escape in the code box, from where the keys scroll the page.
    if (isSplit) holder.tabIndex = -1;
    else holder.removeAttribute('tabindex');
    onChange(isSplit);
  };
  sync();
  let fade: ReturnType<typeof setTimeout> | undefined;
  runAroundLayoutChange((change) => {
    place.around(change);
    sync();
    const root = document.documentElement;
    root.toggleAttribute('data-oc-layout-switched', true);
    clearTimeout(fade);
    fade = setTimeout(() => {
      root.toggleAttribute('data-oc-layout-switched', false);
    }, SWITCH_FADE_MS);
  });
  const followOutsideChange = (): void => {
    if (isSplitDrawn() === wasSplit) return;
    sync();
    place.restore();
  };
  onProblemLayoutChanged(followOutsideChange);
  new MutationObserver(followOutsideChange).observe(document.documentElement, {
    attributeFilter: ['data-oc-zen', 'data-oc-ds'],
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isSplitDrawn()) return;
    if (event.target instanceof Element && event.target.matches('.oc-submit--problem .oc-editor__text'))
      holder.focus({ preventScroll: true });
  });
}
