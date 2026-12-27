/** The person whose page is open, when it is not the signed-in user. */
export interface PagePerson {
  readonly handle: string;
  /** Codeforces' rank class of the handle, such as `user-cyan`; empty when the page does not show it. */
  readonly rankClass: string;
  /**
   * True on the profile, whose sections show the same stored submissions a card reads. On their other pages those can
   * be older than the rows of the page, so a card there leaves the person's own status to the rows.
   */
  readonly onProfile: boolean;
}

const PERSON_PATH = /^\/(?<page>profile|submissions|contests\/with)\/(?<handle>[\w.-]+)(?:\/|$)/;

/** Whose page `path` is; `null` on the pages of `viewer`, the signed-in user, and on pages of nobody. */
export function pagePerson(path: string, viewer: string): PagePerson | null {
  const { page, handle } = PERSON_PATH.exec(path)?.groups ?? {};
  if (!handle || handle.toLowerCase() === viewer.toLowerCase()) return null;
  const link = document.querySelector('.userbox .main-info h1 a');
  return {
    // The address takes any case, the page prints the handle as its owner writes it.
    handle: link?.textContent.trim() ?? handle,
    rankClass: [...(link?.classList ?? [])].find((name) => name.startsWith('user-')) ?? '',
    onProfile: page === 'profile',
  };
}
