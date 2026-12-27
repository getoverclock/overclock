import { el } from '@/core/dom/create-element';

const TOOLS_TAG = 'oc-row-tools';
const PROBLEM_LINK = 'a[href*="/problem/"]';
/** The input, output and limits block of a contest's problem row, which Codeforces lays over the cell's right end. */
const NATIVE_LIMITS = ':scope > div > div.notice';
/** Holds the widest line of that block; Classic keeps this much room free after the tools (themes/every-look.css). */
const LIMITS_ATTRIBUTE = 'data-oc-native-limits';

/**
 * The one place after a problem's name that holds what Overclock adds to the row: the rating chip, the in-contest
 * count and the peek button. In Classic it takes no room (themes/every-look.css), so the row keeps its native size.
 */
export function problemRowTools(nameCell: Element): Element {
  const tools = nameCell.querySelector(TOOLS_TAG) ?? el(TOOLS_TAG, { class: 'oc oc-row-tools' });
  placeRowTools(tools, nameCell);
  return tools;
}

/** Moves the tools of every row to their place for the current look. */
export function placeRowToolsForLook(table: Element): void {
  for (const tools of table.querySelectorAll(TOOLS_TAG)) {
    const nameCell = tools.closest('td');
    if (nameCell) placeRowTools(tools, nameCell);
  }
}

/**
 * Next to the name's link, except in a Classic row with a native limits block: there the tools are a float after the
 * name's own float, so the browser moves them to a line under the name when they would reach the limits.
 */
function placeRowTools(tools: Element, nameCell: Element): void {
  const link = nameCell.querySelector(PROBLEM_LINK);
  const limits = document.documentElement.hasAttribute('data-oc-ds') ? null : nameCell.querySelector(NATIVE_LIMITS);
  const name = limits && [...(limits.parentElement?.children ?? [])].find((child) => child.contains(link));
  if (limits && name && name !== link) {
    tools.setAttribute(LIMITS_ATTRIBUTE, widestLine(limits));
    if (name.nextElementSibling !== tools) name.after(tools);
    return;
  }
  tools.removeAttribute(LIMITS_ATTRIBUTE);
  if (link) {
    if (link.nextElementSibling !== tools) link.after(tools);
  } else if (tools.parentElement !== nameCell) nameCell.append(tools);
}

function widestLine(limits: Element): string {
  return [...limits.childNodes]
    .map((node) => node.textContent?.replace(/\s+/g, ' ').trim() ?? '')
    .reduce((widest, line) => (line.length > widest.length ? line : widest), '');
}
