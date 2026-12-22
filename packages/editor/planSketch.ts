/**
 * Plan review's hand-drawn look for every diagram in the plan (`@plannotator/ui/utils/diagramSketch`), the look of
 * the agent's video: rough strokes from a fixed seed, Excalifont words, boxes on a solid page-coloured ground with a
 * coloured border (blue, yellow, violet, green, orange in turn; red stays the pain colour), an author's fill drawn
 * as hatching, grey arrows drawn by hand, and an icon beside a node's words when its label names one
 * (`lucide:server`, `simple-icons:redis`, planSketchIcons.ts).
 *
 * Mermaid or Pele lays the diagram out, in Excalifont; the sketch then redraws the svg in place. Each engine shape
 * stays where it was, invisible (opacity 0, so it still takes the pointer), and the drawing sits beside it with no
 * pointer events, so a comment on a node or an arrow lands as before. A `.excalidraw` drawing (planDrawing.ts) is
 * already hand-drawn: it only learns to draw itself.
 *
 * Drawing itself: every stroke has `pathLength=1` and `data-ink`, fills and words `data-paint` / `data-sketch-label`,
 * each with its start time (`--t`). The svg starts `data-plan-sketch="pending"`; planSketchMotion.ts draws it the
 * first time it enters the screen, once per diagram, and not at all under `prefers-reduced-motion`.
 */
import rough from 'roughjs';
import type { DiagramKind } from '@plannotator/core/diagram-anchor';
import type { DiagramSketch, DiagramSketchContext } from '@plannotator/ui/utils/diagramSketch';
import { ICON_ROOM, iconMarkup, readNodeIcons } from './planSketchIcons';
import { pathEnd } from './planSketchPath';
import { flowIntoRows, readableEdgeLabels } from './planSketchRows';

export const SKETCH_FONT = "Excalifont, 'Comic Sans MS', 'Segoe Print', cursive";
const SVG_NS = 'http://www.w3.org/2000/svg';

/** The video's colours (dark page) and the same hue deep enough to read on a light page. */
const VIDEO: Record<string, readonly [string, string]> = {
  azul: ['#74c0fc', '#1971c2'],
  amarelo: ['#ffd43b', '#e67700'],
  roxo: ['#b197fc', '#6741d9'],
  verde: ['#51cf66', '#2b8a3e'],
  laranja: ['#ffa94d', '#d9480f'],
  vermelho: ['#ff6b6b', '#e03131'],
};
const TURN = ['azul', 'amarelo', 'roxo', 'verde', 'laranja'] as const;

const NODE_STEP = 0.16;
const EDGE_STEP = 0.1;
const STROKE_TIME = 0.55;

/** An author's colour for this page: a video colour in its dark or light form, anything else as written. */
export function themedColour(value: string, dark: boolean): string {
  const v = value.trim().toLowerCase();
  for (const [onDark, onLight] of Object.values(VIDEO)) {
    if (v === onDark || v === onLight) return dark ? onDark : onLight;
  }
  return value.trim();
}

/** The colour a node takes in turn (the nth node without one of its own). */
export function turnColour(n: number, dark: boolean): string {
  const pair = VIDEO[TURN[n % TURN.length]!]!;
  return dark ? pair[0] : pair[1];
}

const SAFE_COLOUR = /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i;

/** `stroke` and `fill` an author gave a shape (Mermaid's `style` line lands in the element's inline style). */
function authorPaint(el: Element): { stroke?: string; fill?: string } {
  const style = el.getAttribute('style') ?? '';
  const pick = (name: string): string | undefined => {
    const m = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;!]+)`, 'i').exec(style);
    const v = m?.[1]?.trim();
    return v && SAFE_COLOUR.test(v) && !/^(none|transparent)$/i.test(v) ? v : undefined;
  };
  return { stroke: pick('stroke'), fill: pick('fill') };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return Math.abs(h) % 2147483646 + 1;
}

const n = (el: Element, name: string): number => {
  const v = parseFloat(el.getAttribute(name) ?? '');
  return Number.isFinite(v) ? v : 0;
};

type Generator = ReturnType<typeof rough.generator>;
type Drawable = ReturnType<Generator['line']>;
type Options = Parameters<Generator['rectangle']>[4];

/** The engine shape as rough drawables, in its own coordinates; null for a shape this cannot read. */
function roughShape(g: Generator, el: Element, o: Options): Drawable | null {
  switch (el.tagName.toLowerCase()) {
    case 'rect':
      return g.rectangle(n(el, 'x'), n(el, 'y'), n(el, 'width'), n(el, 'height'), o);
    case 'circle':
      return g.ellipse(n(el, 'cx'), n(el, 'cy'), n(el, 'r') * 2, n(el, 'r') * 2, o);
    case 'ellipse':
      return g.ellipse(n(el, 'cx'), n(el, 'cy'), n(el, 'rx') * 2, n(el, 'ry') * 2, o);
    case 'polygon': {
      const nums = (el.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number);
      const pts: [number, number][] = [];
      for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i]!, nums[i + 1]!]);
      return pts.length >= 3 ? g.polygon(pts, o) : null;
    }
    case 'path': {
      const d = el.getAttribute('d');
      return d ? g.path(d, o) : null;
    }
    case 'line':
      return g.line(n(el, 'x1'), n(el, 'y1'), n(el, 'x2'), n(el, 'y2'), o);
    default:
      return null;
  }
}

interface Paint {
  stroke: string;
  width: number;
  /** Where this part starts drawing, in seconds. */
  t: number;
  /** Solid ground under the strokes (fillPath), hatching (fillSketch) in this colour. */
  ground?: string;
  hatch?: string;
  dashed?: boolean;
  /** Only the ground: no strokes. */
  groundOnly?: boolean;
}

/** One drawable's sets as svg paths: strokes that draw themselves, a ground and a hatching that come in with them. */
function pathsOf(g: Generator, d: Drawable, p: Paint): string {
  let out = '';
  const timing = `style="--t:${p.t.toFixed(2)}s;--d:${STROKE_TIME}s"`;
  for (const set of d.sets) {
    const path = g.opsToPath(set).replace(/(\d+\.\d)\d+/g, '$1');
    if (set.type === 'fillPath' && p.ground) out = `<path d="${path}" fill="${p.ground}" stroke="none" data-paint="" ${timing}/>` + out;
    else if (p.groundOnly) continue;
    else if (set.type === 'fillSketch' && p.hatch)
      out += `<path d="${path}" fill="none" stroke="${p.hatch}" stroke-width="1.2" opacity="0.55" stroke-linecap="round" data-ink="" pathLength="1" ${timing}/>`;
    else if (set.type === 'path')
      out += `<path d="${path}" fill="none" stroke="${p.stroke}" stroke-width="${p.width}" stroke-linecap="round" stroke-linejoin="round" ${p.dashed ? 'stroke-dasharray="6 6" data-paint=""' : 'data-ink="" pathLength="1"'} ${timing}/>`;
  }
  return out;
}

function insertAfter(el: Element, markup: string): Element {
  const holder = el.ownerDocument.createElementNS(SVG_NS, 'g');
  holder.setAttribute('data-sketch', '');
  holder.setAttribute('pointer-events', 'none');
  holder.setAttribute('aria-hidden', 'true');
  // Parsed inside an svg wrapper so the markup's elements are svg elements.
  const doc = new DOMParser().parseFromString(`<svg xmlns="${SVG_NS}">${markup}</svg>`, 'image/svg+xml');
  for (const child of Array.from(doc.documentElement.childNodes)) holder.appendChild(el.ownerDocument.importNode(child, true));
  el.parentNode?.insertBefore(holder, el.nextSibling);
  return holder;
}

function hide(el: Element): void {
  const style = (el as SVGElement).style;
  if (style) style.setProperty('opacity', '0', 'important');
  else el.setAttribute('opacity', '0');
}

const NODE_SELECTOR = 'g.pele-node, g.node';
const CLUSTER_SELECTOR = 'g.pele-cluster, g.cluster';
const EDGE_SELECTOR = 'g.pele-edge > path:not(.pele-marker), path.flowchart-link, g.edgePaths > path, path.transition, path.relation';
const SHAPE_TAGS = new Set(['rect', 'polygon', 'path', 'circle', 'ellipse', 'line']);

/** The shapes an engine drew for a node or cluster: not its words, not a label's backing, not what we drew. */
function shapesOf(group: Element): Element[] {
  return Array.from(group.querySelectorAll('*')).filter((el) => {
    if (!SHAPE_TAGS.has(el.tagName.toLowerCase())) return false;
    if (el.closest('foreignObject, text, [data-sketch], .label, .pele-label, .pele-edge-label, .pele-cluster-label')) return false;
    // Only the group's own shapes: a cluster holds its nodes.
    return el.parentElement?.closest(`${NODE_SELECTOR}, ${CLUSTER_SELECTOR}`) === group;
  });
}

/** A node's id as the source names it (Pele's `data-id`, Mermaid's `flowchart-<id>-<n>`). */
function nodeIdOf(group: Element): string {
  const dataId = group.getAttribute('data-id');
  if (dataId) return dataId;
  const m = /flowchart-(.+)-\d+$/.exec(group.getAttribute('id') ?? '');
  return m ? m[1]! : '';
}

let measureContext: CanvasRenderingContext2D | null | undefined;
function wordsWidth(text: string, size: number): number {
  if (measureContext === undefined) {
    try {
      measureContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    } catch {
      measureContext = null;
    }
  }
  if (!measureContext || typeof measureContext.measureText !== 'function') return text.length * size * 0.55;
  measureContext.font = `${size}px ${SKETCH_FONT}`;
  return measureContext.measureText(text).width;
}

/** The size words are drawn at: the nearest `font-size` on the way up (Pele puts 16px on its root's style). */
function fontSizeOf(el: Element): number {
  for (let node: Element | null = el; node !== null; node = node.parentElement) {
    const size = parseFloat(node.getAttribute('font-size') ?? '') || parseFloat((node as SVGElement).style?.fontSize ?? '');
    if (size > 0) return size;
  }
  return 16;
}

/** Draws the node's icon in the room its words start with. */
function drawIcon(group: Element, icon: ReturnType<typeof readNodeIcons>['icons'] extends Map<string, infer I> ? I : never, colour: string, dark: boolean, t: number): void {
  const text = Array.from(group.querySelectorAll('text')).find((el) => (el.textContent ?? '').includes(ICON_ROOM.charAt(0)));
  if (text) {
    const lineEl = Array.from(text.querySelectorAll('tspan')).find((s) => (s.textContent ?? '').includes(ICON_ROOM.charAt(0))) ?? text;
    const size = fontSizeOf(text);
    const words = (lineEl.textContent ?? '').trim();
    const w = wordsWidth(words, size);
    const room = wordsWidth(ICON_ROOM, size);
    const anchor = text.getAttribute('text-anchor') ?? 'start';
    const x = lineEl.hasAttribute('x') ? n(lineEl, 'x') : n(text, 'x');
    const left = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    const y = lineEl.hasAttribute('y') ? n(lineEl, 'y') : n(text, 'y');
    const baseline = text.getAttribute('dominant-baseline') ?? '';
    const cy = /central|middle/.test(baseline) ? y : y - size * 0.35;
    const markup = iconMarkup(icon, left + room / 2, cy, Math.min(room * 0.95, size * 1.35), colour, dark);
    if (markup) markLabel(insertAfter(text, timed(markup, t)), t);
    return;
  }
  const fo = group.querySelector('foreignObject');
  if (!fo) return;
  const size = 16;
  const words = (fo.textContent ?? '').trim();
  const w = wordsWidth(words, size);
  const room = wordsWidth(ICON_ROOM, size);
  const left = n(fo, 'x') + (n(fo, 'width') - w) / 2;
  const markup = iconMarkup(icon, left + room / 2, n(fo, 'y') + n(fo, 'height') / 2, Math.min(room * 0.95, size * 1.35), colour, dark);
  if (markup) markLabel(insertAfter(fo, timed(markup, t)), t);
}

const timed = (markup: string, t: number): string =>
  markup.replace(/data-(ink|paint)=""/g, `data-$1="" style="--t:${t.toFixed(2)}s;--d:${STROKE_TIME}s"`);

function markLabel(el: Element, t: number): void {
  el.setAttribute('data-sketch-label', '');
  const style = (el as SVGElement).style;
  if (style) style.setProperty('--t', `${t.toFixed(2)}s`);
}

/** Redraws a Mermaid or Pele svg by hand. */
function sketchEngineSvg(svg: SVGSVGElement, source: string, dark: boolean, width?: number): void {
  // Readable first: arrow labels at the page's size, and a flowchart too wide for the column in rows (planSketchRows.ts).
  const labelScale = svg.classList.contains('pele') ? readableEdgeLabels(svg) : 1;
  if (width !== undefined) flowIntoRows(svg, source, width, labelScale);
  const g = rough.generator();
  const base = hash(source);
  const ground = 'var(--background)';
  const { icons } = readNodeIcons(source);
  let turn = 0;
  let t = 0;
  for (const cluster of Array.from(svg.querySelectorAll(CLUSTER_SELECTOR))) {
    for (const shape of shapesOf(cluster)) {
      const d = roughShape(g, shape, { seed: base, roughness: 1.6, bowing: 1, strokeWidth: 1.4, stroke: 'black' });
      if (!d) continue;
      insertAfter(shape, pathsOf(g, d, { stroke: 'var(--muted-foreground)', width: 1.4, t: 0, dashed: true }));
      hide(shape);
    }
    for (const label of Array.from(cluster.querySelectorAll('text, foreignObject'))) markLabel(label, 0);
  }
  const nodes = Array.from(svg.querySelectorAll(NODE_SELECTOR));
  for (const [i, node] of nodes.entries()) {
    node.setAttribute('data-sketch-node', '');
    const id = nodeIdOf(node);
    const shapes = shapesOf(node);
    const author = shapes.map(authorPaint).find((p) => p.stroke || p.fill) ?? authorPaint(node);
    const isChoice = shapes.some((s) => s.tagName.toLowerCase() === 'polygon') && !author.stroke;
    const colour = author.stroke
      ? themedColour(author.stroke, dark)
      : isChoice
        ? turnColour(1, dark)
        : turnColour(turn++, dark);
    t = i * NODE_STEP;
    for (const [k, shape] of shapes.entries()) {
      const d = roughShape(g, shape, {
        seed: (base + hash(id) + k) % 2147483646 + 1,
        roughness: 1.3,
        bowing: 1.1,
        strokeWidth: 2,
        stroke: 'black',
        fill: 'black',
        fillStyle: author.fill ? 'hachure' : 'solid',
        hachureAngle: -41,
        hachureGap: 7,
      });
      if (!d) continue;
      // An author's fill is the emphasis the video draws as hatching, over the page's own ground.
      const solid = author.fill
        ? roughShape(g, shape, { seed: 7, roughness: 0, strokeWidth: 0, stroke: 'black', fill: 'black', fillStyle: 'solid' })
        : null;
      const groundMarkup = solid ? pathsOf(g, solid, { stroke: 'none', width: 0, t, ground, groundOnly: true }) : '';
      insertAfter(shape, groundMarkup + pathsOf(g, d, { stroke: colour, width: 2.2, t, ground: author.fill ? undefined : ground, hatch: author.fill ? colour : undefined }));
      hide(shape);
    }
    for (const label of Array.from(node.querySelectorAll('text, foreignObject'))) markLabel(label, t + 0.15);
    const icon = icons.get(id);
    if (icon) drawIcon(node, icon, colour, dark, t + 0.1);
  }
  const edgeStart = nodes.length * NODE_STEP;
  const edges = Array.from(new Set(Array.from(svg.querySelectorAll(EDGE_SELECTOR)))).filter((e) => !e.closest('[data-diagram-hit-layer], [data-sketch]'));
  const line = 'var(--muted-foreground)';
  for (const [j, edge] of edges.entries()) {
    const d = edge.getAttribute('d');
    if (!d) continue;
    const te = edgeStart + j * EDGE_STEP;
    const o = { seed: (base + j * 31) % 2147483646 + 1, roughness: 1.1, bowing: 0.8, strokeWidth: 1.8, stroke: 'black' };
    const body = g.path(d, o);
    let markup = pathsOf(g, body, { stroke: line, width: 1.8, t: te });
    const group = edge.parentElement;
    const peleMarker = group?.classList.contains('pele-edge') ? group.querySelector(':scope > .pele-marker') : null;
    const hasHead = peleMarker !== null || /marker-end|url\(/.test(`${edge.getAttribute('marker-end') ?? ''}${edge.getAttribute('style') ?? ''}`);
    const end = hasHead ? pathEnd(d) : null;
    if (end) {
      const angle = Math.atan2(end.y - end.fromY, end.x - end.fromX);
      const len = 11;
      const a = 0.5;
      const head = g.linearPath(
        [
          [end.x - len * Math.cos(angle - a), end.y - len * Math.sin(angle - a)],
          [end.x, end.y],
          [end.x - len * Math.cos(angle + a), end.y - len * Math.sin(angle + a)],
        ],
        { ...o, seed: o.seed + 1 },
      );
      markup += pathsOf(g, head, { stroke: line, width: 1.8, t: te + STROKE_TIME * 0.8 });
    }
    insertAfter(edge, markup);
    hide(edge);
    if (peleMarker) hide(peleMarker);
  }
  for (const label of Array.from(svg.querySelectorAll('g.pele-edge-label, g.edgeLabel'))) {
    label.setAttribute('data-sketch-edge-label', '');
    markLabel(label, edgeStart + edges.length * EDGE_STEP * 0.5);
  }
}

/** Teaches an already hand-drawn `.excalidraw` svg (planDrawing.ts) to draw itself. */
function sketchExcalidrawSvg(svg: SVGSVGElement): void {
  const hits = svg.lastElementChild;
  let k = 0;
  for (const child of Array.from(svg.children)) {
    if (child === hits) break;
    const t = k * EDGE_STEP;
    if (child.tagName.toLowerCase() === 'g') {
      k++;
      for (const path of Array.from(child.querySelectorAll('path'))) {
        const filled = (path.getAttribute('fill') ?? 'none') !== 'none';
        const dashed = path.hasAttribute('stroke-dasharray');
        if (filled || dashed) path.setAttribute('data-paint', '');
        else {
          path.setAttribute('data-ink', '');
          path.setAttribute('pathLength', '1');
        }
        (path as SVGElement).style?.setProperty('--t', `${t.toFixed(2)}s`);
        (path as SVGElement).style?.setProperty('--d', `${STROKE_TIME}s`);
      }
    } else markLabel(child, Math.max(0, t - EDGE_STEP) + 0.15);
  }
}

/** Diagrams already drawn on this page: one drawn again (a theme change re-renders it) shows at once. */
const drawn = new Set<string>();

export function sketchKey(kind: DiagramKind, source: string): string {
  return `${kind}:${hash(source)}:${source.length}`;
}

export function markSketchDrawn(key: string): void {
  drawn.add(key);
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Redraws one rendered diagram (`DiagramSketch.sketch`). */
export function sketchDiagram(svg: SVGSVGElement, { kind, source, dark, width }: DiagramSketchContext): void {
  if (kind === 'excalidraw') sketchExcalidrawSvg(svg);
  else if (kind === 'mermaid') sketchEngineSvg(svg, source, dark, width);
  else return;
  const key = sketchKey(kind, source);
  svg.setAttribute('data-sketch-key', key);
  svg.setAttribute('data-plan-sketch', drawn.has(key) || reducedMotion() ? 'done' : 'pending');
}

/** The source the engine lays out: icon names become room for the icon. */
export function prepareDiagram(source: string, kind: DiagramKind): string {
  return kind === 'mermaid' ? readNodeIcons(source).source : source;
}

export const planSketch: DiagramSketch = {
  font: SKETCH_FONT,
  prepare: prepareDiagram,
  sketch: sketchDiagram,
};
