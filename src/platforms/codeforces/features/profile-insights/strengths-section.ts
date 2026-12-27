import { el } from '@/core/dom/create-element';

import { panelWidth, type ProfilePanel } from './panel-state';
import { errorMessage } from './panel-widgets';
import { contestFunnelModel } from './strengths/contest-funnel';
import type { LabContext, LabModel } from './strengths/lab-model';
import { roundTypeEdgeModel } from './strengths/round-type-edge';

/** From this panel width the two halves sit side by side; matches the container query in profile-insights.css. */
const SIDE_BY_SIDE_FROM = 900;
const COLUMN_GAP = 40;

/** One model: its name with the long note as tooltip, then its body. */
function modelBlock(model: LabModel, context: LabContext): HTMLElement {
  let nodes: Element[];
  try {
    nodes = model.render(context).filter((node) => node !== null);
  } catch (error) {
    nodes = [el('p', { class: 'oc-blocknote oc-blocknote--error' }, `This model failed: ${errorMessage(error)}`)];
  }
  const body = el('div', { class: 'oc-lab-body' }, nodes);
  const waiting = body.querySelector('.oc-lab-wait') !== null;
  const note = body.querySelector('.oc-lnote');
  note?.remove();
  return el(
    'article',
    {
      class: 'oc-lab-model',
      style: waiting ? { minHeight: `${model.loadedHeight}px` } : null,
      'aria-label': model.title,
    },
    [
      el('div', { class: 'oc-factline oc-lab-head' }, [
        el('span', { class: 'oc-lab-name', title: note?.textContent ?? null }, model.title),
      ]),
      body,
    ],
  );
}

/** "Contest strengths": the solve rate of each problem slot and the rating change by round type, side by side. */
export function strengthsSection(panel: ProfilePanel): HTMLElement {
  const width = panelWidth(panel) || 936;
  const context: LabContext = {
    handle: panel.handle,
    viewingSelf: panel.viewingSelf,
    D: panel.data,
    ui: panel.ui,
    chartWidth: width >= SIDE_BY_SIDE_FROM ? Math.round((width - COLUMN_GAP) / 2) : Math.round(width),
    render: () => {
      panel.render();
    },
  };
  return el(
    'div',
    { class: 'oc-labs oc-pi-strengths' },
    el(
      'div',
      { class: 'oc-lab-grid' },
      [contestFunnelModel, roundTypeEdgeModel].map((model) => modelBlock(model, context)),
    ),
  );
}
