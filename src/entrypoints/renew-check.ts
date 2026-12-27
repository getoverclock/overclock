import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { renewSiteCheck } from '@/platforms/codeforces/renew-site-check';

/** Runs in the page's own JavaScript world, each time the submit box has sent the answer of the site's check. */
export default defineUnlistedScript(() => {
  renewSiteCheck();
});
