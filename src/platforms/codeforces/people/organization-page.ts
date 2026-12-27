import { type LocationOption, parseLocationOption } from '../ratings/location-options';

export interface OrganizationMember {
  readonly handle: string;
  readonly rating: number;
}

export interface OrganizationPage {
  /** 200 per page, highest rating first, active and inactive people alike. */
  readonly members: readonly OrganizationMember[];
  readonly pageCount: number;
  /** Every option of the organization dropdown, about 22,000 on each page. */
  readonly organizations: readonly LocationOption[];
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith('#')) {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return String.fromCodePoint(code);
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/**
 * Reads an organization ratings page of about 3 MB. The dropdown is read with string matching, and only the table
 * part is parsed as a DOM, so the 22,000 options never become nodes.
 */
export function parseOrganizationPage(html: string): OrganizationPage {
  const organizations: LocationOption[] = [];
  const selectStart = html.indexOf('name="organizationId"');
  if (selectStart >= 0) {
    const select = html.slice(selectStart, html.indexOf('</select>', selectStart));
    for (const [, value = '', text = ''] of select.matchAll(/<option value="(\d+)"[^>]*>([^<]*)<\/option>/g)) {
      const option = parseLocationOption(value, decodeEntities(text));
      if (option) organizations.push(option);
    }
  }
  const tableStart = html.indexOf('class="datatable');
  const tableEnd = html.indexOf('</table>', tableStart);
  const members: OrganizationMember[] = [];
  if (tableStart >= 0 && tableEnd >= 0) {
    const table = new DOMParser().parseFromString(`<div ${html.slice(tableStart, tableEnd)}</table>`, 'text/html');
    for (const link of table.querySelectorAll<HTMLAnchorElement>('table tr a[href^="/profile/"]')) {
      const handle = link.textContent.trim();
      const rating = Number(link.closest('tr')?.lastElementChild?.textContent.trim());
      if (handle) members.push({ handle, rating: Number.isFinite(rating) ? rating : 0 });
    }
  }
  const pagination = html.slice(html.indexOf('class="pagination"'));
  const pages = [...pagination.matchAll(/pageIndex="(\d+)"/g)].map(([, n]) => Number(n));
  return { members, pageCount: Math.max(1, ...pages), organizations };
}

/** The organization a profile names, from its `/ratings/organization/<id>` link; null when it names none. */
export function organizationOfProfile(html: string): string | null {
  return /href="\/ratings\/organization\/(\d+)"/.exec(html)?.[1] ?? null;
}
