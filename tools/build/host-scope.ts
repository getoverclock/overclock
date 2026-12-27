/** Every kind of list in a manifest that names pages of a site. */
interface MatchLists {
  readonly host_permissions?: readonly string[];
  readonly optional_host_permissions?: readonly string[];
  readonly content_scripts?: readonly { readonly matches?: readonly string[] }[];
  readonly web_accessible_resources?: readonly (string | { readonly matches?: readonly string[] })[];
  readonly externally_connectable?: { readonly matches?: readonly string[] };
}

/** The match patterns of a manifest that name a page outside https://codeforces.com. */
export function otherHosts(manifest: MatchLists): string[] {
  const patterns = [
    ...(manifest.host_permissions ?? []),
    ...(manifest.optional_host_permissions ?? []),
    ...(manifest.content_scripts ?? []).flatMap(({ matches }) => matches ?? []),
    ...(manifest.web_accessible_resources ?? []).flatMap((entry) =>
      typeof entry === 'string' ? [] : (entry.matches ?? []),
    ),
    ...(manifest.externally_connectable?.matches ?? []),
  ];
  return [...new Set(patterns.filter((pattern) => !pattern.startsWith('https://codeforces.com/')))];
}

/** The match patterns in a source text that name a page outside https://codeforces.com. */
export function otherHostsInSource(text: string): string[] {
  const patterns = text.match(
    /(?<=['"`])(?:<all_urls>|(?:\*|https?|wss?|file):\/\/[^\s'"`/]*\/(?:[^\s'"`]*\/)?\*)(?=['"`])/g,
  );
  return (patterns ?? []).filter((pattern) => !pattern.startsWith('https://codeforces.com/'));
}
