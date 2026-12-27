import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { readParty } from '@/platforms/codeforces/party';

import type { SkinAdapter } from './adapter';

/** The fields of the source popup's one-line header that its markup holds only as text. */
export interface SourcePopupHeaderText {
  contest: string;
  problemIndex: string;
  problemName: string;
}

/** The fields of one test's header line in the source popup. */
export interface PopupTestHeader {
  test: string;
  time: string;
  memory: string;
  exitCode: string;
  checkerExitCode: string;
  verdict: string;
}

/** The fields of one row of the "source and history" list, read from the text around its verdict. */
export interface HistoryRowText {
  time: string;
  testSet: string;
}

export type VerdictLook = 'ok' | 'bad' | 'warn' | 'wait';

const squash = (text: string): string => text.replace(/[\s\u00a0]+/g, ' ').trim();

/** Reads "By x, contest: C, problem: (A) Name, " (the header text before the verdict). */
export function parseSourcePopupHeaderText(text: string): SourcePopupHeaderText {
  const match = /contest:\s*(.*?),\s*problem:\s*\(([^)]*)\)\s*(.*?)\s*,?\s*$/.exec(squash(text));
  return { contest: match?.[1] ?? '', problemIndex: match?.[2] ?? '', problemName: match?.[3] ?? '' };
}

/** Reads "Test: #1, time: 31 ms., memory: 4 KB, ..." by the classes of the values: the words follow the language. */
export function readPopupTestHeader(header: Element): PopupTestHeader {
  const field = (name: string): string => squash(header.querySelector(`.${name}`)?.textContent ?? '');
  return {
    test: field('test'),
    time: field('time'),
    memory: field('memory'),
    exitCode: field('exitCode'),
    checkerExitCode: field('checkerExitCode'),
    verdict: field('verdict'),
  };
}

/** "00:07:48  " and " [main tests] → " around a history row's verdict. */
export function parseHistoryRowText(before: string, after: string): HistoryRowText {
  return {
    time: squash(before),
    testSet: squash(after)
      .replace(/[→]/g, '')
      .replace(/^\[|\]\s*$/g, '')
      .trim(),
  };
}

/** The nodes of a history row after its verdict, as they are, without the arrow before the source link. */
function withoutArrow(nodes: readonly ChildNode[]): Node[] {
  return nodes.map((node) =>
    node instanceof Text ? document.createTextNode(node.data.replace(/\s*→\s*$/, '')) : node,
  );
}

/** A judge's verdict code ("WRONG_ANSWER") as words and a chip look. */
export function popupTestVerdict(code: string): { text: string; look: VerdictLook } {
  if (!code) return { text: '', look: 'wait' };
  if (code === 'OK') return { text: 'OK', look: 'ok' };
  const words = code.toLowerCase().replace(/_/g, ' ');
  const look = /LIMIT_EXCEEDED|PARTIAL/.test(code) ? 'warn' : 'bad';
  return { text: words.charAt(0).toUpperCase() + words.slice(1), look };
}

function verdictLookOf(span: Element | null | undefined): VerdictLook {
  if (span?.classList.contains('verdict-accepted')) return 'ok';
  if (span?.classList.contains('verdict-rejected')) return 'bad';
  return 'wait';
}

/** A verdict as a chip with a dot. */
export function verdictChip(text: string, look: VerdictLook): HTMLElement {
  return keepUntranslated(
    el('span', { class: `oc-subhead__verdict oc-subhead__verdict--${look}` }, [
      el('i', { 'aria-hidden': 'true' }),
      text,
    ]),
  );
}

/** A quiet label and its value, as "Time 15 ms". */
export function testFact(label: string, value: string): HTMLElement {
  return el('span', { class: 'oc-subhead__fact' }, [el('span', { class: 'oc-subhead__label' }, label), value]);
}

const BOX_SIZES = ['width', 'height'] as const;
const savedBoxSizes = new WeakMap<HTMLElement, { name: string; value: string; priority: string }[]>();

/** A popup is as large as its content: Codeforces writes a width and a height on its box, some with `!important`. */
export const popupBoxSize: SkinAdapter = {
  name: 'popup-box-size',
  selector: '#facebox div.content > div[style], #facebox div.userListsFacebox > div[style]',
  reason:
    'The width and height are inline, one pair with !important, which no stylesheet beats: a popup was wider than a phone and 500 px tall around one line.',
  looks: 'skinned',
  adapt(box) {
    if (savedBoxSizes.has(box)) return;
    savedBoxSizes.set(
      box,
      BOX_SIZES.map((name) => ({
        name,
        value: box.style.getPropertyValue(name),
        priority: box.style.getPropertyPriority(name),
      })),
    );
    for (const name of BOX_SIZES) box.style.removeProperty(name);
  },
  revert(box) {
    for (const { name, value, priority } of savedBoxSizes.get(box) ?? [])
      if (value) box.style.setProperty(name, value, priority);
    savedBoxSizes.delete(box);
  },
};

/**
 * Copies of the nodes that name the party of the source popup: they stand between the first word and the word of the
 * contest, `By <team>: <member>, <member>, contest: ...`. A party without a link is only text.
 */
function partyOf(header: Element): Node[] {
  const { members } = readParty(header);
  const nodes: Node[] = [];
  for (const node of header.childNodes) {
    if (node instanceof Text) {
      const words = node.data.replace(/^[\s\u00a0]*By\b/, '');
      const contest = /,\s*contest:/.exec(words);
      const own = contest ? words.slice(0, contest.index) : words;
      if (own.trim()) nodes.push(document.createTextNode(nodes.length ? own : own.trimStart()));
      if (contest) return nodes;
    } else if (node instanceof Element && !node.matches('sup[title]')) nodes.push(node.cloneNode(true));
  }
  // No word for the contest that we know, such as in another language: the linked people alone.
  return members.flatMap((member, i) =>
    i ? [document.createTextNode(', '), member.cloneNode(true)] : [member.cloneNode(true)],
  );
}

const COPY_CLASSES = ['oc-button', 'oc-button--sm'];
const HACK_LINK = 'a[href*="/challenge/"]';
const HACK_CLASSES = ['oc-button', 'oc-button--primary', 'oc-button--sm'];

/**
 * The source popup's header line becomes the submission page head: problem title with the verdict chip, one facts
 * line, and the actions. The original Copy node and "hack it!" move into the head, so their handlers keep working.
 */
export const sourcePopupHead: SkinAdapter = {
  name: 'source-popup-head',
  selector: '#facebox span.source-popup-header #program-source-text-copy',
  reason:
    'The header is one line of text and inline spans; the title, the facts and the actions must be read out of it and placed apart.',
  looks: 'skinned',
  adapt(copy) {
    const header = copy.closest<HTMLElement>('span.source-popup-header');
    if (!header || header.hidden) return;
    const verdict = header.querySelector(':scope > span[class^="verdict-"]');
    let before = '';
    for (const node of header.childNodes) {
      if (node === verdict) break;
      before += node.textContent ?? '';
    }
    const fields = parseSourcePopupHeaderText(before);
    const party = partyOf(header);
    const virtual = header.querySelector(':scope > sup[title]');
    const link = header.querySelector<HTMLAnchorElement>(':scope > a[href*="/submission/"]');
    const hack = header.querySelector<HTMLAnchorElement>(`:scope > ${HACK_LINK}`);
    const id = /\/submission\/(\d+)/.exec(link?.getAttribute('href') ?? '')?.[1] ?? '';
    const title = [fields.problemIndex, fields.problemName].filter(Boolean).join(' · ');

    copy.classList.add(...COPY_CLASSES);
    hack?.classList.add(...HACK_CLASSES);
    const head = el('div', { class: 'oc oc-subhead oc-popup-head', 'data-oc-popup-head': '' }, [
      el('div', { class: 'oc-subhead__top' }, [
        el('h2', { class: 'oc-subhead__title' }, title || 'Submission'),
        verdict?.textContent.trim() ? verdictChip(squash(verdict.textContent), verdictLookOf(verdict)) : null,
        el('span', { class: 'oc-subhead__actions' }, [
          copy,
          link
            ? el('a', { class: 'oc-button oc-button--sm', href: link.getAttribute('href') ?? '' }, 'Open submission')
            : null,
          hack,
        ]),
      ]),
      el(
        'div',
        { class: 'oc-subhead__facts' },
        [
          party.length
            ? el('span', { class: 'oc-subhead__fact' }, [
                el('span', null, party),
                virtual ? el('span', { class: 'oc-subhead__label' }, 'virtual') : null,
              ])
            : null,
          fields.contest ? el('span', { class: 'oc-subhead__fact' }, fields.contest) : null,
          link && id
            ? el('a', { class: 'oc-subhead__problem', href: link.getAttribute('href') ?? '' }, `#${id}`)
            : null,
        ].filter((item) => item !== null),
      ),
    ]);
    header.before(head);
    header.hidden = true;
  },
  revert(copy) {
    const head = copy.closest<HTMLElement>('[data-oc-popup-head]');
    const header = head?.nextElementSibling;
    if (!head || !(header instanceof HTMLElement) || !header.matches('span.source-popup-header')) return;
    copy.classList.remove(...COPY_CLASSES);
    const hack = head.querySelector(HACK_LINK);
    hack?.classList.remove(...HACK_CLASSES);
    const rule = header.querySelector(':scope > hr');
    const moved = hack ? [copy, ', ', hack] : [copy];
    if (rule) rule.before(...moved);
    else header.append(...moved);
    header.hidden = false;
    head.remove();
  },
};

/** "→Judgement Protocol" becomes the section label "Tests". */
export const sourcePopupTestsLabel: SkinAdapter = {
  name: 'source-popup-tests-label',
  selector: '#facebox div.source-popup > h4',
  reason: 'The label is text in the markup; a stylesheet can only hide text, not replace it for screen readers.',
  looks: 'skinned',
  adapt(label) {
    if (label.hasAttribute('data-oc-text') || !label.textContent.includes('Judgement Protocol')) return;
    label.setAttribute('data-oc-text', label.textContent);
    label.textContent = 'Tests';
  },
  revert(label) {
    const original = label.getAttribute('data-oc-text');
    if (original === null) return;
    label.textContent = original;
    label.removeAttribute('data-oc-text');
  },
};

/**
 * One test of the source popup: its header line becomes "Test 1", the verdict chip and the time and memory facts
 * (exit codes only when not 0), and its data blocks with no text are marked so the kit hides them.
 */
export const sourcePopupTest: SkinAdapter = {
  name: 'source-popup-test',
  selector: '#facebox div.test-for-popup',
  reason:
    'The test header is one line of text with the facts inline, and a data block with only a no-break space is empty to the eye but not to :empty.',
  looks: 'skinned',
  adapt(test) {
    const header = test.querySelector<HTMLElement>(':scope > div.test-header');
    if (!header || header.hidden) return;
    const fields = readPopupTestHeader(header);
    if (!fields.test) return;
    const verdict = popupTestVerdict(fields.verdict);
    const facts = [
      fields.time ? testFact('Time', `${fields.time} ms`) : null,
      fields.memory ? testFact('Memory', `${fields.memory} KB`) : null,
      fields.exitCode && fields.exitCode !== '0' ? testFact('Exit code', fields.exitCode) : null,
      fields.checkerExitCode && fields.checkerExitCode !== '0'
        ? testFact('Checker exit code', fields.checkerExitCode)
        : null,
    ].filter((item) => item !== null);
    header.before(
      el('div', { class: 'oc oc-popup-test-head', 'data-oc-test-head': '' }, [
        el('span', { class: 'oc-popup-test-head__title' }, `Test ${fields.test}`),
        verdict.text ? verdictChip(verdict.text, verdict.look) : null,
        el('span', { class: 'oc-subhead__facts' }, facts),
      ]),
    );
    header.hidden = true;
    for (const file of test.querySelectorAll<HTMLElement>('div.file')) {
      const data = file.querySelector('pre, .interactionLog');
      if (!data || !squash(data.textContent)) file.setAttribute('data-oc-empty', '');
    }
  },
  revert(test) {
    test.querySelector(':scope > [data-oc-test-head]')?.remove();
    const header = test.querySelector<HTMLElement>(':scope > div.test-header');
    if (header) header.hidden = false;
    for (const file of test.querySelectorAll('[data-oc-empty]')) file.removeAttribute('data-oc-empty');
  },
};

const savedHistoryNodes = new WeakMap<HTMLElement, { nodes: ChildNode[]; links: [HTMLElement, string][] }>();
const ROW_ACTION_CLASSES = ['oc-button', 'oc-button--ghost', 'oc-button--sm'];

/**
 * The "source and history" list: each run is text, a verdict span, more text and the source link, ended by a line
 * break. Each run becomes a row of time, verdict chip, test set, "hack it!" where the site offers it and the "Open
 * source" action; the original verdict and link nodes move into the row, so Codeforces' handlers stay on them.
 */
export const sourceHistoryRows: SkinAdapter = {
  name: 'source-history-rows',
  selector: '#facebox div.source-and-history-div div.history a.showSource',
  reason: 'A row is bare text between line breaks, which a stylesheet cannot lay out as cells.',
  looks: 'skinned',
  adapt(link) {
    const history = link.parentElement;
    if (!history?.matches('div.history') || savedHistoryNodes.has(history)) return;
    const nodes = [...history.childNodes];
    const runs: ChildNode[][] = [[]];
    for (const node of nodes) {
      if (node.nodeName === 'BR') runs.push([]);
      else runs.at(-1)?.push(node);
    }
    const links: [HTMLElement, string][] = [];
    const rows = runs
      .filter((run) => run.some((node) => squash(node.textContent ?? '')))
      .map((run) => {
        const verdict = run.find((node) => node instanceof Element && node.matches('span[class^="verdict-"]'));
        const action = run.find(
          (node): node is HTMLElement => node instanceof HTMLElement && node.matches('a.showSource'),
        );
        const hack = run.find((node): node is HTMLElement => node instanceof HTMLElement && node.matches(HACK_LINK));
        hack?.classList.add(...HACK_CLASSES);
        const at = verdict ? run.indexOf(verdict) : -1;
        const end = action ? run.indexOf(action) : run.length;
        const text = (part: ChildNode[]): string => part.map((node) => node.textContent ?? '').join('');
        const after = run.slice(at + 1, end);
        const fields = parseHistoryRowText(text(run.slice(0, Math.max(at, 0))), text(after));
        // "Unsuccessful hacking attempt of <person>'s solution": the site's nodes, so its links stay links.
        const names = after.some((node) => node instanceof Element && node.matches('a[href], .rated-user'));
        if (action) {
          links.push([action, action.textContent]);
          action.title = `Submission ${squash(action.textContent)}`;
          action.textContent = 'Open source';
          action.classList.add(...ROW_ACTION_CLASSES);
        }
        return el('div', { class: 'oc-popup-history__row' }, [
          el('span', { class: 'oc-popup-history__time' }, fields.time),
          (verdict as HTMLElement | undefined) ?? null,
          el('span', { class: 'oc-popup-history__set' }, names ? withoutArrow(after) : fields.testSet),
          hack || action ? el('span', { class: 'oc-popup-history__actions' }, [hack ?? null, action ?? null]) : null,
        ]);
      });
    savedHistoryNodes.set(history, { nodes, links });
    history.replaceChildren(...rows);
  },
  revert(link) {
    const history = link.closest<HTMLElement>('div.history');
    const saved = history ? savedHistoryNodes.get(history) : undefined;
    if (!history || !saved) return;
    savedHistoryNodes.delete(history);
    for (const [action, text] of saved.links) {
      action.textContent = text;
      action.removeAttribute('title');
      action.classList.remove(...ROW_ACTION_CLASSES);
    }
    for (const hack of history.querySelectorAll(HACK_LINK)) hack.classList.remove(...HACK_CLASSES);
    history.replaceChildren(...saved.nodes);
  },
};

/**
 * The large picture of a post closes on Escape and on a press beside the picture, and shows neither. The cross presses
 * the overlay, so the site's own script closes it.
 */
export const pictureOverlayClose: SkinAdapter = {
  name: 'picture-overlay-close',
  selector: '#imagePopup',
  reason: 'Codeforces draws no cross on the large picture of a post.',
  looks: 'skinned',
  adapt(overlay) {
    if (overlay.querySelector('.oc-picture-close')) return;
    const cross = el('button', {
      type: 'button',
      class: 'oc oc-picture-close',
      'aria-label': 'Close',
      'data-oc-works-alone': 'close-popup',
    });
    cross.addEventListener('click', () => {
      overlay.click();
    });
    overlay.append(cross);
  },
  revert(overlay) {
    overlay.querySelector('.oc-picture-close')?.remove();
  },
};
