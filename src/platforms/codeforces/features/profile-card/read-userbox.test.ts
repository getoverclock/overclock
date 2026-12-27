import { bitmapIcons } from '@/platforms/codeforces/skin/adapters/bitmap-icons';

import { readUserbox } from './read-userbox';

const ICONS = '//codeforces.com/codeforces.org/s/99633/images/icons';

const OWN_PROFILE = `
<div class="userbox">
  <div class="title-photo"><div><div><div><img src="https://userpic.codeforces.org/1750431/title/32f2165b57ac602f.jpg"></div></div>
    <div class="smaller"><a id="change-title-photo" href="javascript:void(0)">Change photo</a></div></div></div>
  <div class="info">
    <div class="main-info">
      <div class="user-rank"><span class="user-cyan">Specialist </span></div>
      <h1><a href="/profile/me" class="rated-user user-cyan">me</a></h1>
      <div><div>Full Name, <a href="/ratings/country/India/city/Pune">Pune</a>, <a href="/ratings/country/India">India</a></div>
        <div>From <a href="/ratings/organization/6008">Some Institute</a></div></div>
    </div>
    <ul>
      <li><img src="${ICONS}/rating-24x24.png"> Contest rating: <span class="user-cyan">1424</span>
        <span class="smaller"> (max. <span class="user-cyan">specialist, </span> <span class="user-cyan">1527</span>)</span></li>
      <li><img src="${ICONS}/star_blue_24.png"> Contribution: <span>0</span></li>
      <li><img src="${ICONS}/star_yellow_24.png"> Friend of: 252 users</li>
      <li><a href="/friends"><img src="${ICONS}/star_yellow_24.png"></a> <a href="/friends">My friends</a></li>
      <li><a href="/settings/general"><img src="${ICONS}/settings.png"></a> <a href="/settings/general">Change settings</a></li>
      <li><img src="${ICONS}/mail.png"> me@example.com</li>
      <li> Last visit: <span>online now</span></li>
      <li> Registered: <span class="format-humantime" title="20.05.2003 00:00 UTC+5.5">6 years ago</span></li>
      <li><a href="/blog/me"><img src="${ICONS}/blog.png"></a> <a href="/blog/me">Blog entries (0)</a>, <a href="/comments/with/me">comments</a></li>
      <li><a href="/blog/entry/new/245316"><img src="new_topic.png"></a> <a href="/blog/entry/new/245316">Write new entry</a></li>
      <li><a href="/usertalk"><img src="mail_generic.png"></a> <a href="/usertalk">View my talks</a></li>
    </ul>
  </div>
</div>`;

const OTHER_PROFILE = `
<div class="userbox">
  <div class="title-photo"><div><div><div><img src="https://userpic.codeforces.org/422/title/50a270ed4a722867.jpg"></div>
    <div class="badge"><img src="badge-crowdfunding-2015.png" title="Badge of honor"></div></div></div></div>
  <div class="info">
    <div class="main-info main-info-has-badge">
      <div class="user-rank"><span class="user-legendary">Legendary Grandmaster </span></div>
      <h1><a href="/profile/tourist" class="rated-user user-legendary">tourist</a>
        <img class="removeFriend friendStar" src="${ICONS}/star_yellow_24.png"></h1>
      <div><div>Gennady Korotkevich</div></div>
    </div>
    <ul>
      <li><img src="${ICONS}/rating-24x24.png"> Contest rating: <span class="user-legendary">3408</span>
        <span class="smaller"> (max. <span class="user-4000">tourist, </span> <span class="user-4000">4009</span>)</span></li>
      <li><img src="${ICONS}/star_blue_24.png"> Contribution: <span>+110</span></li>
      <li><img src="${ICONS}/star_yellow_24.png"> Friend of: 92291 users</li>
      <li> Last visit: <span class="format-humantime" title="19.05.2003 00:00 UTC+5.5">10 hours ago</span></li>
      <li> Registered: <span class="format-humantime" title="12.05.2003 00:00 UTC+5.5">17 years ago</span></li>
      <li><a href="/blog/tourist"><img src="${ICONS}/blog.png"></a> <a href="/blog/tourist">Blog entries (43)</a>, <a href="/comments/with/tourist">comments</a></li>
      <li><a href="/usertalk/with/tourist"><img src="mail_generic.png"></a> <a href="/usertalk/with/tourist">Talks</a> | <a href="/usertalk?other=tourist">Send message</a></li>
    </ul>
  </div>
</div>`;

const LOW_PROFILE = `
<div class="userbox">
  <div class="title-photo"><div><div><div><img src="https://userpic.codeforces.org/3500549/title/6cdff58c32a16e92.jpg"></div></div></div></div>
  <div class="info">
    <div class="main-info">
      <div class="user-rank"><span class="user-gray">Newbie </span></div>
      <h1><a href="/profile/Ne_Zha" class="rated-user user-gray">Ne_Zha</a>
        <img class="addFriend friendStar" src="${ICONS}/star_gray_24.png"></h1>
      <div><div><a href="/ratings/country/Bangladesh/city/Dhaka">Dhaka</a>, <a href="/ratings/country/Bangladesh">Bangladesh</a></div></div>
    </div>
    <ul>
      <li><img src="${ICONS}/rating-24x24.png"> Contest rating: <span style="font-weight:bold;" class="user-gray">865</span>
        <span class="smaller"> (max. <span style="font-weight:bold;" class="user-gray">newbie, </span> <span style="font-weight:bold;" class="user-gray">908</span>)</span></li>
      <li><img src="${ICONS}/star_blue_24.png"> Contribution: <span>-28</span></li>
      <li><img src="${ICONS}/star_yellow_24.png"> Friend of: 5 users</li>
      <li> Last visit: <span class="format-humantime" title="Nov/19/2026 23:51">4 weeks ago</span></li>
      <li> Registered: <span class="format-humantime" title="Sep/23/2023 21:52">3 years ago</span></li>
      <li><a href="/blog/Ne_Zha"><img src="${ICONS}/blog.png"></a> <a href="/blog/Ne_Zha">Blog entries (1)</a>, <a href="/comments/with/Ne_Zha">comments</a></li>
    </ul>
  </div>
</div>`;

const UNRATED_PROFILE = `
<div class="userbox">
  <div class="info">
    <div class="main-info">
      <div class="user-rank"><span class="user-black">Unrated </span></div>
      <h1><a href="/profile/fresh" class="rated-user user-black">fresh</a></h1>
    </div>
    <ul>
      <li><img src="${ICONS}/star_blue_24.png"> Contribution: <span>0</span></li>
      <li> Last visit: <span class="format-humantime" title="Dec/19/2026 10:00">1 day ago</span></li>
      <li> Registered: <span class="format-humantime" title="Dec/01/2026 10:00">3 weeks ago</span></li>
    </ul>
  </div>
</div>`;

function parse(markup: string): Element {
  const host = document.createElement('div');
  host.innerHTML = markup;
  const box = host.querySelector('.userbox');
  if (!box) throw new Error('fixture has no user box');
  return box;
}

describe('readUserbox', () => {
  it('reads the signed-in user profile, including the owner-only rows', () => {
    const facts = readUserbox(parse(OWN_PROFILE));
    expect(facts.isOwn).toBe(true);
    expect(facts.rankTitle).toBe('Specialist');
    expect(facts.rankClass).toBe('user-cyan');
    expect(facts.rating).toEqual({ text: '1424', rankClass: 'user-cyan' });
    expect(facts.maxRating).toEqual({ text: '1527', rankClass: 'user-cyan' });
    expect(facts.maxRankTitle).toBe('specialist');
    expect(facts.contribution).toBe(0);
    expect(facts.followers).toBe(252);
    expect(facts.email).toBe('me@example.com');
    expect(facts.lastVisit).toEqual({ text: 'online now', exact: '', online: true });
    expect(facts.registered).toEqual({ text: '6 years ago', exact: '20.05.2003 00:00 UTC+5.5' });
    expect(facts.blogEntries).toBe(0);
    expect(facts.infoLines).toHaveLength(2);
    expect(facts.links).toEqual({
      blog: '/blog/me',
      comments: '/comments/with/me',
      talks: '/usertalk',
      writeEntry: '/blog/entry/new/245316',
      friends: '/friends',
      settings: '/settings/general',
    });
  });

  it('knows the own profile by the header too, when it offers no change of the photo', () => {
    const profile = OWN_PROFILE.replace('id="change-title-photo"', '');
    const header = (handle: string): string =>
      `<div class="lang-chooser"><a href="/profile/${handle}">${handle}</a></div>`;
    const isOwn = (html: string): boolean => {
      document.body.innerHTML = html;
      return readUserbox(document.querySelector('.userbox')!).isOwn;
    };
    expect(isOwn(header('Me') + profile)).toBe(true);
    expect(isOwn(header('someone') + profile)).toBe(false);
    expect(isOwn(profile)).toBe(false);
  });

  it('reads another user profile with badges, a follow star and a positive contribution', () => {
    const facts = readUserbox(parse(OTHER_PROFILE));
    expect(facts.isOwn).toBe(false);
    expect(facts.photo).toContain('/422/title/');
    expect(facts.badges).toHaveLength(1);
    expect(facts.contribution).toBe(110);
    expect(facts.followers).toBe(92291);
    expect(facts.maxRating).toEqual({ text: '4009', rankClass: 'user-4000' });
    expect(facts.lastVisit?.online).toBe(false);
    expect(facts.blogEntries).toBe(43);
    expect(facts.links.sendMessage).toBe('/usertalk?other=tourist');
    expect(facts.links.talks).toBe('/usertalk/with/tourist');
    expect(facts.email).toBeNull();
  });

  it.each([
    ['own', OWN_PROFILE, { text: '1424', rankClass: 'user-cyan' }, { text: '1527', rankClass: 'user-cyan' }, 0],
    [
      'top rated',
      OTHER_PROFILE,
      { text: '3408', rankClass: 'user-legendary' },
      { text: '4009', rankClass: 'user-4000' },
      110,
    ],
    ['low rated', LOW_PROFILE, { text: '865', rankClass: 'user-gray' }, { text: '908', rankClass: 'user-gray' }, -28],
  ])(
    'reads the %s rating after the bitmap icon adapter put line icons in the box',
    (_, markup, rating, max, contribution) => {
      const box = parse(markup);
      document.body.append(box);
      for (const image of box.querySelectorAll('img')) bitmapIcons.adapt(image);
      expect(box.querySelectorAll('.info li > .oc-ico').length).toBeGreaterThan(0);
      const facts = readUserbox(box);
      expect(facts.rating).toEqual(rating);
      expect(facts.maxRating).toEqual(max);
      expect(facts.contribution).toBe(contribution);
      expect(facts.lastVisit?.text).toBeTruthy();
      expect(facts.registered?.text).toBeTruthy();
      box.remove();
    },
  );

  it('keeps the lines it does not know, and only those', () => {
    expect(readUserbox(parse(OWN_PROFILE)).otherLines).toEqual([]);
    const added = OWN_PROFILE.replace(
      '<li> Last visit',
      '<li><a href="/submissions/me"><img src="x.png"></a> <a href="/submissions/me">Submissions</a></li><li><img src="${ICONS}/new.png"> Streak: <b>12</b></li><li> Last visit',
    );
    const facts = readUserbox(parse(added));
    expect(facts.otherLines).toEqual([
      { text: 'Submissions', href: '/submissions/me' },
      { text: 'Streak: 12', href: null },
    ]);
    expect(facts.lastVisit?.text).toBe('online now');
  });

  it('reads an unrated user as having no rating', () => {
    const box = parse(UNRATED_PROFILE);
    for (const image of box.querySelectorAll('img')) bitmapIcons.adapt(image);
    const facts = readUserbox(box);
    expect(facts.rating).toBeNull();
    expect(facts.maxRating).toBeNull();
    expect(facts.contribution).toBe(0);
    expect(facts.registered?.text).toBe('3 weeks ago');
  });
});
