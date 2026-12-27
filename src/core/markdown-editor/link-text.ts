import type { EditorState, TransactionSpec } from '@codemirror/state';

const WEB_ADDRESS = /^https?:\/\/[^\s<>"]+$/i;
/** An address GitHub's Markdown links by itself, up to its last character. */
const LINKS_ITSELF = /^https?:\/\/[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:\/[^\s<]*)?$/;
const ENDS_OUTSIDE_LINK = /[?!.,:*_~'"&;()\]]$/;

/** An http or https address for a link target, or null for any other scheme such as `javascript:`. */
export function safeLinkHref(raw: string): string | null {
  const text = raw.trim();
  try {
    const url = new URL(/^www\./i.test(text) ? `https://${text}` : text, location.href);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Pasted text that is one web address and nothing else, as an address; null for other text. */
export function pastedAddress(raw: string): string | null {
  const text = raw.trim();
  const address = /^www\.[^\s<>"]+\.[^\s<>"]+$/i.test(text) ? `https://${text}` : text;
  return WEB_ADDRESS.test(address) && URL.canParse(address) ? address : null;
}

/** What a person typed in the Link field as an address: `example.com/a` gets its `https://`. Null when it is none. */
export function typedAddress(raw: string): string | null {
  const text = raw.trim();
  const address = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(text) ? text : `https://${text}`;
  const safe = pastedAddress(address);
  return safe && /[^.]\.[^.]/.test(new URL(safe).host) ? safe : null;
}

function hasBalancedBrackets(text: string): boolean {
  let open = 0;
  for (const bracket of text.replace(/\\./g, '').match(/[[\]]/g) ?? []) {
    open += bracket === '[' ? 1 : -1;
    if (open < 0) return false;
  }
  return open === 0;
}

/** A link as Markdown: `[text](address)`, or the address alone when it has no text of its own. */
export function linkMarkdown(address: string, text = ''): string {
  const words = text.replace(/\s+/g, ' ').trim();
  if (!words || words === address)
    return LINKS_ITSELF.test(address) && !ENDS_OUTSIDE_LINK.test(address) ? address : `<${address}>`;
  const label = hasBalancedBrackets(words) ? words : words.replace(/[\\[\]]/g, '\\$&');
  return `[${label}](${address.replace(/[()\\]/g, (mark) => `%${mark.charCodeAt(0).toString(16)}`)})`;
}

/** The words of a link as a person typed them, without the backslashes that keep brackets out of the syntax. */
export function linkWords(label: string): string {
  return label.replace(/\\([\\[\]])/g, '$1');
}

/**
 * Puts a link in place of `from` to `to`. Alone on a line it leaves the caret on the next line, and inside a line
 * after a space, so the address is drawn at once: an address the caret touches shows as text.
 */
export function linkInsertion(
  state: EditorState,
  from: number,
  to: number,
  address: string,
  text = '',
): TransactionSpec {
  const { doc } = state;
  const link = linkMarkdown(address, text);
  const line = doc.lineAt(from);
  const before = doc.sliceString(line.from, from);
  const after = doc.sliceString(to, doc.lineAt(to).to);
  if (!before.trim() && !after.trim()) {
    const end = doc.lineAt(to);
    const next = end.number < doc.lines ? doc.line(end.number + 1) : null;
    const insert = next && !next.text.trim() ? link : `${link}\n`;
    return {
      changes: { from: line.from, to: end.to, insert },
      selection: { anchor: line.from + link.length + 1 },
      scrollIntoView: true,
    };
  }
  const lead = before && !/[\s(]$/.test(before) && !text ? ' ' : '';
  const space = text || /^\s/.test(after) ? '' : ' ';
  return {
    changes: { from, to, insert: lead + link + space },
    selection: { anchor: from + lead.length + link.length + (text ? 0 : 1) },
    scrollIntoView: true,
  };
}
