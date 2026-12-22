/**
 * Just enough of an svg path to draw an arrowhead by hand: the last point a path reaches and the direction it
 * arrives from. Reads M, L, H, V, C, S, Q, T and Z, absolute and relative; an arc ends where it says.
 */
export interface PathEnd {
  x: number;
  y: number;
  /** The point the path comes from just before its end (the last control point for a curve). */
  fromX: number;
  fromY: number;
  /** The first point, and where the path leaves it toward. */
  startX: number;
  startY: number;
  towardX: number;
  towardY: number;
}

const ARITY: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

export function pathEnd(d: string): PathEnd | null {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g);
  if (!tokens) return null;
  let x = 0, y = 0, fromX = 0, fromY = 0, sx = 0, sy = 0;
  let startX = NaN, startY = NaN, towardX = NaN, towardY = NaN;
  let cmd = '';
  let i = 0;
  const note = (tx: number, ty: number) => {
    if (Number.isNaN(towardX) && !Number.isNaN(startX) && (tx !== startX || ty !== startY)) {
      towardX = tx;
      towardY = ty;
    }
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i]!)) cmd = tokens[i++]!;
    const lower = cmd.toLowerCase();
    const n = ARITY[lower];
    if (n === undefined) return null;
    const rel = cmd !== cmd.toUpperCase();
    if (lower === 'z') {
      fromX = x; fromY = y; x = sx; y = sy;
      continue;
    }
    if (i + n > tokens.length) break;
    const v = tokens.slice(i, i + n).map(Number);
    i += n;
    if (v.some(Number.isNaN)) return null;
    const bx = rel ? x : 0;
    const by = rel ? y : 0;
    if (lower === 'm') {
      x = bx + v[0]!; y = by + v[1]!; sx = x; sy = y; fromX = x; fromY = y;
      if (Number.isNaN(startX)) { startX = x; startY = y; }
      cmd = rel ? 'l' : 'L';
      continue;
    }
    if (lower === 'h') { fromX = x; fromY = y; x = (rel ? x : 0) + v[0]!; note(x, y); continue; }
    if (lower === 'v') { fromX = x; fromY = y; y = (rel ? y : 0) + v[0]!; note(x, y); continue; }
    if (lower === 'l' || lower === 't') { fromX = x; fromY = y; note(bx + v[0]!, by + v[1]!); x = bx + v[0]!; y = by + v[1]!; continue; }
    if (lower === 'a') { fromX = x; fromY = y; x = bx + v[5]!; y = by + v[6]!; note(x, y); continue; }
    // c, s, q: the last control point is where the curve arrives from.
    note(bx + v[0]!, by + v[1]!);
    fromX = bx + v[n - 4]!; fromY = by + v[n - 3]!;
    x = bx + v[n - 2]!; y = by + v[n - 1]!;
    if (fromX === x && fromY === y && n === 6) { fromX = bx + v[0]!; fromY = by + v[1]!; }
  }
  if (Number.isNaN(startX)) return null;
  if (Number.isNaN(towardX)) { towardX = x; towardY = y; }
  return { x, y, fromX, fromY, startX, startY, towardX, towardY };
}
