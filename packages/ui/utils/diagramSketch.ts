/**
 * A host's hand-drawn look for rendered diagrams (plan review registers one: `packages/editor/planSketch.ts`).
 *
 * The engines lay a diagram out as before; a registered sketch then redraws the svg in place (rough strokes, a
 * hand-written font, its own colours) after the sanitizer, keeping every element the finders read, so part comments
 * work as they did. Until a host registers, nothing changes: code review, annotate and the Inbox draw as before.
 *
 * The sketch may also name the font labels are laid out in (`font`, already loaded by its loader), so the engines
 * size each node for the words as they will be drawn, and rewrite a source before it is laid out (`prepare`, e.g.
 * to reserve room for an icon).
 */
import type { DiagramKind } from '@plannotator/core/diagram-anchor';

export interface DiagramSketchContext {
  kind: DiagramKind;
  /** The source as written (before `prepare`). */
  source: string;
  dark: boolean;
  /** Room the drawing has across at its own size (svg units are px at scale 1), when the host knows it: the inline
   * diagram passes its box's width less the fit's air; the full-size popout passes nothing. */
  width?: number;
}

export interface DiagramSketch {
  /** The font family labels are laid out and drawn in; loaded before the loader resolves. */
  font?: string;
  /** The source the engine lays out; the written source when absent. */
  prepare?(source: string, kind: DiagramKind): string;
  /** Redraws the rendered svg in place; a throw leaves the engine's drawing. */
  sketch(svg: SVGSVGElement, context: DiagramSketchContext): void;
}

export type DiagramSketchLoader = () => Promise<DiagramSketch>;

let loader: DiagramSketchLoader | null = null;
let pending: Promise<DiagramSketch> | null = null;
let loaded: DiagramSketch | null = null;

/** Register (or, with null, remove) the host's sketch. */
export function setDiagramSketch(next: DiagramSketchLoader | null): void {
  loader = next;
  pending = null;
  loaded = null;
}

/** Whether a host registered a sketch. */
export function diagramSketchOn(): boolean {
  return loader !== null;
}

/** The host's sketch; a failed load is dropped so the next call tries again. */
export function loadDiagramSketch(): Promise<DiagramSketch> {
  if (loader === null) return Promise.reject(new Error('No diagram sketch is registered.'));
  if (pending === null) {
    const attempt = loader().then(
      (sketch) => {
        loaded = sketch;
        return sketch;
      },
      (error: unknown) => {
        if (pending === attempt) pending = null;
        throw error;
      },
    );
    pending = attempt;
  }
  return pending;
}

/** The loaded sketch's label font, read by the engines when they measure words; undefined without one. */
export function diagramSketchFont(): string | undefined {
  return loader !== null ? loaded?.font : undefined;
}
