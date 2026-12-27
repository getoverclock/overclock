import { describe, expect, it } from 'vitest';

import { siteLabel, videoTime, withReadableLinks, youTubeVideo } from './web-links';

const ID = 'dQw4w9WgXcQ';

describe('youTubeVideo', () => {
  it.each([
    [`https://www.youtube.com/watch?v=${ID}`, 0],
    [`https://www.youtube.com/watch?list=PL1&v=${ID}&t=90s`, 90],
    [`https://m.youtube.com/watch?v=${ID}&t=1h2m3s`, 3723],
    [`https://youtu.be/${ID}?t=75`, 75],
    [`https://youtu.be/${ID}?si=abc`, 0],
    [`https://www.youtube.com/shorts/${ID}`, 0],
    [`https://www.youtube.com/live/${ID}?start=12`, 12],
    [`https://www.youtube.com/watch?v=${ID}#t=2m`, 120],
    [`https://www.youtube.com/watch?v=${ID}&t=soon`, 0],
  ])('reads %s', (href, start) => {
    expect(youTubeVideo(href)).toEqual({ id: ID, start });
  });

  it.each([
    'https://www.youtube.com/@channel',
    'https://www.youtube.com/playlist?list=PL1',
    `https://www.youtube.com/watch?v=${ID}"onload=x`,
    `https://www.youtube.com/watch?v=${ID}%22`,
    'https://youtu.be/short',
    `https://youtube.com.evil.example/watch?v=${ID}`,
    `https://evil.example/youtu.be/${ID}`,
    `javascript:youtu.be/${ID}`,
    'not an address',
  ])('refuses %s', (href) => {
    expect(youTubeVideo(href)).toBeNull();
  });
});

describe('labels', () => {
  it('writes a start time as a player does', () => {
    expect([0, 9, 90, 3723].map(videoTime)).toEqual(['0:00', '0:09', '1:30', '1:02:03']);
  });

  it('names the real host and the readable end of the address', () => {
    expect(siteLabel('https://www.cp-algorithms.com/graph/dijkstra.html?x=1')).toEqual({
      site: 'cp-algorithms.com',
      page: 'dijkstra.html',
    });
    expect(siteLabel('https://google.com@evil.example/')).toEqual({ site: 'evil.example', page: '' });
    expect(siteLabel('https://a.example/%E2%80%AEgpj.exe').page).toBe('gpj.exe');
    expect(siteLabel('https://a.example/100%').page).toBe('100%');
    expect(siteLabel(`https://a.example/${'x'.repeat(500)}`).page).toHaveLength(81);
  });

  it('puts short names in the one line under the problem title', () => {
    expect(withReadableLinks(`See https://youtu.be/${ID}?t=90 and https://a.example/b/c`)).toBe(
      'See YouTube video from 1:30 and a.example/c',
    );
  });
});
