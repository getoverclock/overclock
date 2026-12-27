import { photoBeside, showAccountPhotos, showKnownPhoto } from './person-photo';

const SMALL = 'https://userpic.codeforces.org/1/avatar/a.jpg';
const SHARP = 'https://userpic.codeforces.org/1/title/a.jpg';

const load = (images: HTMLImageElement[], address: string): void => {
  images.find(({ src }) => src === address)?.dispatchEvent(new Event('load'));
};

function madeImages(run: () => void): HTMLImageElement[] {
  const made: HTMLImageElement[] = [];
  const create = document.createElement.bind(document);
  const spy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    const node = create(tag);
    if (node instanceof HTMLImageElement) made.push(node);
    return node;
  });
  run();
  spy.mockRestore();
  return made;
}

describe('photoBeside', () => {
  const row = (handle: string, src: string): string =>
    `<li><span><img src="${src}"><img src="/flags/in.svg"></span><div><a href="/profile/${handle}" title="Expert">${handle}</a></div></li>`;

  it('takes the photo of the same row, never the one of another person', () => {
    document.body.innerHTML = `<ul>${row('ann', 'data:image/webp;base64,AA')}${row('bob', '/flags/x.svg')}</ul>`;
    const [ann, bob] = [...document.querySelectorAll('a')];
    expect(ann && photoBeside(ann, 'Ann')).toBe('data:image/webp;base64,AA');
    expect(bob && photoBeside(bob, 'bob')).toBeNull();
  });

  it.each([
    'https://codeforces.com/userpic.codeforces.org/1/avatar/a.jpg',
    'https://userpic.codeforces.org/1/avatar/a.jpg',
  ])('knows a photo of Codeforces at %s', (address) => {
    document.body.innerHTML = row('ann', address);
    expect(photoBeside(document.querySelector('a')!, 'ann')).toBe(address);
  });

  it('takes no picture that says there is no photo', () => {
    document.body.innerHTML = row('ann', 'https://codeforces.com/userpic.codeforces.org/no-avatar.jpg');
    expect(photoBeside(document.querySelector('a')!, 'ann')).toBeNull();
  });
});

describe('the photo of a user card', () => {
  it('shows the one at hand, then the sharp one, and a late small one never takes its place', () => {
    const avatar = document.createElement('span');
    const images = madeImages(() => {
      showKnownPhoto(avatar, 'data:image/webp;base64,AA');
      showAccountPhotos(avatar, { handle: 'ann', avatar: SMALL, titlePhoto: SHARP });
    });
    const shown = (): string | undefined => avatar.querySelector('img')?.src;
    load(images, 'data:image/webp;base64,AA');
    expect(shown()).toBe('data:image/webp;base64,AA');
    load(images, SHARP);
    expect(shown()).toBe(SHARP);
    load(images, SMALL);
    expect(shown()).toBe(SHARP);
  });

  it('keeps the letter for a person without a photo', () => {
    const avatar = document.createElement('span');
    const images = madeImages(() => {
      showAccountPhotos(avatar, { handle: 'ann', avatar: 'https://userpic.codeforces.org/no-avatar.jpg' });
    });
    expect(images).toHaveLength(0);
  });
});
