import { describe, expect, it } from 'vitest';

import { asGuest, withSideBoxes, withSiteNotice } from './derived-boxes';

describe('the boxes that Codeforces can add', () => {
  it('stand first in the side column', () => {
    const html = withSideBoxes('<div id="sidebar" class="x"><p>own</p></div><div id="pageContent"></div>', ['Streams']);
    expect(html).toMatch(/^<div id="sidebar" class="x"><div class="roundbox sidebox/);
    expect(html).toContain('_StreamsSidebarFrame_frame');
    expect(html).toContain('<p>own</p>');
  });

  it('bring a side column to a page that has none', () => {
    const html = withSideBoxes('<div id="pageContent"></div>', ['Lab survey']);
    expect(html.indexOf('<div id="sidebar">')).toBeLessThan(html.indexOf('<div id="pageContent"'));
  });

  it('put a notice over the page, and change the header to that of a guest', () => {
    expect(withSiteNotice('<br style="height: 3em; clear: both;"/><div>')).toContain('lab-notice');
    const guest = asGuest('<a href="/profile/x">x</a>\n | \n<a href="/abc/logout">Logout</a>');
    expect(guest).toContain('/enter');
    expect(guest).not.toContain('logout');
  });
});
