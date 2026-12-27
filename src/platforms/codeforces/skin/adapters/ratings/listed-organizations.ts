import type { LocationOption } from '@/platforms/codeforces/ratings/location-options';
import type { OrganizationEntry } from '@/platforms/codeforces/ratings/organizations';

/** The organizations that the page itself lists, counted, and every option as Codeforces wrote it. */
export interface ListedOrganizations {
  readonly entries: readonly OrganizationEntry[];
  readonly options: readonly LocationOption[];
}

const listed = Promise.withResolvers<ListedOrganizations>();

/** Called when the picker has read the list, which it does in idle time. */
export const tellListedOrganizations = listed.resolve;

/** Never settles on a page without that list, such as the friends rating. */
export const listedOrganizations: Promise<ListedOrganizations> = listed.promise;
