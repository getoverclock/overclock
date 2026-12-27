import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

/** Play triangle, for running the samples. */
export const playIcon = (): SVGSVGElement => lineIcon(['M7 4.5v15l12-7.5z']);
/** Check mark, for passed tests and accepted submissions. */
export const checkIcon = (): SVGSVGElement => lineIcon(['M20 6 9 17l-5-5']);
/** Cross, for failures and closing. */
export const crossIcon = (): SVGSVGElement => lineIcon(['M18 6 6 18', 'M6 6l12 12']);
/** Document, for loading a source file. */
export const fileIcon = (): SVGSVGElement =>
  lineIcon(['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z', 'M14 2v6h6']);
/** Two squares, for copying. */
export const copyIcon = (): SVGSVGElement => lineIcon(['M8 8h12v12H8z', 'M4 16V4h12']);
/** Arrow head pointing left or right. */
export const chevronIcon = (direction: 'left' | 'right'): SVGSVGElement =>
  lineIcon([direction === 'left' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6']);
/** A circle drawn in one open stroke, for Zen mode. */
export const zenIcon = (): SVGSVGElement => lineIcon(['M20.5 12a8.5 8.5 0 1 1-5.6-8']);
/** Two corners pointing out, for opening the editor over the submit strip. */
export const expandIcon = (): SVGSVGElement => lineIcon(['M15 3h6v6', 'M9 21H3v-6', 'm21 3-7 7', 'm3 21 7-7']);
/** Pencil, for the private note. */
export const penIcon = (): SVGSVGElement => lineIcon(['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z']);
