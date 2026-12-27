import { describe, expect, it } from 'vitest';

import { userInfoBatches } from '@/platforms/codeforces/api/queries';

import { labFriends, userInfoAddresses, withFriendRows } from './derived-friends';

const PAGE = `<table><tbody><tr><td>aside</td></tr></tbody></table>
<table><tbody>
<tr><td>1</td><td><a href="/profile/ada">ada</a></td><td><img class="removeFriend friendStar"/></td></tr>
</tbody></table><div id="footer"></div>`;

describe('the derived friends pages', () => {
  it('replace the rows of the friends table only', () => {
    const page = withFriendRows(PAGE, labFriends(12));
    expect(page).not.toContain('ada');
    expect(page).toContain('<td>aside</td>');
    expect(page).toContain('</tbody></table><div id="footer">');
    expect(page.match(/class="removeFriend friendStar"/g)).toHaveLength(12);
    expect(() => withFriendRows('<table><tbody></tbody></table>', [])).toThrow('no friends table');
  });

  it('name nobody twice', () => {
    expect(new Set(labFriends(500).map(({ handle }) => handle)).size).toBe(500);
  });

  it('save the answers under the batches that the extension asks for', () => {
    const handles = labFriends(500).map(({ handle }) => handle);
    expect(userInfoAddresses(handles).map((address) => address.handles)).toEqual(userInfoBatches(handles));
  });
});
