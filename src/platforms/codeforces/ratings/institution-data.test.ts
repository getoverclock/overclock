import { fakeBrowser } from 'wxt/testing/fake-browser';

import { languageIcon } from '@/platforms/codeforces/languages';
import { placeTile } from '@/platforms/codeforces/skin/adapters/ratings/place-tile';

describe('files of the package in an open page after an update', () => {
  it('keep their address, so a part of the page that is drawn again does not stop', () => {
    const draw = (): string[] => [
      languageIcon('GNU G++23')?.src ?? '',
      placeTile('a.webp').querySelector('img')?.src ?? '',
    ];
    const before = draw();
    expect(before).toEqual([
      expect.stringMatching(/^chrome-extension:\/\/[^/]+\/languages\/cplusplus\.svg$/),
      expect.stringMatching(/^chrome-extension:\/\/[^/]+\/[a-z].*a\.webp$/),
    ]);
    const { runtime } = fakeBrowser;
    Object.assign(fakeBrowser, { runtime: undefined });
    try {
      expect(draw()).toEqual(before);
    } finally {
      Object.assign(fakeBrowser, { runtime });
    }
  });
});
