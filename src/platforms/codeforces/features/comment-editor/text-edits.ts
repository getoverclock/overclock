import { asQuote, fenceMarksFor, linkSource, pictureSource } from './quote';

/** A text and what is selected in it; `start` equals `end` for a caret. */
export interface TextState {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

/** One replacement in a text, and the selection after it. */
export interface TextEdit {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
  readonly select: readonly [number, number];
  /** Where Tab goes next, as a selection in the text after the edit. */
  readonly next?: readonly [number, number];
}

/** A code block between lines of tildes or backticks. */
export interface CodeFence {
  readonly from: number;
  /** Where the first line of the code starts. */
  readonly inside: number;
  /** Where the closing line starts; the end of the text for a block without an end. */
  readonly close: number;
  readonly to: number;
  readonly marks: string;
  /** What stands before the marks, such as the spaces of a list item. */
  readonly lead: string;
  readonly closed: boolean;
}

/** One run of `$` signs. */
export interface DollarRun {
  readonly at: number;
  readonly length: number;
  readonly paragraph: number;
}

/** The formulas of a text, and the `$` signs that belong to none. */
export interface Formulas {
  readonly runs: readonly DollarRun[];
  readonly pairs: readonly (readonly [DollarRun, DollarRun])[];
  /** Runs of three or more without a partner in their paragraph. */
  readonly unfinished: readonly DollarRun[];
}

const FENCE = /^([ \t>]*(?:[-*+] +|\d+[.)] +)?)(~{3,}|`{3,})([^`]*)$/;
const LINE_LEAD = /^[ \t]*(?:>[ \t]?)*(?:[-*+] |\d+[.)] )?/;
const LIST_ITEM = /^(\s*)(?:([-*+])|(\d+)([.)])) (.*)$/;
const LIST_MARK = /^(\s*)(?:[-*+]|\d+[.)]) /;
const INDENT = '    ';
const HINTS = { code: 'Your code here', formula: 'x', spoiler: 'Hidden text' };
const SPOILER_TITLE = 'Spoiler';

/** The text after an edit. */
export function applyEdit(text: string, edit: TextEdit): string {
  return text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
}

/** Puts a piece in place of `from` to `to`, with the caret behind it. */
export function replaceRange(from: number, to: number, insert: string): TextEdit {
  const caret = from + insert.length;
  return { from, to, insert, select: [caret, caret] };
}

// `lastIndexOf` with -1 looks at place 0, so a text that starts with an empty line needs its own case.
const lineStart = (text: string, at: number): number => (at === 0 ? 0 : text.lastIndexOf('\n', at - 1) + 1);

function lineEnd(text: string, at: number): number {
  const end = text.indexOf('\n', at);
  return end === -1 ? text.length : end;
}

/** The code blocks of a text, in order. Only the last one can be without an end. */
export function codeFences(text: string): CodeFence[] {
  const fences: CodeFence[] = [];
  let open: Pick<CodeFence, 'from' | 'inside' | 'marks' | 'lead'> | null = null;
  let at = 0;
  for (const line of text.split('\n')) {
    const end = at + line.length;
    const [, lead = '', marks = '', name = ''] = FENCE.exec(line) ?? [];
    if (!open) {
      if (marks) open = { from: at, inside: Math.min(end + 1, text.length), marks, lead };
    } else if (marks.startsWith(open.marks) && !name.trim()) {
      fences.push({ ...open, close: at, to: end, closed: true });
      open = null;
    }
    at = end + 1;
  }
  if (open) fences.push({ ...open, close: text.length, to: text.length, closed: false });
  return fences;
}

/** The code block around a place in the text, or null outside of one. */
export function fenceAt(text: string, at: number): CodeFence | null {
  return (
    codeFences(text).find((fence) => at >= fence.inside && (fence.closed ? at < fence.close : at <= fence.close)) ??
    null
  );
}

/** The text with its code blanked out, letter for letter, so that every place stays the same. */
export function withoutCode(text: string, fences = codeFences(text)): string {
  let rest = '';
  let at = 0;
  for (const { from, to } of fences) {
    rest += text.slice(at, from) + text.slice(from, to).replace(/[^\n]/g, ' ');
    at = to;
  }
  // Not spaces: a line that holds only code is no empty line, and an empty line would end the paragraph.
  return (rest + text.slice(at)).replace(/`[^`\n]+`/g, (code) => '.'.repeat(code.length));
}

/** Money, such as "$5 and $10", is no formula: the second sign has a space before it or a digit behind it. */
function readsAsFormula(text: string, open: DollarRun, close: DollarRun): boolean {
  if (open.length !== close.length || open.paragraph !== close.paragraph) return false;
  if (open.length === 2) return true;
  const first = text[open.at + 1] ?? '';
  const last = text[close.at - 1] ?? '';
  const after = text[close.at + 1] ?? '';
  if (/\S/.test(first) && /\S/.test(last)) return !/\d/.test(after);
  const before = text[open.at - 1] ?? '';
  return /\s/.test(first) && /\s/.test(last) && !/[\w$]/.test(before) && !/^\s?\w/.test(after);
}

/** Finds the formulas of a text. `plain` is the text without its code. */
export function readFormulas(plain: string): Formulas {
  const runs: DollarRun[] = [];
  let paragraph = 0;
  for (const { 0: found, index } of plain.matchAll(/\$+|\n[ \t]*(?=\n)/g)) {
    if (found.startsWith('$')) runs.push({ at: index, length: found.length, paragraph });
    else paragraph++;
  }
  const pairs: [DollarRun, DollarRun][] = [];
  const unfinished: DollarRun[] = [];
  let rest: DollarRun | null = null;
  let i = 0;
  while (rest ?? runs[i]) {
    const open: DollarRun | undefined = rest ?? runs[i++];
    rest = null;
    if (!open) break;
    if (open.length < 3) {
      const close = runs[i];
      if (close && readsAsFormula(plain, open, close)) {
        pairs.push([open, close]);
        i++;
      }
      continue;
    }
    let j = i;
    while ((runs[j]?.length ?? 3) < 3) j++;
    const close = runs[j];
    if (close?.paragraph === open.paragraph && close.length === open.length) {
      pairs.push([open, close]);
      i = j + 1;
    } else if (close?.paragraph === open.paragraph && open.length === 3 && close.length === 6) {
      // Two formulas without a space between them: `$$$a$$$$$$b$$$`.
      pairs.push([open, { ...close, length: 3 }]);
      rest = { ...close, at: close.at + 3, length: 3 };
      i = j + 1;
    } else unfinished.push(open);
  }
  return { runs, pairs, unfinished };
}

/** True when the formulas of a text stand in single `$` signs and none in `$$$`: Codeforces draws one kind in a text. */
export function hasOnlySingleDollarFormulas({ runs, pairs }: Formulas): boolean {
  return pairs.length > 0 && runs.every((run) => run.length < 3);
}

/** The selection without the spaces and line ends around it. */
function selectedWords({ text, start, end }: TextState): readonly [number, number] {
  const selected = text.slice(start, end);
  if (!selected.trim()) return [start, end];
  return [end - selected.trimStart().length, start + selected.trimEnd().length];
}

/** The length of the list and quote marks before the words of a line. */
const leadLength = (line: string): number => LINE_LEAD.exec(line)?.[0].length ?? 0;

function isWrapped(words: string, mark: string): boolean {
  return (
    words.length > 2 * mark.length &&
    words.startsWith(mark) &&
    words.endsWith(mark) &&
    !words.slice(mark.length, -mark.length).includes(mark)
  );
}

function wrapEachLine(text: string, from: number, to: number, mark: string): TextEdit {
  const lines = text
    .slice(from, to)
    .split('\n')
    .map((line, i) => {
      const lead = i > 0 || from === lineStart(text, from) ? leadLength(line) : 0;
      const words = line.slice(lead).trimEnd();
      return { before: line.slice(0, lead), words, after: line.slice(lead + words.length) };
    });
  const takeAway = lines.every(({ words }) => !words || isWrapped(words, mark));
  const insert = lines
    .map(({ before, words, after }) => {
      if (!words) return before + after;
      return before + (takeAway ? words.slice(mark.length, -mark.length) : mark + words + mark) + after;
    })
    .join('\n');
  return { from, to, insert, select: [from, from + insert.length] };
}

function wrapWords(text: string, from: number, to: number, mark: string): TextEdit {
  const start = from + mark.length;
  const end = start + to - from;
  const behind = end + mark.length;
  return { from, to, insert: mark + text.slice(from, to) + mark, select: [start, end], next: [behind, behind] };
}

/** Moves the caret behind the mark that ends the words it stands in. */
const stepOut = (at: number, mark: string): TextEdit => replaceRange(at + mark.length, at + mark.length, '');

function wrap(state: TextState, mark: string): TextEdit {
  const { text } = state;
  const [first, to] = selectedWords(state);
  const line = text.slice(lineStart(text, first), first);
  const isInside = line.split(mark).length % 2 === 0 && !line.endsWith(mark);
  if (state.start === state.end && isInside && text.startsWith(mark, to)) return stepOut(to, mark);
  if (text.slice(first, to).includes('\n')) return wrapEachLine(text, first, to, mark);
  if (text.slice(0, first).endsWith(mark) && text.startsWith(mark, to)) {
    const from = first - mark.length;
    return { from, to: to + mark.length, insert: text.slice(first, to), select: [from, from + to - first] };
  }
  const selected = text.slice(first, to);
  if (isWrapped(selected, mark)) {
    const insert = selected.slice(mark.length, -mark.length);
    return { from: first, to, insert, select: [first, first + insert.length] };
  }
  const from = first === lineStart(text, first) ? first + leadLength(selected) : first;
  return wrapWords(text, from, to, mark);
}

/** Bold on and off. */
export const bold = (state: TextState): TextEdit => wrap(state, '**');

/** Italic on and off. */
export const italic = (state: TextState): TextEdit => wrap(state, '_');

/** Code inside a line of text, on and off; several lines become a code block. */
export function codeInLine(state: TextState): TextEdit {
  return state.text.slice(...selectedWords(state)).includes('\n') ? codeBlock(state) : wrap(state, '`');
}

function putFormula(state: TextState, ownLine: boolean): TextEdit {
  const { text } = state;
  const formulas = readFormulas(withoutCode(text));
  const sign = hasOnlySingleDollarFormulas(formulas) ? '$' : '$$$';
  const mark = ownLine ? sign + sign : sign;
  let [from, to] = selectedWords(state);
  if (!ownLine && text.slice(from, to).includes('\n')) return wrapEachLine(text, from, to, mark);
  while (to - from >= 2 && text[from] === '$' && text[to - 1] === '$') {
    from++;
    to--;
  }
  const isAtEnd = formulas.pairs.some(([open, close]) => close.at === from && open.at + open.length < from);
  if (state.start === state.end && isAtEnd && text.startsWith(mark, from)) return stepOut(from, mark);
  let outer = from;
  while (text[outer - 1] === '$') outer--;
  const old = from - outer;
  let end = to;
  while (text[end] === '$') end++;
  // Between two formulas that touch, the signs on both sides belong to other formulas.
  const isBetweenFormulas =
    from === to && formulas.pairs.some((pair) => pair.some((run) => run.at < end && run.at + run.length > outer));
  if (old > 0 && end - to === old && !isBetweenFormulas) {
    if (old === mark.length)
      return { from: outer, to: end, insert: text.slice(from, to), select: [outer, outer + to - from] };
  } else {
    outer = from;
    end = to;
  }
  if (!ownLine) {
    const start = outer + mark.length;
    const behind = start + to - from + mark.length;
    return {
      from: outer,
      to: end,
      insert: mark + text.slice(from, to) + mark,
      select: [start, start + to - from],
      next: [behind, behind],
    };
  }
  const words = text.slice(from, to).trim() || HINTS.formula;
  const lead = outer === lineStart(text, outer) ? '' : '\n\n';
  const isLineEnd = text[end] === '\n';
  const start = outer + lead.length + mark.length;
  const behind = start + words.length + mark.length + 1;
  return {
    from: outer,
    to: end,
    insert: `${lead}${mark}${words}${mark}${isLineEnd ? '' : '\n'}`,
    select: [start, start + words.length],
    next: [behind, behind],
  };
}

/** A formula in the text, on and off, in the kind of `$` signs that the text has already. */
export const formula = (state: TextState): TextEdit => putFormula(state, false);

/** A formula on a line of its own, on and off. */
export const formulaOnOwnLine = (state: TextState): TextEdit => putFormula(state, true);

function markLines({ text, start, end }: TextState, markOf: (n: number) => string, own: RegExp): TextEdit {
  const from = lineStart(text, start);
  // A selection that ends behind a line end does not reach into the next line.
  const to = lineEnd(text, end > start && text[end - 1] === '\n' ? end - 1 : end);
  const lines = text.slice(from, to).split('\n');
  const isSkipped = (line: string): boolean => lines.length > 1 && !line.trim();
  const takeAway = lines.every((line) => isSkipped(line) || own.test(line));
  let count = 0;
  const insert = lines
    .map((line) => {
      if (isSkipped(line)) return line;
      const bare = line.replace(LIST_MARK, '$1');
      const indent = /^\s*/.exec(bare)?.[0] ?? '';
      return takeAway ? bare : indent + markOf(++count) + bare.slice(indent.length);
    })
    .join('\n');
  const caret = start === end ? Math.max(from, from + insert.length - (to - end)) : from + insert.length;
  return { from, to, insert, select: [caret, caret] };
}

/** A list with a dash before each line, on and off. */
export const bulletList = (state: TextState): TextEdit => markLines(state, () => '- ', /^\s*[-*+] /);

/** A list that counts 1, 2, 3, on and off. */
export const numberList = (state: TextState): TextEdit => markLines(state, (n) => `${n}. `, /^\s*\d+[.)] /);

interface BlockParts {
  readonly edit: TextEdit;
  readonly words: readonly [number, number];
}

/** Puts `from` to `to` on lines of its own between two marks, with an empty line before and after. */
function putBlock(text: string, from: number, to: number, open: string, close: string, hint = ''): BlockParts {
  const before = text.slice(0, from);
  const lead = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const words = (text.slice(from, to) || hint).replace(/^\n+|\n+$/g, '');
  const follows = text[to] === '\n';
  const tail = follows ? '' : to === text.length ? '\n' : '\n\n';
  const start = from + lead.length + open.length + 1;
  const caret = start + words.length + close.length + 2;
  return {
    edit: { from, to, insert: `${lead}${open}\n${words}\n${close}${tail}`, select: [caret, caret] },
    words: [start, start + words.length],
  };
}

/** A code block around exactly this piece of the text, with the caret on the line behind the block. */
export function boxCode(text: string, from: number, to: number): TextEdit {
  const marks = fenceMarksFor(text.slice(from, to));
  return putBlock(text, from, to, marks, marks).edit;
}

/** A code block around the selection; inside a finished block it takes the marks away. */
export function codeBlock({ text, start, end }: TextState): TextEdit {
  const fence = fenceAt(text, start);
  if (fence?.closed) {
    const insert = text.slice(fence.inside, Math.max(fence.inside, fence.close - 1));
    return { from: fence.from, to: fence.to, insert, select: [fence.from, fence.from + insert.length] };
  }
  const line = lineStart(text, start);
  // The spaces before the first line of code are a part of the code.
  const from = end > start && !text.slice(line, start).trim() ? line : start;
  const marks = fenceMarksFor(text.slice(from, end));
  const { edit, words } = putBlock(text, from, end, marks, marks, HINTS.code);
  return { ...edit, select: words, next: edit.select };
}

/** A spoiler around the selection: first its title is selected, then Tab goes to the hidden text. */
export function spoiler({ text, start, end }: TextState): TextEdit {
  const open = `<spoiler summary="${SPOILER_TITLE}">`;
  const { edit, words } = putBlock(text, start, end, open, '</spoiler>', HINTS.spoiler);
  const title = words[0] - open.length - 1 + open.indexOf(SPOILER_TITLE);
  return { ...edit, select: [title, title + SPOILER_TITLE.length], next: words };
}

/** Shift Enter: a new paragraph, as in the editor of Codeforces. */
export const newParagraph = ({ start, end }: TextState): TextEdit => replaceRange(start, end, '\n\n');

/** Enter in a list or in code; null when the browser's own Enter is right. */
export function continueLine({ text, start, end }: TextState): TextEdit | null {
  if (start !== end) return null;
  const from = lineStart(text, start);
  const line = text.slice(from, start);
  if (fenceAt(text, start)) {
    const indent = (/^[ \t]*/.exec(line)?.[0] ?? '') + (/[{:]$/.test(line.trimEnd()) ? INDENT : '');
    return indent ? replaceRange(start, start, `\n${indent}`) : null;
  }
  const item = LIST_ITEM.exec(line);
  if (!item) return null;
  const [, indent = '', bullet, number, dot = '.', words = ''] = item;
  if (!words.trim()) return text.slice(start, lineEnd(text, start)).trim() ? null : replaceRange(from, start, '');
  return replaceRange(start, start, `\n${indent}${bullet ?? `${Number(number) + 1}${dot}`} `);
}

/** A `}` that is the first sign of its line in code stands one step further left; null anywhere else. */
export function closingBrace({ text, start, end }: TextState): TextEdit | null {
  const from = lineStart(text, start);
  const lead = text.slice(from, start);
  if (start !== end || !/^[ \t]+$/.test(lead) || text.slice(start, lineEnd(text, start)).trim()) return null;
  return fenceAt(text, start) ? replaceRange(from, start, `${lead.replace(/(?:\t| {1,4})$/, '')}}`) : null;
}

/** Tab and Shift Tab in code: moves lines by four spaces. Null when nothing changes. */
export function indentCode({ text, start, end }: TextState, back: boolean): TextEdit | null {
  if (start === end && !back) return replaceRange(start, start, INDENT);
  const from = lineStart(text, start);
  const to = lineEnd(text, Math.max(start, end - 1));
  const old = text.slice(from, to);
  const insert = old
    .split('\n')
    .map((line) => (back ? line.replace(/^(?:\t| {1,4})/, '') : line && INDENT + line))
    .join('\n');
  if (insert === old) return null;
  const caret = Math.max(from, start - (old.length - insert.length));
  return { from, to, insert, select: start === end ? [caret, caret] : [from, from + insert.length] };
}

/** Puts a quote on lines of its own behind the selection, which stays, and the caret under the quote. */
export function quoteText({ text, end }: TextState, source: string): TextEdit {
  const before = text.slice(0, end);
  const lead = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  return replaceRange(end, end, `${lead}${asQuote(source)}\n\n`);
}

/** A link in place of the selection. Without words the address stands alone, which Codeforces links by itself. */
export function link(state: TextState, address: string, words: string): TextEdit {
  const [from, to] = selectedWords(state);
  const source = linkSource(address, words);
  const standsAlone =
    /(?:^|[\s(])$/.test(state.text.slice(0, from).slice(-1)) && /^(?:$|\s)/.test(state.text.slice(to, to + 1));
  return replaceRange(from, to, source.startsWith('[') || standsAlone ? source : `[${source}](${source})`);
}

/** A picture by its address in place of the selection. */
export function picture(state: TextState, address: string, description: string): TextEdit {
  const [from, to] = selectedWords(state);
  return replaceRange(from, to, pictureSource(address, description));
}

/** A tag that Codeforces turns into a link, such as `[problem:1139D]`, in place of the selection. */
export function tag(state: TextState, kind: string, value: string): TextEdit {
  const [from, to] = selectedWords(state);
  return replaceRange(from, to, `[${kind}:${value}]`);
}
