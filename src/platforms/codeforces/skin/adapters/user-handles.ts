import { applyFriendState } from '@/platforms/codeforces/components/user-handle/friend-marks';
import { NATIVE_USER_HANDLE, OWN_USER_HANDLE } from '@/platforms/codeforces/components/user-handle/user-handle';

import type { SkinAdapter } from './adapter';

/**
 * Gives every handle, Codeforces' own and Overclock's, the same `data-oc-user` and `data-oc-friend` attributes and
 * the friend star, so a friend reads the same wherever a handle appears. The link node, its text, class and href stay.
 */
export const userHandles: SkinAdapter = {
  name: 'user-handles',
  selector: `${NATIVE_USER_HANDLE}, ${OWN_USER_HANDLE}`,
  reason: 'Whether a handle is a friend is data from the friend list, which a stylesheet cannot read.',
  looks: 'all',
  adapt(element) {
    applyFriendState(element);
  },
};
