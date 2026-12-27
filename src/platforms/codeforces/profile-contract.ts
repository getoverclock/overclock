/**
 * Names the profile card, the rating graph and Customize profile share. Constants only and no imports, because the
 * rating graph script loads this file into the page's own world.
 */

/** Holds the age of the last rating change, such as "3 d ago"; the rating graph script fills it. */
export const HERO_LAST_CHANGE_AGE_ATTRIBUTE = 'data-oc-hero-last-change-age';

/** The page event (`page-events.ts`) that opens the card picker beside `anchor`. */
export const OPEN_CARD_STYLE_EVENT = 'oc:open-card-style';

/** The page event that opens the picker of the activity's look and colour beside `anchor`. */
export const OPEN_ACTIVITY_STYLE_EVENT = 'oc:open-activity-style';

export const CUSTOMIZE_POPOVER_ID = 'oc-pi-customize';

/** An empty holder in Customize profile that the card feature fills with a drawing; the value is the card id. */
export const CARD_THUMB_ATTRIBUTE = 'data-oc-card-thumb';

/** An empty holder that the activity section fills with a preview; the value is the id of the look. */
export const ACTIVITY_THUMB_ATTRIBUTE = 'data-oc-activity-thumb';

/** A last rating change older than this is drawn without its up or down colour. */
export const STALE_CHANGE_DAYS = 180;
