import { NEW_ACCOUNTS, signedInAs } from './new-account';

const PAGE = `
<div class="lang-chooser"><a href="/profile/lab_owner">lab_owner</a></div>
<div class="avatar"><a href="/profile/lab_owner" style="position: relative;"><img src='https://pics.example/1/avatar/a.jpg'/></a>
<a href="/profile/lab_owner" title="Specialist lab_owner" class="rated-user user-cyan">lab_owner</a></div>
<ul><li><img src="/images/icons/rating-16x16.png"
 title="rating"/>Rating:&nbsp<span style="font-weight:bold;" class="user-cyan">1424</span></li><li>Contribution: 0</li></ul>
<a href="/profile/other" title="Master other" class="rated-user user-orange">other</a>`;

describe('a saved page as a new account gets it', () => {
  it('has no rating line and no picture for an account without a contest', () => {
    const page = signedInAs(PAGE, 'lab_owner', NEW_ACCOUNTS.empty);
    expect(page).not.toMatch(/lab_owner|1424|user-cyan|pics\.example/);
    expect(page).toContain('title="Unrated oc_lab_new" class="rated-user user-black">oc_lab_new<');
    expect(page).toContain('<ul><li>Contribution: 0</li></ul>');
    expect(page).toContain('title="Master other" class="rated-user user-orange">other<');
  });

  it('shows the rating of the newbie in the colour of the rank', () => {
    const page = signedInAs(PAGE, 'lab_owner', NEW_ACCOUNTS.newbie);
    expect(page).toContain('class="user-gray">372</span>');
    expect(page).toContain('title="Newbie oc_lab_new_newbie" class="rated-user user-gray"');
  });
});
