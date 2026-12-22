import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sketchDiagram } from './planSketch';
import { flowIntoRows, planRows, readableEdgeLabels, READABLE_PX, type LinkSpec, type NodeBox } from './planSketchRows';

// Pele's one-row layout of the como-funciona plan's third fence (7 nodes, two labels, a link back to the start).
const CAMINHO = readFileSync(join(import.meta.dir, 'fixtures', 'pele-caminho.svg'), 'utf8');
const CAMINHO_SOURCE = `flowchart LR
  AG[Agente + skill plan-video] -->|plano.md + q1.pacote.json| CF[Túnel Cloudflare]
  CF --> MS[Megaserver RTX 4070 Ti]
  MS --> V[Drama 3: minha voz]
  V --> H[HyperFrames: cenas]
  H --> C[Checagens: volume, sincronia, nada parado]
  C --> PL[Plannotator: gerando vídeo e depois o player]
  PL -->|aprovo com notas| AG`;
const PELE = readFileSync(join(import.meta.dir, 'fixtures', 'pele-flow.svg'), 'utf8');

const parse = (markup: string): SVGSVGElement =>
  new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement as unknown as SVGSVGElement;

/** A chain of `n` boxes in one row, 48 px apart, as Pele lays out `A --> B --> C ...`. */
function chain(n: number, w = 120, h = 48): { nodes: NodeBox[]; links: LinkSpec[] } {
  const nodes = Array.from({ length: n }, (_, i) => ({ id: `N${i}`, cx: 8 + w / 2 + i * (w + 48), cy: 8 + h / 2, w, h }));
  const links = nodes.slice(1).map((node, i) => ({ from: nodes[i]!.id, to: node.id }));
  return { nodes, links };
}

const overlaps = (a: { l: number; r: number; t: number; b: number }, b: typeof a) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

function boxes(layout: NonNullable<ReturnType<typeof planRows>>, nodes: NodeBox[]) {
  return nodes.map((n) => {
    const p = layout.nodes.get(n.id)!;
    return { id: n.id, l: p.cx - n.w / 2, r: p.cx + n.w / 2, t: p.cy - n.h / 2, b: p.cy + n.h / 2 };
  });
}

describe('planRows: the scale and the breaks', () => {
  test('a row that fits is left alone, so its words stay at their size without any change', () => {
    const { nodes, links } = chain(3);
    // 3 x 120 + 2 x 48 + 2 x 8 = 472.
    expect(planRows(nodes, links, 472)).toBeNull();
    expect(planRows(nodes, links, 471)).not.toBeNull();
  });

  test('a row too wide breaks into rows no wider than the room, with no box cut or overlapping', () => {
    const { nodes, links } = chain(7);
    for (const width of [480, 700]) {
      const layout = planRows(nodes, links, width)!;
      expect(layout.rows).toBeGreaterThan(1);
      expect(layout.width).toBeLessThanOrEqual(width);
      const placed = boxes(layout, nodes);
      for (const b of placed) {
        expect(b.l).toBeGreaterThanOrEqual(0);
        expect(b.r).toBeLessThanOrEqual(layout.width);
        expect(b.t).toBeGreaterThanOrEqual(0);
        expect(b.b).toBeLessThanOrEqual(layout.height);
      }
      for (const [i, a] of placed.entries()) for (const b of placed.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
    }
  });

  test('zigzag: the second row comes back right to left, starting under the end of the first', () => {
    const { nodes, links } = chain(5);
    const layout = planRows(nodes, links, 480)!;
    const x = (id: string) => layout.nodes.get(id)!.cx;
    const y = (id: string) => layout.nodes.get(id)!.cy;
    // 3 boxes fit in 480 (472 wide): N0 N1 N2 / N4 N3.
    expect(layout.rows).toBe(2);
    expect(x('N0')).toBeLessThan(x('N1'));
    expect(x('N1')).toBeLessThan(x('N2'));
    expect(y('N3')).toBeGreaterThan(y('N2'));
    expect(x('N3')).toBe(x('N2'));
    expect(x('N4')).toBeLessThan(x('N3'));
    // The link between rows is one straight drop; the ones in the second row run leftward.
    const drop = layout.links[2]!.points;
    expect(drop).toHaveLength(2);
    expect(drop[0]![0]).toBe(drop[1]![0]);
    const back = layout.links[3]!.points;
    expect(back[1]![0]).toBeLessThan(back[0]![0]);
  });

  test('a label between two columns gets its width and air; a label between rows its height', () => {
    const { nodes, links } = chain(4);
    links[0] = { ...links[0]!, label: { w: 150, h: 24 } };
    const layout = planRows(nodes, links, 480)!;
    const a = boxes(layout, nodes);
    expect(a[1]!.l - a[0]!.r).toBeGreaterThanOrEqual(150 + 24);
    const label = layout.links[0]!.labelAt!;
    expect(label[0]).toBeGreaterThan(a[0]!.r + 75);
    expect(label[0]).toBeLessThan(a[1]!.l - 75);
  });

  test('a link back to the start drops under the last row and climbs a gutter left of every box', () => {
    const { nodes, links } = chain(7);
    links.push({ from: 'N6', to: 'N0', label: { w: 146, h: 24 } });
    const layout = planRows(nodes, links, 480)!;
    const placed = boxes(layout, nodes);
    const route = layout.links[6]!.points;
    const lowest = Math.max(...placed.map((b) => b.b));
    const leftmost = Math.min(...placed.map((b) => b.l));
    expect(Math.max(...route.map(([, y]) => y))).toBeGreaterThan(lowest);
    expect(Math.min(...route.map(([x]) => x))).toBeLessThan(leftmost);
    // It ends on N0's left side, and its label sits under everything, inside the drawing.
    const end = route[route.length - 1]!;
    expect(end[0]).toBe(placed[0]!.l);
    const [lx, ly] = layout.links[6]!.labelAt!;
    expect(ly).toBeGreaterThan(lowest);
    expect(lx - 73).toBeGreaterThanOrEqual(0);
    expect(lx + 73).toBeLessThanOrEqual(layout.width);
    expect(ly + 12).toBeLessThanOrEqual(layout.height);
  });

  test('nothing to do without room, a column to break, or a link it can place', () => {
    const { nodes, links } = chain(4);
    expect(planRows(nodes, links, 0)).toBeNull();
    expect(planRows(nodes.slice(0, 1), [], 10)).toBeNull();
    expect(planRows(nodes, [...links, { from: 'N1', to: 'N1' }], 200)).toBeNull();
    expect(planRows(nodes, [...links, { from: 'N1', to: 'X' }], 200)).toBeNull();
  });
});

describe('flowIntoRows and readableEdgeLabels on a Pele svg', () => {
  test('arrow labels grow from 14 px to 16 px around their centre', () => {
    const svg = parse(CAMINHO);
    const k = readableEdgeLabels(svg);
    expect(k).toBeCloseTo(READABLE_PX / 14, 5);
    const label = svg.querySelector('g.pele-edge-label')!;
    expect(label.getAttribute('transform')).toContain(`scale(${k.toFixed(4)})`);
    // Already at 16 px or more: left alone.
    svg.querySelector('g.pele-edge-labels')!.setAttribute('font-size', '16');
    expect(readableEdgeLabels(parse(CAMINHO.replace('font-size="14"', 'font-size="16"')))).toBe(1);
  });

  test('the 7-node path breaks into rows that fit 480 px; nodes, arrows and labels move, ids stay', () => {
    const svg = parse(CAMINHO);
    const k = readableEdgeLabels(svg);
    expect(flowIntoRows(svg, CAMINHO_SOURCE, 480, k)).toBe(true);
    const [, , w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    expect(w).toBeLessThanOrEqual(480);
    expect(h).toBeGreaterThan(146);
    expect(Number(svg.getAttribute('data-plan-rows'))).toBeGreaterThan(1);
    const ids = Array.from(svg.querySelectorAll('g.pele-node'), (g) => g.getAttribute('data-id'));
    expect(ids).toEqual(['AG', 'CF', 'MS', 'V', 'H', 'C', 'PL']);
    for (const g of Array.from(svg.querySelectorAll('g.pele-node'))) {
      const [x, y] = /translate\(([\d.]+),([\d.]+)\)/.exec(g.getAttribute('transform')!)!.slice(1).map(Number);
      const rect = g.querySelector('rect')!;
      expect(x! - Number(rect.getAttribute('width')) / 2).toBeGreaterThanOrEqual(0);
      expect(x! + Number(rect.getAttribute('width')) / 2).toBeLessThanOrEqual(w!);
      expect(y! + Number(rect.getAttribute('height')) / 2).toBeLessThanOrEqual(h!);
    }
    for (const path of Array.from(svg.querySelectorAll('g.pele-edge > path:not(.pele-marker)'))) expect(path.getAttribute('d')).toMatch(/^M[\d.,L]+$/);
    expect(svg.querySelector('g.pele-edge-label')!.getAttribute('transform')).toContain('scale(');
  });

  test('it fits already, it is top to bottom, or it has subgraphs: nothing moves', () => {
    expect(flowIntoRows(parse(CAMINHO), CAMINHO_SOURCE, 2000)).toBe(false);
    expect(flowIntoRows(parse(CAMINHO), CAMINHO_SOURCE.replace('flowchart LR', 'flowchart TB'), 480)).toBe(false);
    const clustered = parse(CAMINHO.replace('<g class="pele-nodes"', '<g class="pele-cluster"></g><g class="pele-nodes"'));
    expect(flowIntoRows(clustered, CAMINHO_SOURCE, 480)).toBe(false);
  });

  test('the sketch lays out in rows only when told the room, and every part stays commentable', () => {
    const wide = parse(PELE);
    sketchDiagram(wide, { kind: 'mermaid', source: 'flowchart LR\n  A --> B', dark: true });
    expect(wide.hasAttribute('data-plan-rows')).toBe(false);
    const svg = parse(CAMINHO);
    sketchDiagram(svg, { kind: 'mermaid', source: CAMINHO_SOURCE, dark: true, width: 480 });
    expect(svg.hasAttribute('data-plan-rows')).toBe(true);
    expect(svg.querySelectorAll('g.pele-node[data-sketch-node] [data-sketch]').length).toBeGreaterThanOrEqual(7);
    expect(svg.querySelectorAll('g.pele-edge [data-sketch] path[data-ink]').length).toBeGreaterThanOrEqual(14);
  });
});
