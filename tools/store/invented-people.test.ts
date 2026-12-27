import { withoutMail } from './invented-people';

/** The way Cloudflare writes an address: the first byte is the key, and every other byte is a letter XOR the key. */
const encoded = (mail: string, key = 0x2a): string =>
  [key, ...Array.from(mail, (letter) => letter.charCodeAt(0) ^ key)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

describe('withoutMail', () => {
  const REAL = encoded('somebody@example.org');

  it.each([
    [
      'a link',
      `<a href="/cdn-cgi/l/email-protection" class="__cf_email__" data-cfemail="${REAL}">[email&#160;protected]</a>`,
    ],
    ['a span', `<span class="__cf_email__" data-cfemail="${REAL}">[email&#160;protected]</span>`],
    ['the address of a link', `<a href="/cdn-cgi/l/email-protection#${REAL}">Write</a>`],
    ['plain text', '<li>somebody@example.org</li>'],
  ])('replaces the address in %s', (_, html) => {
    const page = withoutMail(html);
    expect(page).toContain('copper_heron@example.com');
    expect(page).not.toContain(REAL);
    expect(page).not.toContain('somebody');
    expect(page).not.toContain('cfemail');
  });

  it('leaves the rest of a page alone', () => {
    const page = '<script src="/npm/mathjax@2.7.1/x.js"></script><style>@media print { a { color: red } }</style>';
    expect(withoutMail(page)).toBe(page);
  });
});
