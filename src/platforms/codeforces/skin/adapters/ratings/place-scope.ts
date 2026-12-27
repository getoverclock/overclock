/** The place whose people a ratings page lists, read from its address alone. */
export type PlaceScope =
  | { readonly kind: 'world'; readonly anyTime: boolean }
  | { readonly kind: 'friends' }
  | { readonly kind: 'country'; readonly country: string }
  | { readonly kind: 'city'; readonly country: string; readonly city: string }
  | { readonly kind: 'organization'; readonly id: string };

function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** The place at `path`; null for an address that is not a ratings list. */
export function placeScope(path: string): PlaceScope | null {
  const [section, ...parts] = path.split('/').filter(Boolean).map(decoded);
  if (section !== 'ratings') return null;
  const after = (name: string): string => parts[parts.indexOf(name) + 1] ?? '';
  if (parts.includes('organization')) return { kind: 'organization', id: after('organization') };
  if (parts.includes('country')) {
    const country = after('country');
    return parts.includes('city') ? { kind: 'city', country, city: after('city') } : { kind: 'country', country };
  }
  if (parts.includes('friends')) return { kind: 'friends' };
  return { kind: 'world', anyTime: parts.includes('all') };
}

export const countryPath = (country: string): string => `/ratings/country/${encodeURIComponent(country)}`;
export const cityPath = (country: string, city: string): string =>
  `${countryPath(country)}/city/${encodeURIComponent(city)}`;
export const organizationPath = (id: string): string => `/ratings/organization/${id}`;
