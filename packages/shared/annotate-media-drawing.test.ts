import { describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { annotateMediaFile } from './html-assets-node';

describe('annotateMediaFile: a Shows line drawing', () => {
  test('a .excalidraw beside a served document is JSON; beside no served document it is refused', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pev-drawing-'));
    try {
      const plan = join(dir, 'plan.md');
      writeFileSync(plan, 'Shows: [Flow](q1.excalidraw)');
      writeFileSync(join(dir, 'q1.excalidraw'), '{"type":"excalidraw","elements":[]}');
      const ok = annotateMediaFile('q1.excalidraw', dir, new Set([plan]));
      expect(ok).toMatchObject({ status: 200, contentType: 'application/json; charset=utf-8' });
      expect(annotateMediaFile('q1.excalidraw', dir, new Set()).status).toBe(403);
      expect(annotateMediaFile('q1.json', dir, new Set([plan])).status).toBe(403);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
