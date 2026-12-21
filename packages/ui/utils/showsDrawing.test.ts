import { describe, expect, test } from 'bun:test';
import type { Block } from '../types';
import { showsDrawingOfLine, showsDrawingSrc, showsDrawingSrcs, withShowsDrawings } from './showsDrawing';

const drawing = JSON.stringify({ type: 'excalidraw', elements: [{ id: 'n-A', type: 'rectangle' }] });
const para = (id: string, content: string, startLine = 1): Block => ({ id, type: 'paragraph', content, order: startLine, startLine });
const question = (id: string, content: string): Block => ({ id, type: 'directive', directiveKind: 'question', content, order: 9, startLine: 9 });

describe('showsDrawingOfLine', () => {
  test('a relative .excalidraw named by a Shows line', () => {
    expect(showsDrawingOfLine('Shows: [Flow](q1.excalidraw) click a box')).toBe('q1.excalidraw');
    expect(showsDrawingOfLine('**Shows:** [Flow](dir/q1.EXCALIDRAW)')).toBe('dir/q1.EXCALIDRAW');
  });
  test('anything else is not a drawing', () => {
    for (const line of ['Shows: [v](q1.mp4)', 'Shows: [f](https://x.test/a.excalidraw)', 'Shows: [f](/abs/a.excalidraw)', '[f](q1.excalidraw)', 'Shows: [f](C:\\a.excalidraw)']) {
      expect(showsDrawingOfLine(line)).toBeNull();
    }
  });
});

describe('showsDrawingSrc', () => {
  test('a lone paragraph, or the first drawing line of a question', () => {
    expect(showsDrawingSrc(para('p', 'Shows: [Flow](a.excalidraw)'))).toBe('a.excalidraw');
    expect(showsDrawingSrc(para('p', 'Intro\nShows: [Flow](a.excalidraw)'))).toBeNull();
    expect(showsDrawingSrc(question('q', 'Which?\nShows: [Video](q1.mp4)\nShows: [Flow](q1.excalidraw) why\n- [ ] A'))).toBe('q1.excalidraw');
    expect(showsDrawingSrc({ ...question('n', 'Shows: [Flow](a.excalidraw)'), directiveKind: 'note' })).toBeNull();
  });
  test('srcs once each, in order', () => {
    expect(showsDrawingSrcs([para('a', 'Shows: [x](b.excalidraw)'), para('b', 'Shows: [x](a.excalidraw)'), para('c', 'Shows: [x](b.excalidraw)')])).toEqual(['b.excalidraw', 'a.excalidraw']);
  });
});

describe('withShowsDrawings', () => {
  const blocks = [para('p1', 'Text'), question('q1', 'Which?\nShows: [Flow](q1.excalidraw)\n- [ ] A')];
  test('a read drawing goes before the block naming it, as a whole-file excalidraw block', () => {
    const out = withShowsDrawings(blocks, new Map([['q1.excalidraw', drawing]]));
    expect(out.map((b) => b.id)).toEqual(['p1', 'q1-drawing', 'q1']);
    expect(out[1]).toMatchObject({ type: 'code', language: 'excalidraw', content: drawing, diagramSourceLineOffset: 0, showsDrawingFor: 'q1', startLine: 9 });
  });
  test('nothing read, or not a drawing: the same list', () => {
    expect(withShowsDrawings(blocks, new Map())).toBe(blocks);
    expect(withShowsDrawings(blocks, new Map([['q1.excalidraw', '{"type":"other"}']]))).toBe(blocks);
    expect(withShowsDrawings(blocks, new Map([['other.excalidraw', drawing]]))).toBe(blocks);
  });
});
