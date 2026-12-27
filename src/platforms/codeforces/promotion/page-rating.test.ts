import { afterEach, describe, expect, it } from 'vitest';

import { ratingOnPage } from './page-rating';

const profileOf = (handle: string): string =>
  `<div id="pageContent"><div class="userbox"><div class="info"><h1><a href="/profile/${handle}">${handle}</a></h1><ul>
  <li><img> Contest rating: <span class="user-blue">1612</span> <span class="smaller">(max. <span>expert, </span><span>1700</span>)</span></li>
  </ul></div></div></div>`;

afterEach(() => {
  document.body.replaceChildren();
});

describe('ratingOnPage', () => {
  it('reads the box beside the news', () => {
    document.body.innerHTML =
      '<div class="personal-sidebar"><ul><li><img>Rating:&nbsp;<span class="user-cyan">1424</span></li></ul></div>';
    expect(ratingOnPage('oc_ada')).toBe(1424);
  });

  it('reads the number after the icon that Overclock puts before it', () => {
    document.body.innerHTML =
      '<div class="personal-sidebar"><ul><li><img><span class="oc-ico"></span>Rating:&nbsp;<span class="user-blue">1612</span></li></ul></div>';
    expect(ratingOnPage('oc_ada')).toBe(1612);
  });

  it('reads the own profile, and never the one of another person', () => {
    document.body.innerHTML = profileOf('oc_ada');
    expect(ratingOnPage('oc_ada')).toBe(1612);
    document.body.innerHTML = profileOf('oc_ben');
    expect(ratingOnPage('oc_ada')).toBeNull();
  });

  it('gives null where the page says no rating', () => {
    expect(ratingOnPage('oc_ada')).toBeNull();
  });
});
