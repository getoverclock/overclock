/**
 * The one drawing that the content script holds: the default mark of the full build, for a bar of 36 to 54 px. The store
 * build replaces this module with its own default (`tools/build/store-logo.ts`).
 */
export { m as DEFAULT_FULL_FORM, short as DEFAULT_SHORT_FORM } from './drawings/logo-sponsor.json';
