import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

const SKIN = join(import.meta.dirname, '..');

/** The value `property` has in the last rule of `file` whose selector list holds `selector`. */
function declared(file: string, selector: string, property: string): string | undefined {
  let value: string | undefined;
  postcss.parse(readFileSync(join(SKIN, file), 'utf8')).walkRules((rule) => {
    if (rule.parent?.type === 'atrule' || !rule.selectors.includes(selector)) return;
    rule.each((node) => {
      if (node.type === 'decl' && node.prop === property) value = node.value;
    });
  });
  return value;
}

const talkToken = (name: string): string | undefined =>
  declared('systems/_defaults-community-talks.css', ':--oc-root', name);

describe('the reading pages keep the polish standard (D126)', () => {
  it('recent actions shows a comment in the font of the comment thread', () => {
    const thread = declared('kit/comment.css', ':--oc-comment-content', 'font');
    expect(thread).toBe('var(--oc-comment-font)');
    expect(declared('kit/recent-actions.css', ':--oc-recent-actions-comment-body', 'font')).toBe(thread);
    expect(declared('systems/_defaults.css', ':--oc-root', '--oc-comment-font')).toMatch(/^400 14px\/22px/);
  });

  it('recent actions ends an entry on its last line, so the space above and under it is even', () => {
    expect(
      declared('kit/recent-actions.css', ':--oc-recent-actions-comment-body > p:last-child', 'margin-bottom'),
    ).toBe('0');
  });

  it('a talk row has room for a picture (D272), and its Reply is a 24 px control with a 16 px icon', () => {
    expect(talkToken('--oc-talk-row-height')).toBe('64px');
    expect(talkToken('--oc-talk-picture-size')).toBe('40px');
    expect(talkToken('--oc-talk-reply-icon-size')).toBe('16px');
    expect(declared('kit/talk.css', ':--oc-talk-reply', 'height')).toBe('var(--oc-size-sm)');
    expect(declared('kit/talk.css', ':--oc-talk-reply', 'font')).toBe('var(--oc-text-ui)');
  });

  it('the API text adds nothing to the gap under the page head', () => {
    expect(declared('kit/api.css', ':--oc-api-doc', 'margin-top')).toBe('0');
    expect(declared('kit/api.css', ':--oc-api-page-title:first-child', 'margin-top')).toBe('0');
  });

  it('a vote count has one width up to four characters, so the arrow after it stays in place', () => {
    expect(declared('kit/comment.css', ':--oc-comment-rating', 'min-width')).toBe('var(--oc-space-8)');
    expect(declared('kit/comment.css', ':--oc-comment-rating', 'padding')).toBe('0');
  });

  it('the outline title is an aside title', () => {
    expect(declared('kit/outline.css', '.oc-outline__title', 'font')).toBe('var(--oc-aside-title-font)');
  });
});
