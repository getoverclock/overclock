import { captionArrow, sidebarLinkArrow } from './sidebar-arrows';

describe('sidebar arrows', () => {
  it('removes the arrow that starts a caption and puts it back on revert', () => {
    document.body.innerHTML = '<div class="caption titled">→ Pay attention\n<div class="top-links"></div></div>';
    const links = document.querySelector<HTMLElement>('.top-links')!;
    captionArrow.adapt(links);
    captionArrow.adapt(links);
    expect(links.parentElement?.firstChild?.textContent).toBe('Pay attention\n');
    captionArrow.revert?.(links);
    expect(links.parentElement?.firstChild?.textContent).toBe('→ Pay attention\n');
  });

  it('removes the arrow that ends an action link and puts it back on revert', () => {
    document.body.innerHTML = '<div id="sidebar"><a href="/contestRegistration/1">Register now »</a></div>';
    const link = document.querySelector<HTMLElement>('a')!;
    sidebarLinkArrow.adapt(link);
    sidebarLinkArrow.adapt(link);
    expect(link.textContent).toBe('Register now');
    sidebarLinkArrow.revert?.(link);
    expect(link.textContent).toBe('Register now »');
  });
});
