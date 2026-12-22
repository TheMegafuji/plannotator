import { createContext } from 'react';

/**
 * The room an inline diagram has across at its own size, in px, for a host's sketch to lay a wide drawing out in
 * (`DiagramSketchContext.width`: plan review breaks a long flowchart into rows instead of shrinking its words).
 * `null`: no limit (the popout, any host without a sketch). `0`: the box is not measured yet, so the render waits for
 * it rather than drawing twice.
 */
export const DiagramLayoutWidthContext = createContext<number | null>(null);

/** Widths step by this much, so a few pixels of scrollbar do not lay the drawing out again. */
export const LAYOUT_WIDTH_STEP_PX = 16;

/** The layout width for a box `boxWidth` wide with `air` px kept free on each side; 0 for an unmeasured box. */
export function layoutWidthFor(boxWidth: number, air: number): number {
  if (!(boxWidth > 0)) return 0;
  return Math.max(LAYOUT_WIDTH_STEP_PX, Math.floor((boxWidth - air * 2) / LAYOUT_WIDTH_STEP_PX) * LAYOUT_WIDTH_STEP_PX);
}
