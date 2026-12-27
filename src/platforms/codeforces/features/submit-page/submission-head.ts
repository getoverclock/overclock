import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser } from '@/core/dom/user-gesture';
import { EDIT_HASH, saveSubmissionAsDraft } from '@/platforms/codeforces/drafts';
import { languageKey } from '@/platforms/codeforces/languages';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { isInParty } from '@/platforms/codeforces/party';
import { currentHandle } from '@/platforms/codeforces/session';
import { serverOffsetMinutes } from '@/platforms/codeforces/skin/adapters/codeforces-time';
import { shortDate } from '@/platforms/codeforces/skin/adapters/contest-dates';

/** Moscow time, which Codeforces prints when the page does not name its zone. */
const SERVER_OFFSET_MINUTES = 180;

/** The code of a submission page. Codeforces' highlighter splits it into list items and puts a space in empty lines. */
export function readShownSource(source: Element): string {
  const lines = source.querySelectorAll('ol.linenums > li');
  if (!lines.length) return source.textContent;
  return [...lines].map((line) => (line.textContent === '\u00a0' ? '' : line.textContent)).join('\n');
}

/** The visible nodes of a cell, as copies, without the parts `skip` names. */
function copyOf(cell: Element, skip: string): Node[] {
  const copy = cell.cloneNode(true) as Element;
  for (const node of copy.querySelectorAll(skip)) node.remove();
  return [...copy.childNodes].filter((node) => node instanceof Element || node.textContent?.trim());
}

/** The author with every member of a team. A party without a link, such as a ghost, is its bare name. */
function authorFact(author: Element): HTMLElement {
  const mark = author.querySelector<HTMLElement>('sup[title]');
  const isVirtual = /virtual/i.test(`${author.textContent} ${mark?.title ?? ''}`);
  const names = copyOf(author, 'script, style, br, sup');
  const [first] = names;
  if (first instanceof Text) first.data = first.data.replace(/^\s*Virtual:\s*/i, '');
  const label = isVirtual ? 'virtual' : (mark?.title ?? '');
  const row = mark?.querySelector('a')?.getAttribute('href');
  return el('span', { class: 'oc-subhead__fact' }, [
    el('span', null, names),
    label
      ? row
        ? el('a', { class: 'oc-subhead__label', href: row, title: mark?.title ?? '' }, label)
        : el('span', { class: 'oc-subhead__label' }, label)
      : null,
  ]);
}

/** The parts of the "General" row that the head reads by their column. */
const READ_COLUMNS = ['#', 'author', 'problem', 'lang', 'verdict', 'time', 'memory', 'sent', 'judged'];

/**
 * The head of a submission page: the title with the verdict, the actions, and one facts line (problem, author,
 * language, time, memory, sent, judged) read from Codeforces' one row "General" table, which the skin then hides.
 * Classic keeps the table and draws no head (both through tokens). `offersEdit`: the problem page has a submit box
 * that "Edit and resubmit" can open.
 */
export function mountSubmissionHead(id: string, offersEdit: boolean): void {
  // Codeforces marks the row as highlighted only after its scripts run, so the row is found by the submission id.
  const row = [...document.querySelectorAll<HTMLTableRowElement>('#pageContent > .datatable tr')].find(
    (candidate) => candidate.firstElementChild?.textContent.trim() === id,
  );
  const table = row?.closest<HTMLElement>('.datatable');
  // The skin writes "Language" for "Lang", before or after this runs.
  const heads = [...(row?.parentElement?.querySelector('tr')?.children ?? [])].map((cell) =>
    cell.textContent
      .trim()
      .toLowerCase()
      .replace(/^language$/, 'lang'),
  );
  if (!row || !table || document.querySelector('.oc-subhead')) return;
  // The heads are words of the interface language; what names a cell in every language comes second.
  const cell = (name: string, part?: string): HTMLElement | undefined =>
    (row.children[heads.indexOf(name)] ?? (part && row.querySelector(part)?.closest('td')) ?? undefined) as
      HTMLElement | undefined;
  const text = (name: string): string => cell(name)?.textContent.replace(/\s+/g, ' ').trim() ?? '';

  const verdict = cell('verdict', '[class^="verdict-"]');
  const verdictKind = verdict?.querySelector('.verdict-accepted')
    ? 'ok'
    : verdict?.querySelector('.verdict-rejected')
      ? 'bad'
      : 'wait';
  const problemCell = cell('problem', 'a[href*="/problem/"]');
  const problemLink = problemCell?.querySelector('a');
  const revision = problemCell?.querySelector<HTMLElement>('span[title]');
  const author = cell('author', '.rated-user, a[href*="/team/"]');
  const compare = row.querySelector<HTMLButtonElement>('button.showDiff');
  const tests = document.querySelector<HTMLAnchorElement>('a.click-to-view-tests');

  const handle = currentHandle();
  const isOwn = !!handle && isInParty(author, handle);
  const problem = problemLink ? parseProblemRoute(problemLink.pathname) : null;
  const source = document.querySelector('#program-source-text');
  // On the Russian site the head of the column has another word.
  const language =
    text('lang') ||
    [...row.children]
      .filter((other) => other !== problemCell && other !== author && other !== verdict)
      .map((other) => other.textContent.replace(/\s+/g, ' ').trim())
      .find((words) => languageKey(words));
  const edit =
    offersEdit && isOwn && verdictKind === 'bad' && problemLink && problem && source
      ? el(
          'button',
          {
            class: 'oc-button oc-button--primary oc-button--sm',
            type: 'button',
            title: 'Open the problem with this code in the submit box',
            onclick: byUser(() => {
              void saveSubmissionAsDraft(
                problem.key,
                currentHandle(),
                readShownSource(source),
                language ? { name: language } : undefined,
              ).then(() => {
                location.assign(`${problemLink.pathname}${EDIT_HASH}`);
              });
            }),
          },
          'Edit and resubmit',
        )
      : null;

  const fact = (label: string | null, value: string, title?: string): HTMLElement =>
    el('span', { class: 'oc-subhead__fact', title: title ?? '' }, [
      label ? el('span', { class: 'oc-subhead__label' }, label) : null,
      value,
    ]);
  const serverOffset =
    serverOffsetMinutes(document.querySelector('meta[name="utc_offset"]')?.getAttribute('content')) ??
    SERVER_OFFSET_MINUTES;
  const timeFact = (label: string, value: string): HTMLElement | null => {
    if (!value) return null;
    const local = shortDate(value, new Date(), false, serverOffset);
    return fact(label, local?.short ?? value, local?.full ?? value);
  };

  const read = new Set([row.children[0], verdict, problemCell, author, ...READ_COLUMNS.map((name) => cell(name))]);
  const unread = [...row.children].flatMap((other, i) => {
    if (read.has(other)) return [];
    const content = copyOf(other, 'script, style, br, .toggle-favourite, .showDiff');
    if (!content.some((node) => node.textContent?.trim())) return [];
    const label = row.parentElement?.querySelector('tr')?.children[i]?.textContent.trim();
    return el('span', { class: 'oc-subhead__fact' }, [
      label ? el('span', { class: 'oc-subhead__label' }, label) : null,
      ...content,
    ]);
  });

  const facts: (HTMLElement | null)[] = [
    problemLink
      ? el(
          'a',
          { class: 'oc-subhead__problem', href: problemLink.href },
          `${problemLink.textContent.trim()} ${problemLink.title.split(' - ').slice(1).join(' - ')}`.trim(),
        )
      : null,
    revision ? fact('Revision', revision.textContent.trim(), revision.title) : null,
    author?.textContent.trim() ? authorFact(author) : null,
    text('lang') ? fact(null, text('lang')) : null,
    text('time') ? fact('Time', text('time')) : null,
    text('memory') ? fact('Memory', text('memory')) : null,
    timeFact('Sent', text('sent')),
    timeFact('Judged', text('judged')),
    ...unread,
  ];

  // The site's own star, so its script goes on working on it, with the icon that a look draws beside it.
  const star = row.querySelector('img.toggle-favourite')?.closest<HTMLElement>('td > *');
  const starCell = star?.parentElement;
  const afterStar = star?.nextSibling ?? null;
  const actions = el('span', { class: 'oc-subhead__actions' }, [
    tests
      ? el(
          'button',
          {
            class: 'oc-button oc-button--ghost oc-button--sm',
            type: 'button',
            'data-oc-works-alone': 'submission-tests',
            onclick: () => {
              tests.click();
            },
          },
          'Test details',
        )
      : null,
    compare
      ? el(
          'button',
          {
            class: 'oc-button oc-button--sm',
            type: 'button',
            title: 'Compare with another submission',
            'data-oc-works-alone': 'submission-compare',
            onclick: () => {
              compare.click();
            },
          },
          'Compare',
        )
      : null,
    edit,
  ]);
  const head = el('section', { class: 'oc oc-subhead', 'aria-label': 'Submission' }, [
    el('div', { class: 'oc-subhead__top' }, [
      el('h2', { class: 'oc-subhead__title' }, `Submission ${id}`),
      verdict?.textContent.trim()
        ? keepUntranslated(
            el('span', { class: `oc-subhead__verdict oc-subhead__verdict--${verdictKind}` }, [
              el('i', { 'aria-hidden': 'true' }),
              verdict.textContent.replace(/\s+/g, ' ').trim(),
            ]),
          )
        : null,
      actions,
    ]),
    el(
      'div',
      { class: 'oc-subhead__facts' },
      facts.filter((item) => item !== null),
    ),
  ]);
  // Inline, so the kit's own display rules for tables and boxes cannot show the replaced parts again.
  for (const replaced of [table, tests?.parentElement])
    replaced?.style.setProperty('display', 'var(--oc-subhead-replaced-display)');
  table.before(head);
  if (!star || !starCell) return;
  const placeStarForLook = (): void => {
    const isInHead = star.parentElement === actions;
    // Classic hides the head and shows the row of Codeforces.
    const belongsInHead = document.documentElement.hasAttribute('data-oc-ds');
    if (belongsInHead && !isInHead) actions.append(star);
    else if (!belongsInHead && isInHead) starCell.insertBefore(star, afterStar);
  };
  placeStarForLook();
  new MutationObserver(placeStarForLook).observe(document.documentElement, { attributeFilter: ['data-oc-ds'] });
}
