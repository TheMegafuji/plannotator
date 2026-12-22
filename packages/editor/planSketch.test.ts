import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { markSketchDrawn, prepareDiagram, sketchDiagram, sketchKey, themedColour } from './planSketch';
import { ICON_ROOM, readNodeIcons } from './planSketchIcons';
import { pathEnd } from './planSketchPath';
import { drawingMarkup } from './planDrawing';

// Pele's drawing of the como-funciona plan's first fence, as the page rendered it (hit layer included).
const PELE = readFileSync(join(import.meta.dir, 'fixtures', 'pele-flow.svg'), 'utf8');
const SOURCE = `flowchart LR
  A[Plano de 400 linhas] --> B{Pergunta enterrada}
  B -->|lÃª 3x| C[DecisÃ£o travada]
  style C fill:#3a1416,stroke:#ff6b6b,color:#fff
  style B stroke:#ffd43b`;

const parse = (markup: string): SVGSVGElement =>
  new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement as unknown as SVGSVGElement;

const realMatchMedia = globalThis.matchMedia;
afterEach(() => {
  globalThis.matchMedia = realMatchMedia;
});

describe('sketchDiagram on an engine svg', () => {
  test('every part a comment finds is still there and still takes the pointer; the drawing never does', () => {
    const svg = parse(PELE);
    sketchDiagram(svg, { kind: 'mermaid', source: SOURCE, dark: true });
    const ids = Array.from(svg.querySelectorAll('g.pele-node[data-id], g.pele-edge[data-id]'), (g) => g.getAttribute('data-id'));
    expect(ids).toEqual(expect.arrayContaining(['A', 'B', 'C', 'L_A_B_0', 'L_B_C_0']));
    // The engine's shapes stay, invisible but hit-testable (opacity, not visibility or display).
    const rect = svg.querySelector('g.pele-node[data-id="A"] > rect') as SVGElement;
    expect(rect.style.getPropertyValue('opacity')).toBe('0');
    expect(rect.getAttribute('visibility')).toBeNull();
    for (const g of Array.from(svg.querySelectorAll('[data-sketch]'))) expect(g.getAttribute('pointer-events')).toBe('none');
    // The edge hit layer is untouched.
    expect(svg.querySelectorAll('[data-diagram-hit-layer] path').length).toBe(2);
  });

  test('draws by hand: strokes that can draw themselves, in the video colours, an author fill as hatching', () => {
    const svg = parse(PELE);
    sketchDiagram(svg, { kind: 'mermaid', source: SOURCE, dark: true });
    const ink = Array.from(svg.querySelectorAll('[data-sketch] path[data-ink]'));
    expect(ink.length).toBeGreaterThanOrEqual(7);
    for (const p of ink) expect(p.getAttribute('pathLength')).toBe('1');
    const strokes = (id: string) =>
      new Set(Array.from(svg.querySelectorAll(`g.pele-node[data-id="${id}"] [data-sketch] path[data-ink]`), (p) => p.getAttribute('stroke')));
    expect(strokes('B')).toContain('#ffd43b');
    expect(strokes('C')).toContain('#ff6b6b');
    // A has no colour of its own: the first colour in turn (blue).
    expect(strokes('A')).toContain('#74c0fc');
    // C's author fill is hatching in its stroke colour, over the page's ground, not the dark red block.
    const cPaths = Array.from(svg.querySelectorAll('g.pele-node[data-id="C"] [data-sketch] path'));
    expect(cPaths.some((p) => p.getAttribute('fill') === 'var(--background)')).toBe(true);
    expect(cPaths.some((p) => p.getAttribute('fill') === '#3a1416')).toBe(false);
    // Arrows: drawn by hand with a head, the engine's marker hidden.
    const edge = svg.querySelector('g.pele-edge[data-id="L_A_B_0"]')!;
    expect(edge.querySelectorAll('[data-sketch] path[data-ink]').length).toBeGreaterThanOrEqual(2);
    expect((edge.querySelector('.pele-marker') as SVGElement).style.getPropertyValue('opacity')).toBe('0');
  });

  test('a light page gets the deep form of each video colour', () => {
    const svg = parse(PELE);
    sketchDiagram(svg, { kind: 'mermaid', source: SOURCE, dark: false });
    const strokes = new Set(Array.from(svg.querySelectorAll('g.pele-node[data-id="B"] [data-sketch] path[data-ink]'), (p) => p.getAttribute('stroke')));
    expect(strokes).toContain(themedColour('#ffd43b', false));
    expect(themedColour('#ffd43b', false)).not.toBe('#ffd43b');
  });

  test('draws itself once: waiting the first time, whole when drawn before or when motion is reduced', () => {
    const source = `${SOURCE}\n%% once`;
    const first = parse(PELE);
    sketchDiagram(first, { kind: 'mermaid', source, dark: true });
    expect(first.getAttribute('data-plan-sketch')).toBe('pending');
    markSketchDrawn(sketchKey('mermaid', source));
    const again = parse(PELE);
    sketchDiagram(again, { kind: 'mermaid', source, dark: true });
    expect(again.getAttribute('data-plan-sketch')).toBe('done');

    globalThis.matchMedia = ((q: string) => ({ matches: q.includes('reduce') })) as unknown as typeof matchMedia;
    const calm = parse(PELE);
    sketchDiagram(calm, { kind: 'mermaid', source: `${SOURCE}\n%% calm`, dark: true });
    expect(calm.getAttribute('data-plan-sketch')).toBe('done');
  });
});

describe('node icons', () => {
  test('an icon name becomes room in the label, remembered by node id', () => {
    const { source, icons } = readNodeIcons('flowchart LR\n  MS[lucide:server Megaserver] --> R[(simple-icons:redis Cache)]\n  X[plain]');
    expect(source).toContain(`MS[${ICON_ROOM}Megaserver]`);
    expect(source).toContain(`R[(${ICON_ROOM}Cache)]`);
    expect(icons.get('MS')).toEqual({ kind: 'lucide', name: 'server' });
    expect(icons.get('R')).toEqual({ kind: 'logo', name: 'redis' });
    expect(icons.has('X')).toBe(false);
    expect(prepareDiagram('graph TD\n  A[lucide:bot Agent]', 'mermaid')).toContain(ICON_ROOM);
  });

  test('the icon is drawn in its node, beside the words', () => {
    const svg = parse(PELE.replace('<tspan x="0" y="-4.9">Plano de 400</tspan>', `<tspan x="0" y="-4.9">${ICON_ROOM}Plano de 400</tspan>`));
    sketchDiagram(svg, { kind: 'mermaid', source: SOURCE.replace('A[Plano', 'A[lucide:file-text Plano'), dark: true });
    const icon = svg.querySelector('g.pele-node[data-id="A"] [data-sketch-icon]');
    expect(icon).not.toBeNull();
    expect(icon!.querySelectorAll('[data-ink]').length).toBeGreaterThan(0);
  });
});

describe('a .excalidraw drawing', () => {
  test('learns to draw itself and keeps its parts', () => {
    const flow = readFileSync(join(import.meta.dir, 'fixtures', 'flow.excalidraw'), 'utf8');
    const svg = parse(drawingMarkup(flow)!);
    sketchDiagram(svg, { kind: 'excalidraw', source: flow, dark: true });
    expect(svg.querySelectorAll('path[data-ink]').length).toBeGreaterThan(10);
    expect(svg.querySelectorAll('[data-excalidraw-part]').length).toBeGreaterThan(4);
    expect(svg.querySelectorAll('[data-excalidraw-part][data-ink]').length).toBe(0);
  });
});

describe('pathEnd', () => {
  test('reads where a path ends and where it comes from', () => {
    expect(pathEnd('M144.77,60.89L185.77,60.89')).toMatchObject({ x: 185.77, y: 60.89, fromX: 144.77, fromY: 60.89 });
    expect(pathEnd('M0 0 C 10 0, 20 10, 20 20')).toMatchObject({ x: 20, y: 20, fromX: 20, fromY: 10 });
    expect(pathEnd('m 0 0 l 10 0 l 0 10')).toMatchObject({ x: 10, y: 10, fromX: 10, fromY: 0 });
    expect(pathEnd('nonsense')).toBeNull();
  });
});
