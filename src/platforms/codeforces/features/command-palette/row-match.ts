import { letterBits, startsNearly, typedWords } from '@/core/format/typing-errors';

import type { PaletteItem } from './palette-list';
import { inOneSpelling } from './typed-words';

/** How well a row fits the typed text, best first. */
export const FIT = {
  /** The title, or one of the row's other names, is the text. */
  exact: 0,
  titleStart: 1,
  /** The text starts at a word of the title: "samples" in "Run samples". */
  titleWord: 2,
  /** Every typed word starts a word of the title, in any order. */
  titleWords: 3,
  /** One of the row's other names starts with the text. */
  aliasStart: 3.5,
  /** Every typed word starts a word of the title or the keywords. */
  keywords: 4,
  /** Every typed word starts a word of the title, the keywords or the help text. */
  help: 5,
} as const;

const wordsOf = (text: string): string[] =>
  inOneSpelling(text.toLowerCase())
    .split(/[^\p{L}\p{N}'+#]+/u)
    .filter(Boolean);

const startEach = (typed: readonly string[], words: readonly string[]): boolean =>
  typed.every((part) => words.some((word) => word.startsWith(part)));

interface RowWords {
  readonly title: readonly string[];
  readonly joined: string;
  readonly aliases: readonly string[];
  /** The words of the title, the other names and the keywords. */
  readonly known: readonly string[];
  /** {@link known} as one text with a space before each word, so one look rules out most rows. */
  readonly starts: string;
  /** The words of the help text, made for the first search that reads it. */
  help?: readonly string[];
  /** The title and the other names prepared for a search with typing errors, made for the first one. */
  near?: readonly { readonly text: string; readonly bits: number }[];
}

/** The words of each row, so the next keys compare them and do not cut 70 rows into words again. */
const wordsOfRow = new WeakMap<PaletteItem, RowWords>();

function rowWords(item: PaletteItem): RowWords {
  const kept = wordsOfRow.get(item);
  if (kept) return kept;
  const title = wordsOf(item.name ?? item.title);
  const known = [
    ...wordsOf(item.title),
    ...title,
    ...(item.aliases ?? []).flatMap(wordsOf),
    ...wordsOf(item.keywords ?? ''),
  ];
  const words: RowWords = {
    title,
    joined: title.join(' '),
    aliases: (item.aliases ?? []).map((alias) => wordsOf(alias).join(' ')),
    known,
    starts: ` ${known.join(' ')}`,
  };
  wordsOfRow.set(item, words);
  return words;
}

function rowFit(item: PaletteItem, typed: readonly string[], searchesHelp: boolean): number | null {
  const text = typed.join(' ');
  const words = rowWords(item);
  const { title, joined, aliases, known, starts } = words;
  if (!searchesHelp && !starts.includes(` ${typed[0] ?? ''}`)) return null;
  if (joined === text || aliases.includes(text)) return FIT.exact;
  if (joined.startsWith(text)) return FIT.titleStart;
  // "th" means a word such as theme, not the "the" in "Submit box under the statement".
  const isArticle = typed.length === 1 && 'the'.startsWith(text);
  const named = isArticle ? title.filter((word) => word !== 'the') : title;
  if (isArticle ? startEach(typed, named) : ` ${joined}`.includes(` ${text}`)) return FIT.titleWord;
  if (startEach(typed, named)) return FIT.titleWords;
  if (aliases.some((alias) => alias.startsWith(text))) return FIT.aliasStart;
  if (startEach(typed, isArticle ? known.filter((word) => word !== 'the') : known)) return FIT.keywords;
  if (!searchesHelp || !item.help) return null;
  words.help ??= wordsOf(item.help);
  return startEach(typed, [...known, ...words.help]) ? FIT.help : null;
}

/** Rows that match a text, best first, with the fit of the best one. */
export interface MatchedRows {
  readonly rows: readonly PaletteItem[];
  readonly best: number;
}

/** A row with its fit from {@link FIT}. */
export interface FittedRow {
  readonly row: PaletteItem;
  readonly fit: number;
  /** The other name that was typed, or its start; empty when the title itself matches. */
  readonly foundBy: string;
}

function foundBy(row: PaletteItem, typed: readonly string[]): string {
  const { title, joined, aliases } = rowWords(row);
  const text = typed.join(' ');
  if (joined.includes(text) || startEach(typed, title)) return '';
  const at = aliases.findIndex((alias) => alias.startsWith(text));
  return row.aliases?.[at] ?? '';
}

/** The rows that match a typed text, best first; rows that fit alike keep their order. The help text does not count. */
export function fitRows(rows: readonly PaletteItem[], query: string): FittedRow[] {
  const typed = wordsOf(query);
  if (!typed.length) return [];
  return rows
    .flatMap((row) => {
      const fit = rowFit(row, typed, false);
      return fit === null ? [] : [{ row, fit, foundBy: foundBy(row, typed) }];
    })
    .sort((a, b) => a.fit - b.fit);
}

/** The rows of one group that match `query`, best first; rows that fit alike keep their order. */
function matchRows(rows: readonly PaletteItem[], query: string, searchesHelp: boolean): MatchedRows {
  const typed = wordsOf(query);
  if (!typed.length) return { rows: [], best: Infinity };
  const hits = rows.flatMap((row) => {
    const fit = rowFit(row, typed, searchesHelp);
    return fit === null ? [] : [{ row, fit }];
  });
  hits.sort((a, b) => a.fit - b.fit);
  return { rows: hits.map((hit) => hit.row), best: hits[0]?.fit ?? Infinity };
}

/**
 * The rows whose name matches only when a typed word may hold a typing error, in their own order. Another name counts
 * when it is one word: the words of a longer one are common ones that many texts come close to. Keywords do not count.
 */
export function nearlyByName(rows: readonly PaletteItem[], query: string): PaletteItem[] {
  const typed = typedWords(query);
  if (!typed.some((word) => word.errors > 0)) return [];
  return rows.filter((row) => {
    const words = rowWords(row);
    words.near ??= [...words.title, ...words.aliases.filter((alias) => !alias.includes(' '))].map((text) => ({
      text,
      bits: letterBits(text),
    }));
    const { near } = words;
    return typed.every((word) => near.some(({ text, bits }) => startsNearly(text, bits, word)));
  });
}

/** The groups that match `query`, the one with the best row first, so Enter runs the best match. */
export function matchGroups(groups: readonly (readonly PaletteItem[])[], query: string): PaletteItem[] {
  return groups
    .map((rows) => matchRows(rows, query, true))
    .sort((a, b) => a.best - b.best)
    .flatMap(({ rows }) => rows);
}
