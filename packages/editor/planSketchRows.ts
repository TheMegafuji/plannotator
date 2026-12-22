/**
 * A left-to-right flowchart that does not fit the plan's column at the page's text size breaks into rows, like the
 * video's camera walking along it: the first row runs left to right, the next one comes back right to left under its
 * end (a zigzag), and so on. Every word stays at 16 px; the diagram is never shrunk to fit.
 *
 * Pele lays the flowchart out in one long row; `planRows` (pure, tested) works out the rows from the node boxes and
 * the links, and `flowIntoRows` moves Pele's own elements in place (each node group's translate, each link's path and
 * its wide hit path, each link label), so comments on a node or an arrow land on the same parts as before. Arrow labels
 * Pele draws at 14 px grow to 16 px (`readableEdgeLabels`), with the room between columns grown to match.
 */
import { pathEnd } from './planSketchPath';

/** The words' size on screen the plan asks for, in px; the engine lays a node's words out at it. */
export const READABLE_PX = 16;

export interface NodeBox {
  id: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface LinkSpec {
  from: string;
  to: string;
  /** The label's plate, already at its readable size. */
  label?: { w: number; h: number };
}

export interface PlacedLink {
  points: [number, number][];
  labelAt?: [number, number];
}

export interface RowsLayout {
  nodes: Map<string, { cx: number; cy: number }>;
  links: PlacedLink[];
  width: number;
  height: number;
  rows: number;
}

const PAD = 8;
const MIN_GAP_X = 40;
const MIN_GAP_Y = 56;
const LABEL_AIR = 12;
const GUTTER_AIR = 20;
const EPS = 0.5;

interface Rank {
  left: number;
  right: number;
  nodes: NodeBox[];
}

/** Columns of the one-row layout: nodes whose spans overlap share a column. */
function ranksOf(nodes: NodeBox[]): Rank[] {
  const sorted = [...nodes].sort((a, b) => a.cx - a.w / 2 - (b.cx - b.w / 2));
  const ranks: Rank[] = [];
  for (const node of sorted) {
    const left = node.cx - node.w / 2;
    const last = ranks[ranks.length - 1];
    if (last && left < last.right - EPS) {
      last.right = Math.max(last.right, node.cx + node.w / 2);
      last.nodes.push(node);
    } else ranks.push({ left, right: node.cx + node.w / 2, nodes: [node] });
  }
  return ranks;
}

/**
 * Rows for a one-row flowchart that is wider than `width` (svg units, which are px at scale 1). Null when it already
 * fits, when there is nothing to break (one column), or when a link cannot be placed (a node it names is missing, a
 * loop on one node).
 */
export function planRows(nodes: NodeBox[], links: LinkSpec[], width: number): RowsLayout | null {
  if (nodes.length < 2 || !(width > 0)) return null;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  if (links.some((l) => l.from === l.to || !byId.has(l.from) || !byId.has(l.to))) return null;
  const ranks = ranksOf(nodes);
  if (ranks.length < 2) return null;
  const rankOf = new Map<string, number>();
  ranks.forEach((r, i) => r.nodes.forEach((n) => rankOf.set(n.id, i)));
  // Room between two columns: what the engine left, or the widest label between them and some air.
  const gaps = ranks.slice(1).map((r, i) => {
    const between = links.filter((l) => {
      const a = rankOf.get(l.from)!;
      const b = rankOf.get(l.to)!;
      return Math.min(a, b) === i && Math.max(a, b) === i + 1;
    });
    const label = Math.max(0, ...between.map((l) => (l.label ? l.label.w + LABEL_AIR * 2 : 0)));
    return Math.max(MIN_GAP_X, r.left - ranks[i]!.right, label);
  });
  const spanOf = (from: number, to: number) =>
    ranks.slice(from, to + 1).reduce((s, r, k) => s + (r.right - r.left) + (k > 0 ? gaps[from + k - 1]! : 0), 0);
  if (spanOf(0, ranks.length - 1) <= width - PAD * 2) return null;

  // Greedy rows; a column wider than the room stands alone.
  const breakRows = (inner: number) => {
    const out: [number, number][] = [];
    let start = 0;
    for (let i = 1; i <= ranks.length; i++) {
      if (i === ranks.length || spanOf(start, i) > inner) {
        out.push([start, i - 1]);
        start = i;
      }
    }
    return out;
  };
  const rowIn = (rs: [number, number][], id: string) => rs.findIndex(([a, b]) => rankOf.get(id)! >= a && rankOf.get(id)! <= b);
  // A link that climbs back to an earlier row runs up a gutter on the left. From the last row it first drops under
  // everything and carries its label there; from another row it leaves sideways, its label in the gutter.
  const gutterFor = (rs: [number, number][]) => {
    const back = links.filter((l) => rowIn(rs, l.to) < rowIn(rs, l.from));
    if (!back.length) return 0;
    const side = back.filter((l) => rowIn(rs, l.from) < rs.length - 1);
    return PAD + Math.max(8, ...side.map((l) => (l.label ? l.label.w + 8 : 0))) + GUTTER_AIR;
  };
  let rows = breakRows(width - PAD * 2);
  for (let k = 0; k < 3; k++) {
    const next = breakRows(width - PAD - Math.max(PAD, gutterFor(rows)));
    const same = next.length === rows.length;
    rows = next;
    if (same) break;
  }
  if (rows.length < 2) return null;
  const rowOf = (id: string) => rowIn(rows, id);
  const gutter = gutterFor(rows);
  const left0 = gutter || PAD;
  const gutterX = PAD + 8;

  const placed = new Map<string, { cx: number; cy: number }>();
  const rowBoxes: { top: number; bottom: number }[] = [];
  let edge = left0; // where the previous row ended: the next row starts under it
  let top = PAD;
  let right = 0;
  rows.forEach(([a, b], r) => {
    const span = spanOf(a, b);
    const ltr = r % 2 === 0;
    const rowLeft = r === 0 ? left0 : ltr ? edge : Math.max(left0, edge - span);
    // Each column sits on the row's middle line, whatever height the one-row layout gave it.
    const extent = (k: Rank) => [Math.min(...k.nodes.map((n) => n.cy - n.h / 2)), Math.max(...k.nodes.map((n) => n.cy + n.h / 2))] as const;
    const rowH = Math.max(...ranks.slice(a, b + 1).map((k) => extent(k)[1] - extent(k)[0]));
    let cursor = 0;
    for (let k = a; k <= b; k++) {
      const rank = ranks[k]!;
      const rw = rank.right - rank.left;
      const rankLeft = ltr ? rowLeft + cursor : rowLeft + span - cursor - rw;
      const [y0, y1] = extent(rank);
      for (const n of rank.nodes) {
        const inside = ltr ? n.cx - rank.left : rank.right - n.cx;
        placed.set(n.id, { cx: rankLeft + inside, cy: top + rowH / 2 + (n.cy - (y0 + y1) / 2) });
      }
      cursor += rw + (k < b ? gaps[k]! : 0);
    }
    edge = ltr ? rowLeft + span : rowLeft;
    right = Math.max(right, rowLeft + span);
    rowBoxes.push({ top, bottom: top + rowH });
    const crossing = links.filter((l) => Math.min(rowOf(l.from), rowOf(l.to)) === r && Math.max(rowOf(l.from), rowOf(l.to)) === r + 1);
    const labelH = Math.max(0, ...crossing.map((l) => (l.label ? l.label.h + LABEL_AIR * 2 : 0)));
    top += rowH + Math.max(MIN_GAP_Y, labelH);
  });

  const box = (id: string) => {
    const n = byId.get(id)!;
    const p = placed.get(id)!;
    return { x: p.cx, y: p.cy, l: p.cx - n.w / 2, r: p.cx + n.w / 2, t: p.cy - n.h / 2, b: p.cy + n.h / 2 };
  };
  let bottom = rowBoxes[rowBoxes.length - 1]!.bottom;
  const placedLinks = links.map((l): PlacedLink => {
    const a = box(l.from);
    const b = box(l.to);
    const ra = rowOf(l.from);
    const rb = rowOf(l.to);
    if (ra === rb) {
      const pts = clipBetween(a, b);
      return { points: pts, labelAt: midpoint(pts) };
    }
    if (rb > ra) {
      // Boxes that overlap across: one straight drop, as near the middle of both as their overlap allows.
      const lo = Math.max(a.l, b.l) + 12;
      const hi = Math.min(a.r, b.r) - 12;
      if (lo <= hi) {
        const x = Math.min(hi, Math.max(lo, (a.x + b.x) / 2));
        return { points: [[x, a.b], [x, b.t]], labelAt: [x, (a.b + b.t) / 2] };
      }
      const mid = (rowBoxes[ra]!.bottom + rowBoxes[ra + 1]!.top) / 2;
      return { points: [[a.x, a.b], [a.x, mid], [b.x, mid], [b.x, b.t]], labelAt: [(a.x + b.x) / 2, mid] };
    }
    if (ra === rows.length - 1) {
      const lane = bottom + (l.label ? l.label.h / 2 + LABEL_AIR : 0) + 20;
      bottom = lane + (l.label ? l.label.h / 2 : 0);
      const labelX = l.label
        ? Math.min(width - PAD - l.label.w / 2, Math.max(gutterX + l.label.w / 2 + 8, (a.x + gutterX) / 2))
        : (a.x + gutterX) / 2;
      if (l.label) right = Math.max(right, labelX + l.label.w / 2);
      return { points: [[a.x, a.b], [a.x, lane], [gutterX, lane], [gutterX, b.y], [b.l, b.y]], labelAt: [labelX, lane] };
    }
    const x = PAD + (l.label ? l.label.w / 2 + 4 : 8);
    return { points: [[a.l, a.y], [x, a.y], [x, b.y], [b.l, b.y]], labelAt: [x, (a.y + b.y) / 2] };
  });
  return { nodes: placed, links: placedLinks, width: Math.ceil(right + PAD), height: Math.ceil(bottom + PAD), rows: rows.length };
}

type Rect = { x: number; y: number; l: number; r: number; t: number; b: number };

/** The segment between two boxes' centres, cut where it leaves each box. */
function clipBetween(a: Rect, b: Rect): [number, number][] {
  const out = (p: Rect, q: Rect): [number, number] => {
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const tx = dx === 0 ? Infinity : (p.r - p.x) / Math.abs(dx);
    const ty = dy === 0 ? Infinity : (p.b - p.y) / Math.abs(dy);
    const t = Math.min(tx, ty, 1);
    return [p.x + dx * t, p.y + dy * t];
  };
  return [out(a, b), out(b, a)];
}

function midpoint(points: [number, number][]): [number, number] {
  const [a, b] = [points[0]!, points[points.length - 1]!];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

const translateOf = (el: Element): [number, number] | null => {
  const m = /translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)\s*\)/.exec(el.getAttribute('transform') ?? '');
  return m ? [Number(m[1]), Number(m[2])] : null;
};

const num = (el: Element, name: string) => Number.parseFloat(el.getAttribute(name) ?? '') || 0;

/** A node shape's box in the node's own coordinates. */
function shapeSize(group: Element): { w: number; h: number } | null {
  const shape = group.querySelector(':scope > rect, :scope > polygon, :scope > circle, :scope > ellipse, :scope > path');
  if (!shape) return null;
  switch (shape.tagName.toLowerCase()) {
    case 'rect':
      return { w: num(shape, 'width'), h: num(shape, 'height') };
    case 'circle':
      return { w: num(shape, 'r') * 2, h: num(shape, 'r') * 2 };
    case 'ellipse':
      return { w: num(shape, 'rx') * 2, h: num(shape, 'ry') * 2 };
    default: {
      const nums = (shape.getAttribute(shape.tagName.toLowerCase() === 'polygon' ? 'points' : 'd') ?? '').match(/-?\d+\.?\d*/g)?.map(Number) ?? [];
      const xs = nums.filter((_, i) => i % 2 === 0);
      const ys = nums.filter((_, i) => i % 2 === 1);
      return xs.length ? { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } : null;
    }
  }
}

/** Grows Pele's arrow labels (14 px) to the readable size around their centre. Returns the factor used. */
export function readableEdgeLabels(svg: SVGSVGElement): number {
  const layer = svg.querySelector('g.pele-edge-labels');
  const size = layer ? Number.parseFloat(layer.getAttribute('font-size') ?? '') : NaN;
  if (!layer || !(size > 0) || size >= READABLE_PX) return 1;
  const k = READABLE_PX / size;
  for (const label of Array.from(layer.querySelectorAll(':scope > g.pele-edge-label'))) {
    const plate = label.querySelector('rect');
    if (!plate) continue;
    const cx = num(plate, 'x') + num(plate, 'width') / 2;
    const cy = num(plate, 'y') + num(plate, 'height') / 2;
    label.setAttribute('data-label-centre', `${cx},${cy}`);
    label.setAttribute('transform', `translate(${cx} ${cy}) scale(${k.toFixed(4)}) translate(${-cx} ${-cy})`);
  }
  return k;
}

const LR = /^\s*(?:flowchart|graph)\s+LR\b/m;

/** Breaks a too-wide left-to-right Pele flowchart into rows, in place. True when it moved anything. */
export function flowIntoRows(svg: SVGSVGElement, source: string, width: number, labelScale = 1): boolean {
  if (!svg.classList.contains('pele-flowchart') || !LR.test(source.split('\n').find((l) => l.trim() && !l.trim().startsWith('%%')) ?? '')) return false;
  if (svg.querySelector('g.pele-cluster')) return false;
  const groups = Array.from(svg.querySelectorAll('g.pele-node'));
  const nodes: NodeBox[] = [];
  for (const g of groups) {
    const at = translateOf(g);
    const size = shapeSize(g);
    const id = g.getAttribute('data-id');
    if (!at || !size || !id) return false;
    nodes.push({ id, cx: at[0], cy: at[1], ...size });
  }
  const nearest = (x: number, y: number) => {
    let best: NodeBox | null = null;
    let dist = Infinity;
    for (const n of nodes) {
      const d = Math.hypot(Math.max(0, Math.abs(x - n.cx) - n.w / 2), Math.max(0, Math.abs(y - n.cy) - n.h / 2));
      if (d < dist) [best, dist] = [n, d];
    }
    return best;
  };
  const edges = Array.from(svg.querySelectorAll('g.pele-edge'));
  const labels = new Map(Array.from(svg.querySelectorAll('g.pele-edge-label')).map((l) => [l.getAttribute('data-id') ?? '', l]));
  const links: LinkSpec[] = [];
  const paths: Element[] = [];
  for (const e of edges) {
    const path = e.querySelector(':scope > path:not(.pele-marker)');
    const d = path?.getAttribute('d');
    const end = d ? pathEnd(d) : null;
    if (!path || !end) return false;
    const marker = e.querySelector(':scope > .pele-marker')?.getAttribute('d');
    const tip = marker ? pathEnd(marker) : null;
    const from = nearest(end.startX, end.startY);
    const to = nearest(tip ? tip.startX : end.x, tip ? tip.startY : end.y);
    if (!from || !to) return false;
    const plate = labels.get(e.getAttribute('data-id') ?? '')?.querySelector('rect');
    links.push({
      from: from.id,
      to: to.id,
      ...(plate ? { label: { w: num(plate, 'width') * labelScale, h: num(plate, 'height') * labelScale } } : {}),
    });
    paths.push(path);
  }
  const layout = planRows(nodes, links, width);
  if (!layout) return false;
  for (const g of groups) {
    const p = layout.nodes.get(g.getAttribute('data-id')!)!;
    g.setAttribute('transform', `translate(${p.cx.toFixed(2)},${p.cy.toFixed(2)})`);
  }
  const hits = Array.from(svg.querySelectorAll('[data-diagram-hit-layer] > path'));
  layout.links.forEach((placed, i) => {
    const path = paths[i]!;
    const d = `M${placed.points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')}`;
    const old = path.getAttribute('d');
    for (const hit of hits) if (hit.getAttribute('d') === old) hit.setAttribute('d', d);
    path.setAttribute('d', d);
    const label = labels.get(edges[i]!.getAttribute('data-id') ?? '');
    const centre = label?.getAttribute('data-label-centre')?.split(',').map(Number);
    const plate = label?.querySelector('rect');
    if (label && placed.labelAt && plate) {
      const [cx, cy] = centre ?? [num(plate, 'x') + num(plate, 'width') / 2, num(plate, 'y') + num(plate, 'height') / 2];
      const [nx, ny] = placed.labelAt;
      label.setAttribute('transform', `translate(${nx.toFixed(2)} ${ny.toFixed(2)}) scale(${labelScale.toFixed(4)}) translate(${-cx!} ${-cy!})`);
    }
  });
  svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
  svg.setAttribute('width', String(layout.width));
  svg.setAttribute('height', String(layout.height));
  svg.setAttribute('data-plan-rows', String(layout.rows));
  return true;
}
