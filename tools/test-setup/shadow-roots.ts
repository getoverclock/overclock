import { fakeBrowser } from 'wxt/testing/fake-browser';

/** The fake browser throws here. As in Chrome, but a closed root stays closed, because nothing in a page can open it. */
fakeBrowser.dom.openOrClosedShadowRoot = (host) => host.shadowRoot;
