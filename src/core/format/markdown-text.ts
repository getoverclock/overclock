const FENCE_LINE = /^\s*(?:```|~~~)/;
const TABLE_DELIMITER = /^(?=.*\|)(?=.*-)[\s|:-]+$/;
/** Groups of TeX inside each other are read this deep; beyond it a brace or a script mark is plain text. */
const MAX_TEX_DEPTH = 12;

/** A piece of rendered TeX: plain text, an italic variable, or a raised or lowered group. */
export type TexNode =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'var'; readonly text: string }
  | { readonly kind: 'sup'; readonly children: readonly TexNode[] }
  | { readonly kind: 'sub'; readonly children: readonly TexNode[] };

const TEX_SYMBOLS: Readonly<Record<string, string>> = {
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  ne: '≠',
  neq: '≠',
  lt: '<',
  gt: '>',
  ll: '≪',
  gg: '≫',
  approx: '≈',
  equiv: '≡',
  sim: '∼',
  cdot: '⋅',
  times: '×',
  div: '÷',
  pm: '±',
  mp: '∓',
  ast: '∗',
  circ: '∘',
  bullet: '∙',
  star: '⋆',
  infty: '∞',
  to: '→',
  rightarrow: '→',
  leftarrow: '←',
  gets: '←',
  Rightarrow: '⇒',
  Leftarrow: '⇐',
  implies: '⇒',
  iff: '⇔',
  leftrightarrow: '↔',
  mapsto: '↦',
  in: '∈',
  notin: '∉',
  ni: '∋',
  subset: '⊂',
  subseteq: '⊆',
  supset: '⊃',
  supseteq: '⊇',
  cup: '∪',
  cap: '∩',
  setminus: '∖',
  emptyset: '∅',
  varnothing: '∅',
  forall: '∀',
  exists: '∃',
  neg: '¬',
  land: '∧',
  lor: '∨',
  wedge: '∧',
  vee: '∨',
  oplus: '⊕',
  otimes: '⊗',
  mid: '∣',
  parallel: '∥',
  sum: '∑',
  prod: '∏',
  int: '∫',
  partial: '∂',
  nabla: '∇',
  sqrt: '√',
  angle: '∠',
  perp: '⊥',
  lfloor: '⌊',
  rfloor: '⌋',
  lceil: '⌈',
  rceil: '⌉',
  langle: '⟨',
  rangle: '⟩',
  vert: '|',
  lvert: '|',
  rvert: '|',
  Vert: '‖',
  dots: '…',
  ldots: '…',
  cdots: '⋯',
  vdots: '⋮',
  ddots: '⋱',
  prime: '′',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ϵ',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  phi: 'ϕ',
  varphi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  quad: '  ',
  qquad: '    ',
  ',': ' ',
  ';': ' ',
  ':': ' ',
  ' ': ' ',
  '!': '',
  left: '',
  right: '',
  displaystyle: '',
  limits: '',
  '{': '{',
  '}': '}',
  '%': '%',
  '#': '#',
  '&': '&',
  _: '_',
  $: '$',
  '\\': ' ',
  bmod: ' mod ',
  mod: ' mod ',
};
/** Commands whose group argument shows as upright text. */
const TEX_TEXT_COMMANDS = new Set(['text', 'mathrm', 'textrm', 'operatorname', 'mathbf', 'textbf', 'mathit', 'texttt']);

/**
 * The common part of TeX that competitive programming notes use, as text: symbols, Greek letters, `log`, `min` and
 * other operators upright, letters italic, `^` and `_` as raised and lowered groups, `\frac` as a slash. Anything
 * else shows as its name, so nothing is lost.
 */
export function texNodes(tex: string): TexNode[] {
  let at = 0;
  let depth = 0;
  const readGroup = (): TexNode[] => {
    while (tex[at] === ' ') at++;
    if (tex[at] === '{') {
      at++;
      return readUntil('}');
    }
    return readOne();
  };
  const readGroupText = (): string => {
    while (tex[at] === ' ') at++;
    if (tex[at] !== '{') return tex[at++] ?? '';
    const close = tex.indexOf('}', at);
    const text = tex.slice(at + 1, close < 0 ? tex.length : close);
    at = close < 0 ? tex.length : close + 1;
    return text;
  };
  const readOne = (): TexNode[] => {
    if (depth >= MAX_TEX_DEPTH) return [{ kind: 'text', text: tex[at++] ?? '' }];
    depth++;
    const nodes = readNext();
    depth--;
    return nodes;
  };
  const readNext = (): TexNode[] => {
    const char = tex[at] ?? '';
    if (char === '\\') {
      const name = /^\\([a-zA-Z]+|.)/.exec(tex.slice(at))?.[1] ?? '';
      at += name.length + 1;
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const wrap = (nodes: TexNode[]): TexNode[] =>
          nodes.length > 1 ? [{ kind: 'text', text: '(' }, ...nodes, { kind: 'text', text: ')' }] : nodes;
        return [...wrap(readGroup()), { kind: 'text', text: '/' }, ...wrap(readGroup())];
      }
      if (name === 'binom')
        return [
          { kind: 'text', text: 'C(' },
          ...readGroup(),
          { kind: 'text', text: ', ' },
          ...readGroup(),
          { kind: 'text', text: ')' },
        ];
      if (TEX_TEXT_COMMANDS.has(name)) return [{ kind: 'text', text: readGroupText() }];
      return [{ kind: 'text', text: TEX_SYMBOLS[name] ?? name }];
    }
    if (char === '^' || char === '_') {
      at++;
      return [{ kind: char === '^' ? 'sup' : 'sub', children: readGroup() }];
    }
    if (char === '{') {
      at++;
      return readUntil('}');
    }
    const letters = /^[a-zA-Z]+/.exec(tex.slice(at))?.[0];
    if (letters) {
      at += letters.length;
      return [{ kind: 'var', text: letters }];
    }
    at++;
    return [{ kind: 'text', text: char === '-' ? '−' : char === "'" ? '′' : char }];
  };
  const readUntil = (end: string | null): TexNode[] => {
    const nodes: TexNode[] = [];
    while (at < tex.length) {
      if (end && tex[at] === end) {
        at++;
        break;
      }
      for (const node of readOne()) {
        const last = nodes.at(-1);
        if (node.kind === 'text' && last?.kind === 'text')
          nodes[nodes.length - 1] = { kind: 'text', text: last.text + node.text };
        else nodes.push(node);
      }
    }
    return nodes;
  };
  return readUntil(null);
}

/** Characters with a raised or lowered Unicode form, each followed by that form. All are one code unit. */
function scriptTable(pairs: string): Readonly<Record<string, string>> {
  const table: Record<string, string> = {};
  for (let i = 0; i + 1 < pairs.length; i += 2) table[pairs.charAt(i)] = pairs.charAt(i + 1);
  return table;
}
const SUPERSCRIPT = scriptTable('0⁰1¹2²3³4⁴5⁵6⁶7⁷8⁸9⁹+⁺−⁻=⁼(⁽)⁾nⁿiⁱ');
const SUBSCRIPT = scriptTable('0₀1₁2₂3₃4₄5₅6₆7₇8₈9₉+₊−₋=₌(₍)₎aₐeₑiᵢjⱼkₖlₗmₘnₙoₒpₚrᵣsₛtₜuᵤvᵥxₓ');

/** `text` in the raised or lowered characters of `table`, or null at the first one that has none. */
function inScript(text: string, table: Readonly<Record<string, string>>): string | null {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const char = table[text.charAt(i)];
    if (char === undefined) return null;
    out += char;
  }
  return out;
}

/** TeX as one line of plain text, with Unicode raised and lowered characters where they exist. */
export function texToPlainText(tex: string): string {
  const flat = (nodes: readonly TexNode[]): string =>
    nodes
      .map((node) => {
        if (node.kind === 'text' || node.kind === 'var') return node.text;
        const inner = flat(node.children);
        const script = inScript(inner, node.kind === 'sup' ? SUPERSCRIPT : SUBSCRIPT);
        if (script !== null) return script;
        const mark = node.kind === 'sup' ? '^' : '_';
        return inner.length > 1 ? `${mark}(${inner})` : mark + inner;
      })
      .join('');
  return flat(texNodes(tex)).replace(/ {2,}/g, ' ').trim();
}

/*
 * A preview reads every saved note, so each pass below takes time in proportion to the text. A pattern that looks for
 * a closing mark from every opening one, such as `\*\*(.*?)\*\*`, takes the square of it on a line that never closes
 * them: a line of 128,000 characters froze the page for seconds. These passes stop looking once a mark has no close.
 */

/** A part of a line to replace: `text` stands for the characters from `from` to `to`. */
interface Replacement {
  readonly from: number;
  readonly to: number;
  readonly text: string;
}

function withReplacements(
  text: string,
  parts: Iterable<Replacement>,
  between = (rest: string): string => rest,
): string {
  let out = '';
  let last = 0;
  for (const part of parts) {
    out += between(text.slice(last, part.from)) + part.text;
    last = part.to;
  }
  return out + between(text.slice(last));
}

const isSpace = (char: string | undefined): boolean => char === undefined || /\s/.test(char);

/** `[text]{.red}`, a bracketed span with a colour class, as its text. */
function* colorSpans(text: string): Generator<Replacement> {
  const colorClass = /\{\.[a-z]+\}/y;
  let from = -1;
  for (let at = text.indexOf('['); at >= 0 && at < text.length; at++) {
    const char = text[at];
    if (char === '\\' && from >= 0) at++;
    else if (char === '[' && from < 0) from = at;
    else if (char === ']' && from >= 0) {
      colorClass.lastIndex = at + 1;
      if (colorClass.test(text)) {
        yield { from, to: colorClass.lastIndex, text: text.slice(from + 1, at) };
        at = colorClass.lastIndex - 1;
      }
      from = -1;
    }
  }
}

/** `[text](address)` and `![text](address)`, as their text. */
function* links(text: string): Generator<Replacement> {
  let end = 0;
  for (;;) {
    const open = text.indexOf('[', end);
    const close = open < 0 ? -1 : text.indexOf(']', open);
    if (close < 0) return;
    if (text[close + 1] !== '(') {
      end = close + 1;
      continue;
    }
    const to = text.indexOf(')', close) + 1;
    if (!to) return;
    yield { from: open > end && text[open - 1] === '!' ? open - 1 : open, to, text: text.slice(open + 1, close) };
    end = to;
  }
}

/** `<https://address>`, as the address. */
function* autolinks(text: string): Generator<Replacement> {
  for (const { 0: run, index } of text.matchAll(/<https?:\/\/[^>\s]+/g)) {
    const to = index + run.length;
    if (text[to] === '>') yield { from: index, to: to + 1, text: run.slice(1) };
  }
}

/** Text between two of the same mark that `marks` finds, with no space inside either mark, without the marks. */
function* pairs(text: string, marks: RegExp): Generator<Replacement> {
  const unclosed = new Set<string>();
  for (let open = marks.exec(text); open; open = marks.exec(text)) {
    const [mark] = open;
    const start = open.index + mark.length;
    marks.lastIndex = open.index + 1;
    if (unclosed.has(mark) || isSpace(text[start])) continue;
    let close = text.indexOf(mark, start + 1);
    while (close >= 0 && isSpace(text[close - 1])) close = text.indexOf(mark, close + 1);
    if (close < 0) {
      unclosed.add(mark);
      continue;
    }
    yield { from: open.index, to: close + mark.length, text: text.slice(start, close) };
    marks.lastIndex = close + mark.length;
  }
}

/** `<span …>`, `<mark>`, `<font …>` and their closing tags, as nothing. */
function* colorTags(text: string): Generator<Replacement> {
  const open = /<\/?(?:span|mark|font)\b/gi;
  for (let tag = open.exec(text); tag; tag = open.exec(text)) {
    const to = text.indexOf('>', open.lastIndex) + 1;
    if (!to) return;
    yield { from: tag.index, to, text: '' };
    open.lastIndex = to;
  }
}

function stripInline(text: string): string {
  let plain = withReplacements(text, colorSpans(text));
  plain = withReplacements(plain, links(plain));
  plain = withReplacements(plain, autolinks(plain));
  plain = withReplacements(plain, pairs(plain, /\*\*|__/g));
  plain = plain
    .replace(/\*(?=\S)([^*]*?\S)\*/g, '$1')
    .replace(/(?<![\p{L}\p{N}_])_(?=\S)([^_]*?\S)_(?![\p{L}\p{N}_])/gu, '$1');
  plain = withReplacements(plain, pairs(plain, /~~/g));
  plain = withReplacements(plain, pairs(plain, /==/g));
  plain = withReplacements(plain, colorTags(plain));
  return plain.replace(/\\([\\`*_{}[\]()#+\-.!~>$|])/g, '$1');
}

/** Code spans, whose text stays as written, and `$…$` maths as Codeforces statements write it, which reads as text. */
function* codeAndMath(text: string): Generator<Replacement> {
  /** The backtick runs of each length that a later code span can still close with, the next one last. */
  const closers = new Map<number, number[]>();
  for (const { 0: run, index } of [...text.matchAll(/`+/g)].reverse()) {
    const runs = closers.get(run.length);
    if (runs) runs.push(index);
    else closers.set(run.length, [index]);
  }
  const dollars: number[] = [];
  const escaped = new Set<number>();
  if (text.includes('$'))
    for (const { 0: found, index } of text.matchAll(/\\.|\$/g))
      if (found === '$') dollars.push(index);
      else escaped.add(index + 1);
  const mark = /`+|\$/g;
  let nextDollar = 0;
  for (let open = mark.exec(text); open; open = mark.exec(text)) {
    const from = open.index;
    if (open[0] !== '$') {
      const start = mark.lastIndex;
      // A run too long to close can still open with its last characters, as ``a` reads as a backtick and a span.
      for (let length = open[0].length; length > 0; length--) {
        const runs = closers.get(length);
        while (runs?.length && (runs.at(-1) ?? 0) < start) runs.pop();
        const close = runs?.at(-1);
        if (close === undefined) continue;
        yield { from: start - length, to: close + length, text: text.slice(start, close).trim() };
        mark.lastIndex = close + length;
        break;
      }
      continue;
    }
    while ((dollars[nextDollar] ?? Infinity) <= from) nextDollar++;
    const close = dollars[nextDollar];
    if (close === undefined || isSpace(text[from + 1])) continue;
    const isMath =
      close > from + 1 && !isSpace(text[close - 1]) && !escaped.has(close - 1) && !/\d/.test(text[close + 1] ?? '');
    // The first dollar of a closing pair belongs to the formula, so `$$$` is a lone dollar in maths.
    const end = isMath ? close : text[close + 1] === '$' && !/\d/.test(text[close + 2] ?? '') ? close + 1 : -1;
    if (end < 0) continue;
    yield { from, to: end + 1, text: texToPlainText(text.slice(from + 1, end)) };
    mark.lastIndex = end + 1;
  }
}

/** A heading's closing `#` marks, with the space around them. */
function withoutClosingHashes(line: string): string {
  const end = line.trimEnd();
  let hashes = end.length;
  while (end[hashes - 1] === '#') hashes--;
  return hashes < end.length && hashes > 0 && isSpace(end[hashes - 1]) ? end.slice(0, hashes).trimEnd() : line;
}

function stripLine(line: string): string {
  if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) return '';
  const body = withoutClosingHashes(line.replace(/^\s{0,3}#{1,6}\s+/, ''))
    .replace(/^\s*(?:>\s?)+/, '')
    .replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?/, '');
  return withReplacements(body, codeAndMath(body), stripInline);
}

/** True for a note with nothing to read: only whitespace, or marks such as `- `, `# `, `> ` or `- [ ] `. */
export function isBlankNote(markdown: string): boolean {
  return !/[^\s#>*+\-[\]\d.)]/.test(markdown) && !markdownToPlainText(markdown).trim();
}

/** Markdown note text without its syntax, for one-line previews and search. Code block fences are dropped. */
export function markdownToPlainText(markdown: string): string {
  let inCodeBlock = false;
  let inTable = false;
  return markdown
    .split('\n')
    .flatMap((line, i, lines) => {
      if (FENCE_LINE.test(line)) {
        inCodeBlock = !inCodeBlock;
        return [];
      }
      if (inCodeBlock) return [line];
      if (line.includes('|')) {
        if (inTable && TABLE_DELIMITER.test(line)) return [];
        inTable ||= TABLE_DELIMITER.test(lines[i + 1] ?? '');
      } else inTable = false;
      if (!inTable) return [stripLine(line)];
      const cells = line.replace(/<br>/g, ' ').split(/(?<!\\)\|/);
      return [
        cells
          .map((cell) => stripLine(cell.trim()))
          .filter(Boolean)
          .join('  '),
      ];
    })
    .join('\n');
}
