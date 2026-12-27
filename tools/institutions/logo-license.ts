const FREE_LICENSE =
  /^(?:public domain|pd(?:[- ][\w-]+)?|cc0(?: 1\.0)?|cc[- ]by(?:[- ]sa)?(?:[- ]\d\.\d)?(?:[- ][a-z]{2,3})?)$/iu;

/**
 * The author of a Wikimedia file as people read it, from the text of its description page: that text repeats "Unknown
 * author", names the drawing tool, and keeps the marks of wiki links. Null when nothing is left.
 */
export function authorName(text: string): string | null {
  const plain = text
    .replace(/This W3C-unspecified vector image was created with \w+ ?\.?/gu, '')
    .replace(/(?:\b[a-z]{2}:)?\bUser:/gu, '')
    .replace(/\( ?talk ?\)|\[\d+\]|\u200b/gu, '')
    .replace(/(\bunknown author)(?:\s+unknown author)+/giu, '$1');
  const named = plain.replace(/\s*\bunknown author\s*$/iu, '');
  // A name before the last "Unknown author" says it already ("Anonymous"); a label ("Original:") needs the words.
  return (
    (/[^\s:]\s*$/u.test(named) ? named : plain)
      .replace(/\s+/gu, ' ')
      .replace(/ ([,.;)])/gu, '$1')
      .replace(/^[\s,，;]+|[\s,，;]+$/gu, '') || null
  );
}

/** True for the licenses the store build may ship: public domain, CC0, CC BY and CC BY-SA of any version. */
export function isFreeLicense(license: string | null): boolean {
  return license !== null && FREE_LICENSE.test(license.trim());
}
