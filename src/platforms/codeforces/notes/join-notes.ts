import { isBlankNote } from '@/core/format/markdown-text';

/** Both texts of a note that two tabs changed, with a rule between them. */
export function joinNotes(mine: string, other: string): string {
  if (isBlankNote(mine) || other.includes(mine.trim())) return other;
  if (isBlankNote(other) || mine.includes(other.trim())) return mine;
  return `${mine.trimEnd()}\n\n---\n\n${other}`;
}
