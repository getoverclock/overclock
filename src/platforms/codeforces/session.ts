/** The handle of the signed-in user, read from the header of `page`; empty when signed out. */
export function currentHandle(page: Document = document): string {
  // Skips Overclock's account menu, which adds its own profile links to the same header box.
  const links = [...page.querySelectorAll('.lang-chooser a[href^="/profile/"]')].filter((a) => !a.closest('.oc'));
  return links[links.length - 1]?.textContent.trim() ?? '';
}
