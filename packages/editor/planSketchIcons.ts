/**
 * A node's icon in a plan's Mermaid diagram: `A[lucide:server Megaserver]` or `R[simple-icons:redis Cache]`, as an
 * agent's video names its icons. Before layout the name becomes room at the start of the words (`ICON_ROOM`), so the
 * node is sized for the icon; after, the icon is drawn in that room. A name outside the page's set
 * (`planIcons.data.ts`) leaves just the room.
 */
import { LOGOS, LUCIDE } from './planIcons.data';

/**
 * The width the icon is drawn in, laid out by the engine like any word: three Braille blanks (U+2800), blank like a
 * space but not white space, so no engine trims them off the start of a label.
 */
export const ICON_ROOM = '\u2800\u2800\u2800';

export type NodeIcon = { kind: 'lucide'; name: string } | { kind: 'logo'; name: string };

// `<id><opening bracket>["]<set>:<name> ` in a flowchart node; the id stays, the icon name becomes room.
const NODE_ICON_RE = /(^|[\s;&>|-])([\w.-]+)(\s*(?:\[\[|\[\(|\(\[|\(\(\(|\(\(|\[\/|\[\\|\[|\(|\{\{|\{|>)\s*"?)(lucide|tabler|simple-icons):([a-z0-9-]+)\s+/g;

/** The source with every node icon name replaced by `ICON_ROOM`, and which node asked for which icon. */
export function readNodeIcons(source: string): { source: string; icons: Map<string, NodeIcon> } {
  const icons = new Map<string, NodeIcon>();
  const out = source.replace(NODE_ICON_RE, (_m, lead: string, id: string, open: string, set: string, name: string) => {
    if (!icons.has(id)) icons.set(id, set === 'simple-icons' ? { kind: 'logo', name } : { kind: 'lucide', name });
    return `${lead}${id}${open}${ICON_ROOM}`;
  });
  return { source: out, icons };
}

function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0.5;
  const n = parseInt(m[1]!, 16);
  const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/**
 * The icon as svg markup centred on (cx, cy), `size` px square; null when the page does not carry it. A Lucide icon
 * is strokes that draw themselves (`data-ink`); a logo is its brand colour, the page's ink when that colour would not
 * read on the page.
 */
export function iconMarkup(icon: NodeIcon, cx: number, cy: number, size: number, colour: string, dark: boolean): string | null {
  const k = size / 24;
  const at = `transform="translate(${(cx - size / 2).toFixed(1)} ${(cy - size / 2).toFixed(1)}) scale(${k.toFixed(3)})"`;
  if (icon.kind === 'lucide') {
    const inner = LUCIDE[icon.name];
    if (!inner) return null;
    const drawn = inner.replace(/<(path|line|circle|rect|polyline|polygon|ellipse)\b/g, '<$1 data-ink="" pathLength="1"');
    return `<g data-sketch-icon="" ${at} fill="none" stroke="${colour}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${drawn}</g>`;
  }
  const logo = LOGOS[icon.name];
  if (!logo) return null;
  const [d, brand] = logo;
  const l = luminance(brand);
  const fill = (dark && l < 0.08) || (!dark && l > 0.75) ? 'var(--foreground)' : brand;
  return `<g data-sketch-icon="" data-paint="" ${at}><path d="${d}" fill="${fill}"/></g>`;
}
