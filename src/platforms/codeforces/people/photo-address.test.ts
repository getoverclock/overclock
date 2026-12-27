import { photoAddress } from './photo-address';

const PAGE = 'https://codeforces.com/profile/ada';

describe('photoAddress', () => {
  it.each([
    ['https://userpic.codeforces.org/1/title/a.jpg', 'https://codeforces.com/userpic.codeforces.org/1/title/a.jpg'],
    ['//userpic.codeforces.org/1/avatar/a.jpg', 'https://codeforces.com/userpic.codeforces.org/1/avatar/a.jpg'],
    [
      '//codeforces.com/userpic.codeforces.org/1/title/a.jpg',
      'https://codeforces.com/userpic.codeforces.org/1/title/a.jpg',
    ],
    ['https://userpic.codeforces.org/no-title.jpg', null],
    ['https://userpic.codeforces.org/no-avatar.jpg', null],
    [undefined, null],
  ])('takes %s from the host of the page', (photo, address) => {
    expect(photoAddress(photo, PAGE)).toBe(address);
  });
});
