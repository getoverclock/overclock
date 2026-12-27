import type { SkinAdapter } from './adapter';

interface MovedNode {
  readonly node: Element;
  readonly parent: Element;
  readonly next: Node | null;
}

const movedNodes = new WeakMap<HTMLElement, MovedNode[]>();
const parentNames = new WeakMap<HTMLElement, HTMLElement>();

/** Reply lists from this depth on are drawn flat (kit/comment.css), so their comments name the comment they answer. */
const FLAT_REPLY_DEPTH = 4;

function replyDepth(table: Element): number {
  let depth = 0;
  for (
    let list = table.closest('ul.comment-children');
    list;
    list = list.parentElement?.closest('ul.comment-children') ?? null
  ) {
    depth += 1;
  }
  return depth;
}

function parentHandle(table: Element): Element | null {
  const parentId = table.getAttribute('commentParentId');
  if (!parentId || parentId === '-1') return null;
  const parent = document.querySelector(`.shown-comment > table.comment-table[commentId="${CSS.escape(parentId)}"]`);
  return parent?.querySelector('td.right > .info > a.rated-user, td.left .avatar a.rated-user') ?? null;
}

function moveInto(target: Element, node: Element | null, moved: MovedNode[]): void {
  if (!node?.parentElement) return;
  moved.push({ node, parent: node.parentElement, next: node.nextSibling });
  target.prepend(node);
}

/**
 * Puts a Codeforces comment into the design's order: the handle leads the head line (it sits under the avatar in
 * the left column), and the vote joins Reply in the foot (it floats in the head through an inline absolute position).
 * Nodes are moved, never cloned, so Codeforces' vote and favourite handlers keep working.
 */
export const commentLayout: SkinAdapter = {
  name: 'comment-layout',
  selector: 'table.comment-table',
  reason:
    'The handle and the vote sit in other table cells than the design puts them, and the vote holder is placed by an inline absolute position.',
  looks: 'skinned',
  when: 'parsed',
  adapt(element) {
    if (movedNodes.has(element)) return;
    const head = element.querySelector(':scope > tbody > tr > td.right > div.info:not(.reply)');
    if (!head) return;
    const moved: MovedNode[] = [];
    const foot = element.querySelector(':scope > tbody > tr > td.right > div.info.reply');
    if (foot) moveInto(foot, element.querySelector('.commentVoteFrameHolder'), moved);
    const handle = element.querySelector(':scope > tbody > tr > td.left .avatar a.rated-user');
    moveInto(head, handle, moved);
    movedNodes.set(element, moved);
    const answered = replyDepth(element) >= FLAT_REPLY_DEPTH ? parentHandle(element) : null;
    if (handle && answered?.textContent) {
      const name = document.createElement('span');
      name.className = 'oc-comment__to';
      name.textContent = answered.textContent;
      name.title = `In reply to ${answered.textContent}`;
      handle.after(name);
      parentNames.set(element, name);
    }
  },
  revert(element) {
    const moved = movedNodes.get(element);
    if (!moved) return;
    movedNodes.delete(element);
    parentNames.get(element)?.remove();
    parentNames.delete(element);
    for (const { node, parent, next } of moved.reverse()) {
      parent.insertBefore(node, next?.parentNode === parent ? next : null);
    }
  },
};
