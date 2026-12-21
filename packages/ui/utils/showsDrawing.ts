/**
 * A `Shows:` line naming a `.excalidraw` drawing beside the document (`Shows: [Flow](q1.excalidraw) why`), drawn
 * in the page above the line or the question that carries it: the same hand-drawn picture an agent's video shows,
 * with each shape and arrow a part that takes a comment.
 *
 * Pure: the host reads the files (it knows their folder) and hands their text here; `withShowsDrawings` puts one
 * whole-file `excalidraw` block (the block the Viewer already draws, `diagramSourceLineOffset: 0`) before each
 * block whose line names a file it read. A file that is not a drawing within the caps is left out; the line stays
 * as written.
 */
import { isExcalidrawDrawable } from '@plannotator/core/excalidraw-file';
import { isQuestionDirectiveKind } from '@plannotator/core/question-block';
import { SHOWS_LINE_RE } from '../components/blocks/QuestionRecording';
import type { Block } from '../types';

/** The relative `.excalidraw` path a `Shows:` line names; null for any other line, a web address or an absolute path. */
export function showsDrawingOfLine(line: string): string | null {
  const m = SHOWS_LINE_RE.exec(line);
  if (!m) return null;
  const src = m[2]!;
  if (/^[a-z][a-z\d+.-]*:/i.test(src) || src.startsWith('/') || src.includes('\\')) return null;
  return /\.excalidraw$/i.test(src.split(/[?#]/)[0]!) ? src : null;
}

/** The drawing a block names: a paragraph that is one `Shows:` line, or a question's first drawing `Shows:` line. */
export function showsDrawingSrc(block: Block): string | null {
  if (block.type === 'paragraph') return block.content.includes('\n') ? null : showsDrawingOfLine(block.content);
  if (block.type === 'directive' && isQuestionDirectiveKind(block.directiveKind)) {
    for (const line of block.content.split('\n')) {
      const src = showsDrawingOfLine(line);
      if (src) return src;
    }
  }
  return null;
}

/** Every drawing the blocks name, once each, in document order. */
export function showsDrawingSrcs(blocks: readonly Block[]): string[] {
  const srcs = new Set<string>();
  for (const block of blocks) {
    const src = showsDrawingSrc(block);
    if (src) srcs.add(src);
  }
  return [...srcs];
}

/** The id of the drawing block put before `blockId`. */
export const showsDrawingBlockId = (blockId: string): string => `${blockId}-drawing`;

/**
 * The blocks with each read drawing before the block that names it. `drawings` maps a `Shows:` path to the file's
 * text; a path missing from it (not read yet, or unreadable) adds nothing. The same list comes back when nothing
 * is added, so a memo keyed on it stays put.
 */
export function withShowsDrawings(blocks: Block[], drawings: ReadonlyMap<string, string>): Block[] {
  if (drawings.size === 0) return blocks;
  let added = false;
  const out: Block[] = [];
  for (const block of blocks) {
    const src = showsDrawingSrc(block);
    const text = src ? drawings.get(src) : undefined;
    if (text !== undefined && isExcalidrawDrawable(text)) {
      added = true;
      out.push({
        id: showsDrawingBlockId(block.id),
        type: 'code',
        content: text,
        language: 'excalidraw',
        order: block.order,
        startLine: block.startLine,
        sourceLineCount: 1,
        diagramSourceLineOffset: 0,
        showsDrawingFor: block.id,
      });
    }
    out.push(block);
  }
  return added ? out : blocks;
}
