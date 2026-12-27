import { startFavouriteIconController } from '@/platforms/codeforces/favourite-icon';
import { saveSettings } from '@/settings/settings';

import { bitmapIconName, bitmapIcons } from './bitmap-icons';

const STATIC = '//codeforces.org/s/99633/images';

describe('bitmap icons', () => {
  it.each([
    [`${STATIC}/icons/star_gray_16.png`, 'star'],
    [`${STATIC}/icons/star_yellow_24.png`, 'star-filled'],
    [`${STATIC}/icons/star_blue_16.png?v=2`, 'star-filled'],
    [`${STATIC}/icons/user.png`, 'user'],
    [`${STATIC}/blog/user_16x16.png`, 'user'],
    [`${STATIC}/icons/comment-12x12.png`, 'comment'],
    [`${STATIC}/blog/date_16x16.png`, 'calendar'],
    [`${STATIC}/icons/calendar.png`, 'calendar'],
    [`${STATIC}/icons/hourglass.png`, 'hourglass'],
    [`${STATIC}/icons/x-update-12x12.png`, 'pencil'],
    [`${STATIC}/actions/new_topic.png`, 'pencil'],
    [`${STATIC}/icons/rating-24x24.png`, 'chart'],
    [`${STATIC}/icons/submit-22x22.png`, 'send'],
    [`${STATIC}/images/delete.png`, 'cross'],
    [`${STATIC}/actions/add_group.png`, 'users-plus'],
    [`${STATIC}/actions/add_list.png`, 'list-plus'],
    [`${STATIC}/actions/mail_generic.png`, 'mail'],
  ])('maps %s to %s', (source, name) => {
    expect(bitmapIconName(source)).toBe(name);
  });

  it.each([
    `${STATIC}/icons/magnifier-medium.png`,
    `${STATIC}/icons/control-270.png`,
    `${STATIC}/flags-16/cn.png`,
    `${STATIC}/actions/comment-voteup-blue.png`,
    `${STATIC}/images/indicator.gif`,
    'https://example.com/picture.png',
  ])('leaves %s alone', (source) => {
    expect(bitmapIconName(source)).toBeUndefined();
  });

  it('draws every icon at 16 px and a star that is not a control as a 12 px rating mark', () => {
    document.body.innerHTML = `<img src="${STATIC}/icons/comment-12x12.png"><img style="width: 18px" src="${STATIC}/icons/star_yellow_16.png">`;
    const [comment, rating] = [...document.querySelectorAll('img')];
    bitmapIcons.adapt(comment!);
    bitmapIcons.adapt(rating!);
    const commentHost = comment!.nextElementSibling as HTMLElement;
    const ratingHost = rating!.nextElementSibling as HTMLElement;
    expect(commentHost.style.width).toBe('16px');
    expect(commentHost.hasAttribute('data-oc-icon-rating')).toBe(false);
    expect(ratingHost.style.width).toBe('12px');
    expect(ratingHost.hasAttribute('data-oc-icon-rating')).toBe(true);
  });

  it('makes a favourite star a keyboard button that forwards Enter to the image', () => {
    document.body.innerHTML = `<img class="toggle-favourite" title="Add to favourites" src="${STATIC}/icons/star_gray_16.png">`;
    const image = document.querySelector('img')!;
    let clicks = 0;
    image.addEventListener('click', () => clicks++);
    bitmapIcons.adapt(image);
    const host = image.nextElementSibling as HTMLElement;
    expect(host.tabIndex).toBe(0);
    expect(host.getAttribute('role')).toBe('button');
    expect(host.getAttribute('aria-label')).toBe('Add to favourites');
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(clicks).toBe(1);
  });

  it('makes the star of a talk a button and not a rating', () => {
    document.body.innerHTML = `<img class="starredUserTalk" title="Star" src="${STATIC}/icons/star_gray_24.png">`;
    const image = document.querySelector('img')!;
    bitmapIcons.adapt(image);
    const host = image.nextElementSibling as HTMLElement;
    expect(host.getAttribute('role')).toBe('button');
    expect(host.getAttribute('aria-label')).toBe('Star');
    expect(host.dataset.ocIconRating).toBeUndefined();
  });

  it('never draws the remove cross of a contest material', () => {
    document.body.innerHTML = `<img class="delete-resource-link" src="${STATIC}/icons/close-10x10.png" style="cursor: pointer">`;
    bitmapIcons.adapt(document.querySelector('img')!);
    expect(document.querySelector('.oc-ico')).toBeNull();
  });

  it('draws the icon after the image, follows a source change and restores the image on revert', () => {
    document.body.innerHTML = `<span><img class="toggle-favourite" title="Add to favourites" src="${STATIC}/icons/star_gray_16.png"></span>`;
    const image = document.querySelector('img')!;
    bitmapIcons.adapt(image);
    bitmapIcons.adapt(image);
    const host = image.nextElementSibling as HTMLElement;
    expect(document.querySelectorAll('.oc-ico')).toHaveLength(1);
    expect(host.dataset.ocIcon).toBe('star');
    expect(image.hasAttribute('data-oc-icon-replaced')).toBe(true);
    bitmapIcons.revert?.(image);
    expect(document.querySelector('.oc-ico')).toBeNull();
    expect(image.hasAttribute('data-oc-icon-replaced')).toBe(false);
  });

  it('draws favourites, and only favourites, as the bookmark the user picked', async () => {
    startFavouriteIconController();
    document.body.innerHTML = `<img class="toggle-favourite remove-favourite" src="${STATIC}/icons/star_yellow_16.png"><img class="friendStar" src="${STATIC}/icons/star_yellow_16.png">`;
    const [favourite, friend] = [...document.querySelectorAll('img')];
    bitmapIcons.adapt(favourite!);
    bitmapIcons.adapt(friend!);
    const icons = (): (string | undefined)[] =>
      [favourite, friend].map((image) => (image!.nextElementSibling as HTMLElement).dataset.ocIcon);
    expect(icons()).toEqual(['star-filled', 'star-filled']);
    await saveSettings({ favouriteIcon: 'bookmark' });
    await vi.waitFor(() => {
      expect(icons()).toEqual(['bookmark-filled', 'star-filled']);
    });
    await saveSettings({ favouriteIcon: 'star' });
    await vi.waitFor(() => {
      expect(icons()).toEqual(['star-filled', 'star-filled']);
    });
  });

  it('leaves images in statements and unknown images alone', () => {
    document.body.innerHTML = `<div class="problem-statement"><img src="${STATIC}/icons/user.png"></div><img src="${STATIC}/icons/magnifier-medium.png">`;
    for (const image of document.querySelectorAll('img')) bitmapIcons.adapt(image);
    expect(document.querySelector('.oc-ico')).toBeNull();
  });
});
