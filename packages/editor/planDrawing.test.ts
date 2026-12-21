import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { drawingMarkup } from './planDrawing';

const flow = readFileSync(join(import.meta.dir, 'fixtures', 'flow.excalidraw'), 'utf8');

describe('drawingMarkup', () => {
  test('draws every shape and arrow hand-drawn, with one comment part each', () => {
    const svg = drawingMarkup(flow)!;
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('data-plan-drawing="hand-drawn"');
    const parts = [...svg.matchAll(/data-excalidraw-part="(\w+)" data-excalidraw-id="([^"]+)" data-excalidraw-label="([^"]*)"/g)];
    const nodes = parts.filter((p) => p[1] === 'node').map((p) => p[3]);
    const edges = parts.filter((p) => p[1] === 'edge').map((p) => p[3]);
    expect(nodes).toEqual(expect.arrayContaining(['Pacote', 'Worker', 'Fila Drama 3', 'Vídeo']));
    expect(edges).toContain('Pacote → Worker');
    expect(edges).toContain('fala');
    // A shape's own words take no part of their own.
    expect(parts.length).toBe(nodes.length + edges.length);
    expect(svg).toContain('font-family="Excalifont');
  });

  test('the default ink takes the page colour; the pain stays red; a fill is lighter than its stroke', () => {
    const svg = drawingMarkup(flow)!;
    expect(svg).toContain('stroke="var(--foreground)"');
    expect(svg).toContain('stroke="#e03131"');
    expect(svg).toMatch(/stroke="#4dabf7" stroke-width="[\d.]+" opacity="0.55"/);
    expect(svg).toContain('stroke-dasharray="8 10"');
    // Arrow labels ("fala", "minutos") on the paper's plate: two plates.
    expect(svg.match(/fill="var\(--background\)"/g)).toHaveLength(2);
  });

  test('the same file draws the same strokes (the seeds are the file’s)', () => {
    expect(drawingMarkup(flow)).toBe(drawingMarkup(flow));
    const file = JSON.parse(flow);
    file.elements[0].seed += 1;
    expect(drawingMarkup(JSON.stringify(file))).not.toBe(drawingMarkup(flow));
  });

  test('not a drawing, or nothing it draws: null', () => {
    expect(drawingMarkup('{}')).toBeNull();
    expect(drawingMarkup('not json')).toBeNull();
    expect(drawingMarkup(JSON.stringify({ type: 'excalidraw', elements: [{ id: 'a', type: 'freedraw' }] }))).toBeNull();
  });

  test('a label is data: markup in it is escaped', () => {
    const file = JSON.parse(flow);
    const text = file.elements.find((e: { type: string }) => e.type === 'text');
    text.text = '<script>x</script>';
    expect(drawingMarkup(JSON.stringify(file))).not.toContain('<script>');
  });
});
