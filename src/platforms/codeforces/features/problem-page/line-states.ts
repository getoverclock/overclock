import type { CodeLanguage } from './code-languages';
import { type LineState, stateAfterLine } from './highlighter';

/** Lines `start` to `start + removed` became `added` other lines. */
export interface LineEdit {
  readonly start: number;
  readonly removed: number;
  readonly added: number;
}

/** The one changed range between two versions of a text. */
export function lineEdit(before: readonly string[], after: readonly string[]): LineEdit {
  const shorter = Math.min(before.length, after.length);
  let start = 0;
  while (start < shorter && before[start] === after[start]) start++;
  let same = 0;
  while (same < shorter - start && before[before.length - 1 - same] === after[after.length - 1 - same]) same++;
  return { start, removed: before.length - start - same, added: after.length - start - same };
}

/**
 * What is open at the start of every line. After an edit it reads on from the first changed line, only until a line
 * ends in the state it had before: from there on nothing changed.
 */
export class LineStates {
  private lines: readonly string[] = [];
  /** The state after each line; right for the first `known` lines. */
  private after: (LineState | undefined)[] = [];
  private known = 0;
  /** Lines behind the last edit whose old states still follow from each other. */
  private kept: { from: number; to: number } | null = null;

  constructor(private language: CodeLanguage) {}

  setLanguage(language: CodeLanguage): void {
    this.language = language;
    this.known = 0;
    this.kept = null;
    this.after = [];
  }

  setLines(lines: readonly string[]): LineEdit {
    const edit = lineEdit(this.lines, lines);
    this.lines = lines;
    if (!edit.removed && !edit.added) return edit;
    const { start, removed, added } = edit;
    const moved = added - removed;
    const behind = start + removed;
    const kept = this.known > behind ? { from: behind, to: this.known } : this.kept;
    this.kept = kept && kept.to > behind ? { from: Math.max(kept.from, behind) + moved, to: kept.to + moved } : null;
    this.after = [...this.after.slice(0, start), ...new Array<undefined>(added), ...this.after.slice(behind)];
    this.known = Math.min(this.known, start);
    return edit;
  }

  /** How many lines from the top have a state that {@link before} can give with certainty. */
  get read(): number {
    return this.known;
  }

  /** Reads lines until the state before line `line` is known, or until `isLate` says stop. */
  readTo(line: number, isLate: () => boolean = () => false): boolean {
    const end = Math.min(line, this.lines.length);
    let count = 0;
    while (this.known < end) {
      const at = this.known;
      const state = stateAfterLine(this.lines[at] ?? '', this.before(at), this.language);
      const { kept } = this;
      if (kept && at >= kept.from && at < kept.to && this.after[at] === state) {
        this.known = kept.to;
        this.kept = null;
      } else this.known = at + 1;
      this.after[at] = state;
      if (++count % 64 === 0 && isLate()) break;
    }
    return this.known >= end;
  }

  /** The state at the start of a line; nothing open while the lines before it are not read. */
  before(line: number): LineState {
    return line > 0 && line <= this.known ? (this.after[line - 1] ?? '') : '';
  }
}
