import type { Page } from 'playwright';

/** Rounding of a layout, in px. */
const TOLERANCE = 0.75;

/** Where the parts of a grouped list are found. Any list with titled groups can use this check. */
export interface GroupSelectors {
  /** The element that starts a group. Its members follow it in the document, up to the next one. */
  readonly group: string;
  /** Inside the group: the mark at the start of its title. */
  readonly mark: string;
  /** Inside the group: the text of its title. */
  readonly text: string;
  /** One member. */
  readonly member: string;
  /** Inside a member: the part that starts it, such as its picture. */
  readonly start: string;
}

/** Left edges of one open group on the screen, in px. */
export interface GroupEdges {
  readonly title: string;
  readonly mark: number;
  readonly text: number;
  readonly members: readonly { readonly left: number; readonly start: number }[];
}

const isSame = (a: number, b: number): boolean => Math.abs(a - b) <= TOLERANCE;

/**
 * What breaks the rule of grouped lists (D165): the title is the outer level, every member starts one step inside, on
 * the first letter of the title, and the members of one column share one edge. No group at all is a fault too.
 */
export function hierarchyFaults(groups: readonly GroupEdges[]): string[] {
  if (groups.length === 0) return ['no group on the page'];
  const columns = new Map<number, number>();
  return groups.flatMap(({ title, mark, text, members }) => {
    if (members.length === 0) return [`${title}: no member`];
    const faults: string[] = [];
    const outside = members.filter(({ left, start }) => Math.min(left, start) < mark - TOLERANCE);
    if (outside.length > 0)
      faults.push(
        `${title}: ${String(outside.length)} members start left of the title mark (${String(outside[0]?.start)} < ${String(mark)})`,
      );
    const first = Math.min(...members.map(({ start }) => start));
    if (!isSame(first, text))
      faults.push(`${title}: members start at ${String(first)}, the title text at ${String(text)}`);
    // Columns are shared by every group, so a start that is close to a known column and not on it is a slip.
    for (const { start } of members) {
      const near = [...columns.keys()].find((edge) => Math.abs(edge - start) < 48);
      if (near === undefined) columns.set(start, start);
      else if (!isSame(near, start))
        faults.push(`${title}: a member starts at ${String(start)}, its column at ${String(near)}`);
    }
    return faults;
  });
}

/** Left edges of the rows of one open menu. */
export interface MenuEdges {
  readonly name: string;
  readonly rows: readonly { readonly marks: readonly number[]; readonly label: number | null }[];
}

/** Every row of a menu has one mark and one label, the marks share one edge and so do the labels. */
export function menuFaults({ name, rows }: MenuEdges): string[] {
  const [first] = rows;
  if (!first) return [`${name}: the menu has no row`];
  return rows.flatMap(({ marks, label }, at) => {
    const row = `${name}, row ${String(at + 1)}`;
    if (marks.length !== 1) return [`${row}: ${String(marks.length)} marks`];
    if (label === null || first.label === null) return [`${row}: no label`];
    const [mark = 0] = marks;
    return [
      ...(isSame(mark, first.marks[0] ?? Infinity) ? [] : [`${row}: its mark is at ${String(mark)}`]),
      ...(isSame(label, first.label) ? [] : [`${row}: its label is at ${String(label)}`]),
      ...(label > mark ? [] : [`${row}: its label is left of its mark`]),
    ];
  });
}

/** Reads the open groups on the page. */
export function readGroupEdges(page: Page, selectors: GroupSelectors): Promise<GroupEdges[]> {
  return page.evaluate(({ group, mark, text, member, start }) => {
    const groups: { title: string; mark: number; text: number; members: { left: number; start: number }[] }[] = [];
    let isOpen = false;
    for (const node of document.querySelectorAll<HTMLElement>(`${group}, ${member}`)) {
      if (node.getClientRects().length === 0) continue;
      if (node.matches(group)) {
        const title = node.querySelector(text);
        const markBox = node.querySelector(mark);
        isOpen = !node.querySelector('[aria-expanded="false"]') && title !== null && markBox !== null;
        if (isOpen && title && markBox)
          groups.push({
            title: title.textContent.trim(),
            mark: markBox.getBoundingClientRect().left,
            text: title.getBoundingClientRect().left,
            members: [],
          });
      } else if (isOpen) {
        const from = node.querySelector(start) ?? node;
        groups
          .at(-1)
          ?.members.push({ left: node.getBoundingClientRect().left, start: from.getBoundingClientRect().left });
      }
    }
    return groups;
  }, selectors);
}

/** Reads the rows of the menu that is open now. */
export async function readMenuEdges(
  page: Page,
  name: string,
  menu: string,
  mark: string,
  label: string,
): Promise<MenuEdges> {
  const rows = await page.evaluate(
    ([menuSelector, markSelector, labelSelector]) =>
      [...document.querySelectorAll<HTMLElement>(`${menuSelector} [role="menuitem"]`)].map((row) => ({
        marks: [...row.querySelectorAll(markSelector)].map((node) => node.getBoundingClientRect().left),
        label: row.querySelector(labelSelector)?.getBoundingClientRect().left ?? null,
      })),
    [menu, mark, label] as const,
  );
  return { name, rows };
}
