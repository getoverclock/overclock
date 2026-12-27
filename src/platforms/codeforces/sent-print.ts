/**
 * A fingerprint of a text that was sent to Codeforces (D300): its length and two hashes. It tells later whether a drawn
 * comment, or the start of a text in the box, is that text, and does not hold the text itself.
 */
const CODE_FENCE = /^[ \t>]*(?:~{3,}|`{3,})[^\n`]*$/gm;
const RULE_OR_TABLE_LINE = /^[ \t>|:-]+$/gm;
const LIST_MARK = /^[ \t>]*(?:[-+]|\d+[.)])[ \t]/gm;
const FORMULA = /\$+[^$]+\$+/g;
const HTML_TAG = /<\/?[a-z][^<>]*>/gi;
const MARKS = /[\s\p{Cf}*_`~#>|\\$()[\]]/gu;
const ENTITIES: Readonly<Record<string, string>> = { lt: '<', gt: '>', amp: '&', quot: '"', nbsp: ' ' };

/** A record keeps this many prints. More presses without an answer only make the oldest one uncertain. */
export const MAX_SENT_PRINTS = 10;

/**
 * What stays of a source when everything is gone that Codeforces draws in another way: marks, spaces, line ends, the
 * numbers of a list. Two sources with the same words here are the same comment.
 */
function wordsOf(source: string): string {
  return source
    .replace(/\r\n?/g, '\n')
    .replace(CODE_FENCE, '')
    .replace(RULE_OR_TABLE_LINE, '')
    .replace(LIST_MARK, '')
    .replace(FORMULA, (formula) => formula.replace(/</g, '\\lt ').replace(/>/g, '\\gt '))
    .replace(/<(https?:\/\/[^<>\s]+)>/gi, '$1')
    .replace(HTML_TAG, '')
    .replace(/&(lt|gt|amp|quot|nbsp);/g, (_, name: string) => ENTITIES[name] ?? '')
    .normalize('NFC')
    .replace(MARKS, '')
    .toLowerCase();
}

/** 64 bits, so two texts of one person never share it by chance. */
function hashOf(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x9e3779b1);
    b = Math.imul(b ^ code, 0x5f356495);
  }
  a = Math.imul(a ^ (a >>> 16), 0x85ebca6b) ^ Math.imul(b ^ (b >>> 13), 0xc2b2ae35);
  b = Math.imul(b ^ (b >>> 16), 0x85ebca6b) ^ Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

const partsOf = (print: string): { length: number; exact: string; words: string } => {
  const [length = '', exact = '', words = ''] = print.split('.');
  return { length: Number(length), exact, words };
};

export function printOf(text: string): string {
  const sent = text.trim();
  const words = wordsOf(sent);
  return [sent.length, hashOf(sent), words && hashOf(words)].join('.');
}

/** What `text` has after the sent one: empty for the sent text itself, null when it does not start with it. */
export function restAfter(print: string, text: string): string | null {
  const now = text.trim();
  const { length, exact } = partsOf(print);
  return length > 0 && now.length >= length && hashOf(now.slice(0, length)) === exact ? now.slice(length).trim() : null;
}

/** Whether `source`, read back from a drawn comment, is the sent text. A text without any words never matches. */
export function isSentSource(print: string, source: string): boolean {
  const { words } = partsOf(print);
  return words !== '' && words === hashOf(wordsOf(source));
}
