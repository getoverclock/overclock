import { fakeBrowser } from 'wxt/testing/fake-browser';

/** The fake browser has no `getKeys`, which Chrome has since version 130. */
fakeBrowser.storage.local.getKeys = async () => Object.keys(await fakeBrowser.storage.local.get(null));
