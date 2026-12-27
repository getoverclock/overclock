import { el } from '@/core/dom/create-element';

import { anyLanguage, type CodeLanguage, codeLanguage, type TokenClass } from './code-languages';

/** A piece of a source line; `className` is the highlight class, or `null` for plain text. */
export interface Token {
  readonly text: string;
  readonly className: TokenClass | null;
}

/**
 * What is still open at the end of a line: empty for nothing, `c<rule>:<depth>` for a block comment, `s<rule>:<end>`
 * for a string, where a string that counts brackets repeats its end once per open bracket, `h<word>` for a text that
 * starts on the next line and ends at a line that begins with the word. The same line after an equal state always gets the same colors.
 */
export type LineState = string;

const NUMBER = String.raw`(?:0[xXbBoO][\da-fA-F'_]+(?:\.[\da-fA-F]*)?(?:[pP][+-]?\d+)?|(?:(?<!\.)\.)?\d(?:[\d_]|'(?=\d))*(?:\.(?![.A-Za-z_])[\d_]*)?(?:[eE][+-]?\d+)?)\w*`;
const WORD = String.raw`[A-Za-z_$\u0080-\uffff][\w$\u0080-\uffff]*`;
const NEVER = '(?!)';

const escapeSource = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`);

const scanners = new WeakMap<CodeLanguage, RegExp>();

/**
 * Finds the next token. Groups in order: the line comment, each block comment start, each string start, then literal,
 * directive, number and word. Comments and strings come first, so `r"` starts a string and no word.
 */
function scannerOf(language: CodeLanguage): RegExp {
  let scanner = scanners.get(language);
  if (!scanner) {
    const { lineComment = NEVER, literal = NEVER, directive = NEVER, ownNumber = NEVER, plainNumbers } = language;
    const sources = [
      lineComment,
      ...language.blockComments.map(({ open, start }) => start ?? escapeSource(open)),
      ...language.strings.map(({ open }) => open),
      literal,
      directive,
      plainNumbers ? NEVER : `${ownNumber}|${NUMBER}`,
      WORD,
    ];
    scanner = new RegExp(sources.map((source) => `(${source})`).join('|'), 'g');
    scanners.set(language, scanner);
  }
  return scanner;
}

interface Closing {
  /** Where the text after the comment or string starts; the line's length when it is still open. */
  readonly end: number;
  readonly state: LineState;
}

function closeComment(line: string, from: number, rule: number, depth: number, language: CodeLanguage): Closing {
  const comment = language.blockComments[rule];
  if (!comment) return { end: line.length, state: '' };
  let at = from;
  let open = depth;
  while (open > 0) {
    const close = line.indexOf(comment.close, at);
    const inner = comment.nested ? line.indexOf(comment.open, at) : -1;
    if (inner >= 0 && (close < 0 || inner < close)) {
      open += 1;
      at = inner + comment.open.length;
    } else if (close >= 0) {
      open -= 1;
      at = close + comment.close.length;
    } else return { end: line.length, state: `c${rule}:${open}` };
  }
  return { end: at, state: '' };
}

const OPENING_BRACKETS: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{', '>': '<' };

function closeBrackets(line: string, from: number, rule: number, close: string): Closing {
  const closing = close.charAt(0);
  const opening = OPENING_BRACKETS[closing];
  let open = close.length;
  for (let at = from; at < line.length; at++) {
    const character = line[at];
    if (character === '\\') at++;
    else if (character === opening) open += 1;
    else if (character === closing && --open === 0) return { end: at + 1, state: '' };
  }
  return { end: line.length, state: `s${rule}:${closing.repeat(open)}` };
}

function closeString(line: string, from: number, rule: number, close: string, language: CodeLanguage): Closing {
  const { raw, multiline, nested } = language.strings[rule] ?? {};
  if (nested) return closeBrackets(line, from, rule, close);
  let at = from;
  if (raw) {
    const end = line.indexOf(close, from);
    if (end >= 0) return { end: end + close.length, state: '' };
  } else {
    for (; at < line.length; at++) {
      if (line[at] === '\\') at++;
      else if (line.startsWith(close, at)) return { end: at + close.length, state: '' };
    }
  }
  // A backslash as the last character joins the next line to the string.
  const goesOn = multiline ?? (!raw && at > line.length);
  return { end: line.length, state: goesOn ? `s${rule}:${close}` : '' };
}

/** True for a word of the language that names something else here, such as a member, a variable or a hash key. */
function isOnlyName(line: string, start: number, end: number, language: CodeLanguage): boolean {
  const { membersArePlain, nameAfter, nameBefore } = language;
  return (
    (membersArePlain && line[start - 1] === '.' && line[start - 2] !== '.') ||
    (nameAfter?.test(line.slice(Math.max(0, start - 2), start)) ?? false) ||
    (nameBefore?.test(line.slice(end, end + 3)) ?? false)
  );
}

type Emit = (start: number, end: number, className: TokenClass) => void;

/** Reads one line after `state` and returns the state after it. Calls `emit` for each colored piece, in order. */
export function scanLine(line: string, state: LineState, language: CodeLanguage, emit?: Emit): LineState {
  let from = 0;
  /** What is open after this line although the rest of the line is code: a text that starts on the next line. */
  let next: LineState = '';
  if (state.startsWith('h')) {
    const word = state.slice(1);
    const start = line.length - line.trimStart().length;
    const end = start + word.length;
    const isLast = line.startsWith(word, start) && !/^\w/.test(line.slice(end, end + 1));
    from = isLast ? end : line.length;
    if (from > 0) emit?.(0, from, 't-s');
    if (!isLast) return state;
  } else if (state) {
    const colon = state.indexOf(':');
    const rule = Number(state.slice(1, colon));
    const rest = state.slice(colon + 1);
    const isComment = state.startsWith('c');
    const closing = isComment
      ? closeComment(line, 0, rule, Number(rest), language)
      : closeString(line, 0, rule, rest, language);
    if (closing.end > 0) emit?.(0, closing.end, isComment ? 't-c' : 't-s');
    if (closing.state || closing.end >= line.length) return closing.state;
    from = closing.end;
  }
  const scanner = scannerOf(language);
  const comments = language.blockComments.length;
  const firstString = 2 + comments;
  const literal = firstString + language.strings.length;
  scanner.lastIndex = from;
  for (let match = scanner.exec(line); match; match = scanner.exec(line)) {
    const start = match.index;
    const end = scanner.lastIndex;
    const word = match[literal + 3];
    if (word !== undefined) {
      const className = language.words.get(language.ignoresCase ? word.toLowerCase() : word);
      if (className && emit && !isOnlyName(line, start, end, language)) emit(start, end, className);
    } else if (match[literal + 2] !== undefined) emit?.(start, end, 't-n');
    else if (match[literal + 1] !== undefined) emit?.(start, end, 't-p');
    else if (match[literal] !== undefined) emit?.(start, end, 't-s');
    else if (match[1] !== undefined) {
      emit?.(start, line.length, 't-c');
      return next;
    } else {
      let group = 2;
      while (match[group] === undefined) group += 1;
      const isComment = group < firstString;
      const rule = group - (isComment ? 2 : firstString);
      const opened = match[0];
      if (!isComment && language.strings[rule]?.heredoc) {
        next = `h${opened.replace(/^<+[~-]?\s*|["'`]/g, '')}`;
        emit?.(start, end, 't-s');
        continue;
      }
      const closing = isComment
        ? closeComment(line, end, rule, 1, language)
        : closeString(line, end, rule, language.strings[rule]?.close?.(opened) ?? opened.slice(-1), language);
      emit?.(start, closing.end, isComment ? 't-c' : 't-s');
      if (closing.state) return closing.state;
      scanner.lastIndex = closing.end;
    }
  }
  return next;
}

/** The state after `line`, without the tokens. */
export function stateAfterLine(line: string, state: LineState, language: CodeLanguage): LineState {
  return scanLine(line, state, language);
}

/** Splits one source line into highlight tokens and says what is still open after it. */
export function tokenizeLine(
  line: string,
  state: LineState,
  language: CodeLanguage,
): { tokens: Token[]; state: LineState } {
  const tokens: Token[] = [];
  let last = 0;
  const after = scanLine(line, state, language, (start, end, className) => {
    if (start > last) tokens.push({ text: line.slice(last, start), className: null });
    tokens.push({ text: line.slice(start, end), className });
    last = end;
  });
  if (last < line.length) tokens.push({ text: line.slice(last), className: null });
  return { tokens, state: after };
}

/**
 * Renders source code as numbered, highlighted lines for the solution viewer. `compiler` is the submission's compiler
 * name; without a known one the keywords of all common languages are colored.
 */
export function highlightSource(source: string, compiler = ''): HTMLElement[] {
  const language = codeLanguage(compiler) ?? anyLanguage();
  let state: LineState = '';
  return source.split('\n').map((text, i) => {
    const line = el('span', { class: 'oc-line' });
    line.append(el('span', { class: 'oc-ln' }, i + 1));
    const body = el('span', { class: 'oc-lc' });
    const result = tokenizeLine(text, state, language);
    state = result.state;
    body.append(
      ...result.tokens.map((token) =>
        token.className ? el('span', { class: token.className }, token.text) : token.text,
      ),
    );
    line.append(body, '\n');
    return line;
  });
}
