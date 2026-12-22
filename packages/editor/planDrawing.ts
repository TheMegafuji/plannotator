/**
 * Plan review's drawing of a `.excalidraw` file (a `Shows:` line's drawing, `@plannotator/ui/utils/showsDrawing`):
 * hand-drawn with roughjs, the sketcher Excalidraw itself draws with, from each element's own seed, roughness,
 * stroke and fill, so the page shows the picture the file holds without loading Excalidraw (megabytes) into the
 * plan page. Its words are drawn in Excalifont, shipped with the page (`assets/`), so nothing loads from another
 * host.
 *
 * Drawn: rectangles (rounded or not), ellipses, diamonds, arrows and lines (straight, curved, dashed, with arrow
 * or bar heads) and text, on their own or inside a shape or on an arrow. Anything else (pictures, free drawing,
 * frames) is left out. Excalidraw's default ink takes the page's text colour in both themes; a fill is drawn
 * lighter than its stroke and an arrow's label sits on a plate of the page's paper, so words stay readable. Over
 * the drawing, one invisible hit shape per part names it for comments (`data-excalidraw-*`, read by ui's
 * `EXCALIDRAW_FINDER`), as the Inbox's drawing does.
 *
 * `drawingMarkup` is pure (strings in, svg markup out); `drawPlanExcalidraw` adds the font to the page first.
 */
import rough from 'roughjs';
import { EXCALIDRAW_KEY_MAX_CHARS, excalidrawPartKey, parseExcalidrawFile, type ExcalidrawFileElement } from '@plannotator/core/excalidraw-file';

type Generator = ReturnType<typeof rough.generator>;
type Drawable = ReturnType<Generator['line']>;
type El = ExcalidrawFileElement & Record<string, any>;

const PADDING = 16;
const HIT_WIDTH = 14;
const FILL_OPACITY = 0.55;
const INK = new Set(['#1e1e1e', '#000', '#000000', 'black']);
const FONT_FAMILY = "Excalifont, 'Comic Sans MS', 'Segoe Print', cursive";

const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const r1 = (n: number): string => String(Math.round(n * 10) / 10);
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A colour as the page draws it: the default ink is the page's text colour; anything else a plain colour or none. */
function colour(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (v === '' || v === 'transparent') return null;
  if (INK.has(v)) return 'var(--foreground)';
  return /^#[0-9a-f]{3,8}$|^[a-z]+$/.test(v) ? v : null;
}

function roughOptions(el: El) {
  const strokeWidth = num(el.strokeWidth, 2);
  const solid = el.strokeStyle !== 'dashed' && el.strokeStyle !== 'dotted';
  const fill = colour(el.backgroundColor);
  return {
    seed: Math.max(1, Math.floor(num(el.seed, 1))),
    roughness: num(el.roughness, 1),
    strokeWidth: solid ? strokeWidth : strokeWidth + 0.5,
    fillWeight: strokeWidth / 2,
    hachureGap: strokeWidth * 4,
    disableMultiStroke: !solid,
    preserveVertices: num(el.roughness, 1) < 2,
    stroke: 'black',
    ...(fill ? { fill: 'black', fillStyle: typeof el.fillStyle === 'string' ? el.fillStyle : 'hachure' } : {}),
  };
}

/** Excalidraw's adaptive corner: a quarter of the shorter side, at most 32. */
const cornerOf = (side: number): number => (side <= 128 ? side * 0.25 : 32);

function shapeOf(g: Generator, el: El, o: ReturnType<typeof roughOptions>): Drawable[] {
  const w = num(el.width);
  const h = num(el.height);
  const form = el.customData?.pev?.forma;
  if (el.type === 'ellipse') return [g.ellipse(w / 2, h / 2, w, h, { ...o, curveFitting: 1 })];
  if (el.type === 'diamond') return [g.polygon([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]], o)];
  if (form === 'cilindro') {
    const ry = Math.min(18, h * 0.16);
    const body = `M 0 ${ry} L 0 ${h - ry} A ${w / 2} ${ry} 0 0 0 ${w} ${h - ry} L ${w} ${ry}`;
    return [g.path(body, o), g.ellipse(w / 2, ry, w, ry * 2, { ...o, fill: undefined })];
  }
  const r = form === 'pilula' ? Math.min(w, h) / 2 : el.roundness ? cornerOf(Math.min(w, h)) : 0;
  if (r === 0) return [g.rectangle(0, 0, w, h, o)];
  return [g.path(`M ${r} 0 L ${w - r} 0 Q ${w} 0, ${w} ${r} L ${w} ${h - r} Q ${w} ${h}, ${w - r} ${h} L ${r} ${h} Q 0 ${h}, 0 ${h - r} L 0 ${r} Q 0 0, ${r} 0`, o)];
}

function pointsOf(el: El): [number, number][] {
  if (!Array.isArray(el.points)) return [];
  return el.points.filter((p: unknown) => Array.isArray(p) && p.length >= 2).map((p: unknown[]) => [num(p[0]), num(p[1])]);
}

function headOf(g: Generator, pts: [number, number][], kind: unknown, o: ReturnType<typeof roughOptions>): Drawable[] {
  if (pts.length < 2 || (kind !== 'arrow' && kind !== 'bar' && kind !== 'triangle')) return [];
  const [x, y] = pts[pts.length - 1]!;
  const [px, py] = pts[pts.length - 2]!;
  const angle = Math.atan2(y - py, x - px);
  const ho = { ...o, seed: o.seed + 1, fill: undefined };
  if (kind === 'bar') {
    const c = 12;
    const nx = -Math.sin(angle) * c;
    const ny = Math.cos(angle) * c;
    return [g.line(x - nx, y - ny, x + nx, y + ny, ho)];
  }
  const len = Math.min(22, Math.hypot(x - px, y - py) * 0.5);
  const a = (25 * Math.PI) / 180;
  return [g.linearPath([[x - len * Math.cos(angle - a), y - len * Math.sin(angle - a)], [x, y], [x - len * Math.cos(angle + a), y - len * Math.sin(angle + a)]], ho)];
}

function pathsOf(g: Generator, drawables: Drawable[], stroke: string, fill: string | null, width: number, dash: string | null): string {
  let out = '';
  for (const d of drawables) {
    for (const set of d.sets) {
      const path = g.opsToPath(set).replace(/(\d+\.\d)\d+/g, '$1');
      if (set.type === 'fillSketch' && fill) out += `<path d="${path}" fill="none" stroke="${fill}" stroke-width="${r1(width / 2)}" opacity="${FILL_OPACITY}"/>`;
      else if (set.type === 'fillPath' && fill) out += `<path d="${path}" fill="${fill}" stroke="none" opacity="${FILL_OPACITY}"/>`;
      else if (set.type === 'path') out += `<path d="${path}" fill="none" stroke="${stroke}" stroke-width="${r1(width)}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
    }
  }
  return out;
}

/** A label on an arrow sits on a plate of the page's paper, so the line under it does not cross its words. */
function plateMarkup(el: El, x0: number, y0: number): string {
  return `<rect x="${r1(x0 - 8)}" y="${r1(y0 - 3)}" width="${r1(num(el.width) + 16)}" height="${r1(num(el.height) + 6)}" rx="6" fill="var(--background)" opacity="0.9"/>`;
}

function textMarkup(el: El, x0: number, y0: number): string {
  const size = num(el.fontSize, 20);
  const lh = size * num(el.lineHeight, 1.25);
  const lines = String(el.text ?? '').split('\n');
  const align = el.textAlign === 'left' ? 'start' : el.textAlign === 'right' ? 'end' : 'middle';
  const x = x0 + (align === 'start' ? 0 : align === 'end' ? num(el.width) : num(el.width) / 2);
  const top = y0 + (num(el.height) - lh * lines.length) / 2;
  const fill = colour(el.strokeColor) ?? 'var(--foreground)';
  const family = el.fontFamily === 5 || el.fontFamily === 1 ? FONT_FAMILY : 'system-ui, sans-serif';
  return lines.map((line, k) => `<text x="${r1(x)}" y="${r1(top + lh * (k + 0.5))}" font-family="${esc(family)}" font-size="${r1(size)}" fill="${fill}" text-anchor="${align}" dominant-baseline="central">${esc(line)}</text>`).join('');
}

function boundsOf(elements: El[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const el of elements) {
    const x = num(el.x), y = num(el.y);
    const pts = pointsOf(el);
    const span = pts.length ? pts : [[0, 0], [num(el.width), num(el.height)]] as [number, number][];
    for (const [px, py] of span) {
      minX = Math.min(minX, x + px); minY = Math.min(minY, y + py);
      maxX = Math.max(maxX, x + px); maxY = Math.max(maxY, y + py);
    }
  }
  return { minX, minY, maxX, maxY };
}

const DRAWN = new Set(['rectangle', 'ellipse', 'diamond', 'arrow', 'line', 'text']);

/** The file's text as svg markup (drawing, then hit shapes); null when it is not a drawing with something drawn. */
export function drawingMarkup(source: string): string | null {
  const file = parseExcalidrawFile(source);
  if (file === null) return null;
  const elements = file.elements.filter((el) => DRAWN.has(el.type)) as El[];
  if (elements.length === 0) return null;
  const byId = new Map<string, El>();
  for (const el of elements) if (!byId.has(el.id)) byId.set(el.id, el);
  const words = (el: El | undefined): string => {
    const bound = el && Array.isArray(el.boundElements) ? el.boundElements.find((b: any) => b?.type === 'text') : undefined;
    const t = bound ? byId.get(bound.id) : undefined;
    return typeof t?.text === 'string' ? t.text.replace(/\s+/g, ' ').trim() : '';
  };
  const { minX, minY, maxX, maxY } = boundsOf(elements);
  const ox = -minX + PADDING;
  const oy = -minY + PADDING;
  const w = maxX - minX + PADDING * 2;
  const h = maxY - minY + PADDING * 2;
  const g = rough.generator();
  let drawing = '';
  let hits = '';
  for (const el of elements) {
    const x = num(el.x) + ox;
    const y = num(el.y) + oy;
    if (el.type === 'text') {
      const owner = el.containerId ? byId.get(el.containerId) : undefined;
      if (owner?.type === 'arrow' || owner?.type === 'line') drawing += plateMarkup(el, x, y);
      drawing += textMarkup(el, x, y);
      if (el.containerId && byId.has(el.containerId)) continue;
    } else {
      const o = roughOptions(el);
      const stroke = colour(el.strokeColor) ?? 'var(--foreground)';
      const fill = colour(el.backgroundColor);
      const sw = num(el.strokeWidth, 2);
      const dash = el.strokeStyle === 'dashed' ? `8 ${8 + sw}` : el.strokeStyle === 'dotted' ? `1.5 ${6 + sw}` : null;
      let drawables: Drawable[];
      if (el.type === 'arrow' || el.type === 'line') {
        const pts = pointsOf(el);
        if (pts.length < 2) continue;
        const body = el.roundness && pts.length > 2 ? g.curve(pts, o) : g.linearPath(pts, o);
        drawables = [body, ...(el.type === 'arrow' ? headOf(g, pts, el.endArrowhead, o) : [])];
        if (el.type === 'arrow' && el.startArrowhead) drawables.push(...headOf(g, [...pts].reverse(), el.startArrowhead, o));
      } else drawables = shapeOf(g, el, o);
      drawing += `<g transform="translate(${r1(x)} ${r1(y)})">${pathsOf(g, drawables, stroke, fill, o.strokeWidth, dash)}</g>`;
    }
    // The part: a shape (its words are its own) or an arrow or line, named by its key in the file.
    const edge = el.type === 'arrow' || el.type === 'line';
    let label = el.type === 'text' ? String(el.text ?? '').replace(/\s+/g, ' ').trim() : words(el);
    if (edge && label === '') {
      const from = words(byId.get(el.startBinding?.elementId));
      const to = words(byId.get(el.endBinding?.elementId));
      if (from && to) label = `${from} → ${to}`;
    }
    const attrs = `data-excalidraw-part="${edge ? 'edge' : 'node'}" data-excalidraw-id="${esc(excalidrawPartKey(el.id))}" data-excalidraw-label="${esc(label.slice(0, EXCALIDRAW_KEY_MAX_CHARS))}"`;
    if (edge) {
      const d = pointsOf(el).map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${r1(x + px)} ${r1(y + py)}`).join(' ');
      hits += `<path d="${d}" fill="none" stroke="transparent" stroke-width="${HIT_WIDTH}" stroke-linecap="round" stroke-linejoin="round" ${attrs}/>`;
    } else {
      hits += `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(Math.max(1, num(el.width)))}" height="${r1(Math.max(1, num(el.height)))}" fill="transparent" ${attrs}/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r1(w)} ${r1(h)}" width="${r1(w)}" height="${r1(h)}" data-plan-drawing="hand-drawn">${drawing}<g>${hits}</g></svg>`;
}

let fontLoad: Promise<void> | null = null;

/** Excalifont (Latin, OFL-1.1, from excalidraw/excalidraw) in the page, once, from the page's own assets. */
export function loadExcalifont(): Promise<void> {
  if (fontLoad === null) {
    fontLoad = (async () => {
      if (typeof document === 'undefined' || typeof FontFace === 'undefined') return;
      const url = new URL('./assets/Excalifont-Regular-latin.woff2', import.meta.url).href;
      const face = new FontFace('Excalifont', `url(${url}) format("woff2")`);
      document.fonts.add(await face.load());
    })().catch(() => {
      // Without its font a word is drawn in the next family named.
    });
  }
  return fontLoad;
}

/** The host's drawing (`setExcalidrawDrawing`): the same picture in light and dark, its ink the page's colour. */
export async function drawPlanExcalidraw(source: string, _dark: boolean): Promise<string | null> {
  await loadExcalifont();
  return drawingMarkup(source);
}
