import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { getLeaderboardPeople, type LeaderboardPerson } from '@/platforms/codeforces/api/queries';
import { handleOfLink } from '@/platforms/codeforces/components/user-handle/user-handle';
import { loadInstitutions } from '@/platforms/codeforces/ratings/institution-data';
import { listedOrganizations } from '@/platforms/codeforces/skin/adapters/ratings/listed-organizations';
import { rememberCities } from '@/platforms/codeforces/skin/adapters/ratings/place-memory';
import { ORGANIZATION_CELL_ATTRIBUTE } from '@/platforms/codeforces/skin/adapters/ratings/ratings-name-column';

import { fillOrganizationCells, linkOrganizations } from './organization-cells';
import { startPageHint } from './page-hint';
import { fillNameCells, LEADERBOARD_HANDLE_LINKS } from './real-names';

/** The table's frame on a list with the column Organization. */
const ORGANIZATION_FRAME = `.ratingsDatatable:has(th[${ORGANIZATION_CELL_ATTRIBUTE}])`;

/**
 * Real names in the ratings leaderboard's Name column, so people find a senior or a classmate by name, and the join
 * year in the Since column of an organization's page, the highest rating in Peak and the organization on every other
 * list, all from the same answer. The columns exist only in palette looks (the ratings-name-column skin adapter);
 * Classic keeps the native table. One batch of people per page view, asked for only in a palette look. In every look
 * the table's search field says that it filters the open page only.
 */
export const ratingsNames: ContentFeature = {
  name: 'ratings-names',
  matches: (url) => url.pathname.startsWith('/ratings'),
  async start() {
    await whenDocumentReady();
    startPageHint();
    const handles = [...document.querySelectorAll<HTMLAnchorElement>(LEADERBOARD_HANDLE_LINKS)].flatMap(
      (link) => handleOfLink(link) ?? [],
    );
    if (handles.length === 0) return;
    const html = document.documentElement;
    let people: Promise<ReadonlyMap<string, LeaderboardPerson>> | null = null;
    const sync = async (): Promise<void> => {
      if (!html.hasAttribute('data-oc-ds')) return;
      people ??= getLeaderboardPeople(handles).catch(() => new Map<string, LeaderboardPerson>());
      const known = await people;
      fillNameCells(document, known);
      const organizations = document.querySelector(ORGANIZATION_FRAME);
      if (organizations) {
        const shown = fillOrganizationCells(organizations, known, await loadInstitutions());
        void listedOrganizations.then(({ entries, options }) => {
          linkOrganizations(shown, entries, options);
        });
      }
      rememberCities([...known.values()].flatMap(({ country, city }) => (country && city ? [{ country, city }] : [])));
    };
    new MutationObserver(() => void sync()).observe(html, { attributes: true, attributeFilter: ['data-oc-ds'] });
    await sync();
  },
};
