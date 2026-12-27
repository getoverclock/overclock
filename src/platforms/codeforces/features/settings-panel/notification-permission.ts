import { browser } from 'wxt/browser';

const NOTIFICATIONS_ALLOWED_MESSAGE = 'oc-notifications-allowed';

/** Content script side: a Codeforces tab has no permissions API, so it asks the service worker. */
export async function areNotificationsAllowed(): Promise<boolean> {
  try {
    return (
      (await browser.runtime.sendMessage<{ type: string }, boolean | undefined>({
        type: NOTIFICATIONS_ALLOWED_MESSAGE,
      })) === true
    );
  } catch {
    return false;
  }
}

/** Service worker side: answers whether the user allowed notifications. */
export function answerNotificationsAllowed(): void {
  browser.runtime.onMessage.addListener(
    (message: { type?: string } | null, _sender, sendResponse: (allowed: boolean) => void) => {
      if (message?.type !== NOTIFICATIONS_ALLOWED_MESSAGE) return undefined;
      void browser.permissions.contains({ permissions: ['notifications'] }).then(sendResponse, () => {
        sendResponse(false);
      });
      return true;
    },
  );
}
