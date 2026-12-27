import {
  codeFences,
  type DollarRun,
  type Formulas,
  readFormulas,
  replaceRange,
  type TextEdit,
  withoutCode,
} from './text-edits';

/** One thing in a text that Codeforces refuses or draws in another way than the person wants. */
export interface TextProblem {
  /** The kind of the problem; a text has at most one of each kind. */
  readonly key: string;
  readonly from: number;
  readonly to: number;
  readonly message: string;
  readonly fix?: { readonly label: string; readonly edit: TextEdit };
}

/** A piece of code that stands in no code block. */
export interface BareCode {
  readonly from: number;
  readonly to: number;
  /** How many of its lines are surely code. */
  readonly lines: number;
}

const CODE_LINE = [
  /[;{}]\s*(\/\/.*)?$/,
  /^\s*(#include|#define|\/\/|using |template\s*<|import \w|from \w+ import|def \w+\(|class \w+[:{(]|(public|private):)/,
  /^\s*(for|while|if|elif|else)\b.*[:({]\s*$/,
  /^\s*(else|try|return|break|continue|pass)\b[^.!?]{0,30}$/,
  /^\s*[A-Za-z_][\w.]*(\[[^\]]*\])*(\s*,\s*[A-Za-z_][\w.]*)*\s*[-+*/%|&^]?=\s*\S+/,
  /^\s*[A-Za-z_][\w.]*\(.*\)\s*$/,
];
const FENCE_LINE = /^[ \t>]*(?:~{3}|`{3})/m;
/** Longer lines are judged by their two ends, so that one endless line costs no more than a normal one. */
const LONGEST_JUDGED_LINE = 400;
/** Characters outside the first 65,536: for these the site is known to refuse the whole text. */
const REFUSED = /[\u{10000}-\u{10FFFF}]/u;
const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u;
const FEWEST_RUSSIAN_LETTERS = 13;

function judgedPart(line: string): string {
  const half = LONGEST_JUDGED_LINE / 2;
  return line.length > LONGEST_JUDGED_LINE ? line.slice(0, half) + line.slice(-half) : line;
}

const isCode = (line: string): boolean =>
  !/^\s*([\\$>|]|[-*] )/.test(line) && CODE_LINE.some((pattern) => pattern.test(line));

function isSentence(line: string): boolean {
  if (isCode(line) || /^\s*#/.test(line)) return false;
  const words = line.trim();
  return (
    /(\p{L}{2,}[ ,]+){2}\p{L}/u.test(line) ||
    /^([-*>|]|\d+\.) /.test(words) ||
    /\$\$\$|^<\/?spoiler/.test(line) ||
    (words.includes(' ') && /[.!?:,]$/.test(words))
  );
}

/** True for a text that is mostly code and has no code block yet, such as a pasted program. */
export function looksLikeCode(text: string): boolean {
  if (FENCE_LINE.test(text)) return false;
  const lines = text.split('\n').filter((line) => line.trim());
  const code = lines.filter((line) => isCode(judgedPart(line))).length;
  return code >= 2 && code / lines.length >= 0.4;
}

/**
 * The longest piece of code outside a code block, or null. Its lines in the middle may look like nothing special; a
 * sentence ends it, and so does a group of lines without code at one of its ends.
 */
export function findCode(text: string): BareCode | null {
  interface Group {
    readonly from: number;
    to: number;
    code: number;
  }
  let best: BareCode | null = null;
  let groups: Group[] = [];
  let group: Group | null = null;
  const endPiece = (): void => {
    const withCode = groups.filter(({ code }) => code > 0);
    const lines = withCode.reduce((sum, { code }) => sum + code, 0);
    const first = withCode[0];
    const last = withCode.at(-1);
    if (first && last && lines > (best?.lines ?? 0)) best = { from: first.from, to: last.to, lines };
    groups = [];
    group = null;
  };
  const fences = codeFences(text);
  let fence = 0;
  let from = 0;
  for (const line of text.split('\n')) {
    const to = from + line.length;
    while (from > (fences[fence]?.to ?? Infinity)) fence++;
    const judged = judgedPart(line);
    if (from >= (fences[fence]?.from ?? Infinity) || isSentence(judged)) endPiece();
    else if (!judged.trim()) group = null;
    else {
      if (!group) groups.push((group = { from, to, code: 0 }));
      group.to = to;
      if (isCode(judged)) group.code++;
    }
    from = to + 1;
  }
  endPiece();
  return best;
}

/** True for a text with more Russian than Latin letters outside its code, and enough of them to be sure. */
export function looksRussian(text: string): boolean {
  const plain = withoutCode(text);
  const russian = plain.match(/[а-яё]/gi)?.length ?? 0;
  return russian >= FEWEST_RUSSIAN_LETTERS && russian > (plain.match(/[a-z]/gi)?.length ?? 0);
}

/** The number of the line at a place in the text, counted from 1. */
export function lineOf(text: string, at: number): number {
  let line = 1;
  for (let end = text.indexOf('\n'); end !== -1 && end < at; end = text.indexOf('\n', end + 1)) line++;
  return line;
}

function refusedCharacters(text: string): TextProblem | null {
  if (!REFUSED.test(text)) return null;
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const found: { readonly from: number; readonly sign: string }[] = [];
  let start = 0;
  for (const line of text.split('\n')) {
    if (REFUSED.test(line))
      for (const { segment, index } of segmenter.segment(line))
        if (REFUSED.test(segment)) found.push({ from: start + index, sign: segment });
    start += line.length + 1;
  }
  const first = found[0];
  const last = found.at(-1);
  if (!first || !last) return null;
  const to = last.from + last.sign.length;
  let kept = '';
  let at = first.from;
  for (const { from, sign } of found) {
    kept += text.slice(at, from);
    at = from + sign.length;
  }
  const more = found.length - 1;
  return {
    key: 'emoji',
    from: first.from,
    to: first.from + first.sign.length,
    message: `Codeforces does not take ${EMOJI.test(first.sign) ? 'emoji' : 'this character'}: "${first.sign}" on line ${lineOf(text, first.from)}${more ? `, and ${more} more` : ''}.`,
    fix: { label: more ? 'Remove them' : 'Remove it', edit: replaceRange(first.from, to, kept) },
  };
}

const atEnd = (text: string, insert: string): TextEdit =>
  replaceRange(text.length, text.length, `${!text || text.endsWith('\n') ? '' : '\n'}${insert}\n`);

function openSpoiler(text: string, plain: string): TextProblem | null {
  const open: { readonly from: number; readonly to: number }[] = [];
  // The length limit keeps many `<spoiler` without a `>` from costing a full read of the text each.
  for (const { 0: found, index } of plain.matchAll(/<spoiler\b[^>\n]{0,300}>|<\/spoiler>/gi)) {
    if (found.startsWith('</')) open.pop();
    else open.push({ from: index, to: index + found.length });
  }
  const first = open[0];
  if (!first) return null;
  return {
    key: 'spoiler',
    ...first,
    message: `Codeforces will close the spoiler of line ${lineOf(text, first.from)} at the end of the text.`,
    fix: { label: 'Close it', edit: atEnd(text, '</spoiler>'.repeat(open.length)) },
  };
}

function unfinishedFormula(text: string, { unfinished }: Formulas): TextProblem | null {
  // The Formula button leaves an even run of signs with the caret in its middle: no formula yet.
  const open = unfinished.find(
    ({ at, length }) =>
      !((length === 6 || length === 12) && /^(?:$|\s)/.test(text.slice(at + length, at + length + 1))),
  );
  if (!open) return null;
  const lineEnd = text.indexOf('\n', open.at);
  const end = lineEnd === -1 ? text.length : lineEnd;
  return {
    key: 'formula',
    from: open.at,
    to: open.at + open.length,
    message: `The formula on line ${lineOf(text, open.at)} has no end.`,
    fix: { label: 'Close it', edit: replaceRange(end, end, '$'.repeat(open.length)) },
  };
}

function mixedFormulas(text: string, { pairs }: Formulas): TextProblem | null {
  const single = pairs.filter(([open]) => open.length < 3);
  const first = single[0];
  const last = single.at(-1);
  if (!first || !last || single.length === pairs.length) return null;
  const from = first[0].at;
  const to = last[1].at + last[1].length;
  let insert = '';
  let at = from;
  for (const run of single.flat()) {
    insert += text.slice(at, run.at) + '$$$'.repeat(run.length);
    at = run.at + run.length;
  }
  return {
    key: 'mixed',
    from,
    to: first[1].at + first[1].length,
    message: `The formula on line ${lineOf(text, from)} uses $, others use $$$. Codeforces cannot draw both in one text.`,
    fix: { label: 'Use $$$ everywhere', edit: replaceRange(from, to, insert) },
  };
}

/**
 * Follows Codeforces, which pairs single `$` signs one after another through the whole text, up to the first pair that
 * the person did not mean.
 */
function strayDollars(text: string, formulas: Formulas): TextProblem[] {
  const { runs, pairs } = formulas;
  if (runs.some((run) => run.length > 2)) return [];
  const partners = new Map<DollarRun, DollarRun>(pairs);
  const closing = new Set(partners.values());
  const singles = runs.filter((run) => run.length === 1);
  let money: TextProblem | null = null;
  for (let i = 0; i + 1 < singles.length; i += 2) {
    const open = singles[i];
    const next = singles[i + 1];
    if (!open || !next || partners.get(open) === next) continue;
    if (partners.has(next) || closing.has(next)) {
      const lone: TextProblem = {
        key: 'lone',
        from: open.at,
        to: open.at + 1,
        message: `The $ on line ${lineOf(text, open.at)} has no partner, so Codeforces draws the formulas after it wrong.`,
      };
      return money ? [money, lone] : [lone];
    }
    if (money) continue;
    const from = lineOf(text, open.at);
    const to = lineOf(text, next.at);
    money = {
      key: 'money',
      from: open.at,
      to: next.at + 1,
      message: `Codeforces reads the text between the two $ on ${from === to ? `line ${from}` : `lines ${from} and ${to}`} as a formula.`,
    };
  }
  return money ? [money] : [];
}

/** What Codeforces will refuse or draw wrong in this text, the worst first. Bare code is not in it: see `findCode`. */
export function findProblems(text: string): TextProblem[] {
  const fences = codeFences(text);
  const plain = withoutCode(text, fences);
  const formulas = readFormulas(plain);
  const last = fences.at(-1);
  const openFence: TextProblem | null =
    last && !last.closed
      ? {
          key: 'fence',
          from: last.from,
          to: Math.max(last.from + last.lead.length + last.marks.length, last.inside - 1),
          message: `The code block from line ${lineOf(text, last.from)} has no end, so Codeforces shows it as plain text.`,
          fix: { label: 'Close it', edit: atEnd(text, last.lead.replace(/[^\s>]/g, ' ') + last.marks) },
        }
      : null;
  return [
    refusedCharacters(text),
    openFence,
    // Behind an open code block the closing tag would become a line of the code.
    openFence ? null : openSpoiler(text, plain),
    mixedFormulas(text, formulas),
    unfinishedFormula(text, formulas),
    ...strayDollars(text, formulas),
  ].filter((problem) => problem !== null);
}
