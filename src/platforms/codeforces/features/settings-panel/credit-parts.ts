import { el } from '@/core/dom/create-element';

export const outsideLink = (text: string, href: string): HTMLElement =>
  el('a', { class: 'oc-credits__link', href, target: '_blank', rel: 'noopener noreferrer' }, text);

export const creditsBackButton = (backToSettings: () => void): HTMLElement =>
  el('button', { type: 'button', class: 'oc-button oc-button--sm', onclick: backToSettings }, 'Back to Customize');
