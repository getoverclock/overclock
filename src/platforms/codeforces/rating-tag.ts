/**
 * True for the tag box that holds the rating of a problem, such as `*1900`. Its title is in the language of the page,
 * so the text decides.
 */
export function isRatingTag(box: Element): boolean {
  // The title is there before the text while the page is parsed.
  return box.getAttribute('title') === 'Difficulty' || /^\*\d+$/.test(box.textContent.trim());
}

/** The rating that the sidebar of a problem page shows, or 0. */
export function pageProblemRating(): number {
  const box = [...document.querySelectorAll('#sidebar .tag-box')].find(isRatingTag);
  return Number(box?.textContent.trim().slice(1) ?? 0);
}
