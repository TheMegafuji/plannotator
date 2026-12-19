/**
 * Question focus (Settings → Display → One Question at a Time, `displayOptions.questionFocus`):
 * plan review and annotate show one question at a time under a bar that names
 * the next action and "Question N of M". Pure; the bar is
 * `components/QuestionFocusBar.tsx` and the App passes the focused key to the Viewer
 * as `onlyQuestionKey` (the Inbox's Decision mode seam).
 *
 * Nothing here answers: the next action is always a step the person takes
 * (answer this question, go to the next open one, send), never "accept the
 * recommendation".
 */

import { inboxDecisionExcerpt } from '@plannotator/shared/inbox/decisions';
import type { QuestionPanelRow } from '@plannotator/ui/utils/questionAnswers';

/** The rows focus mode steps through: the document's questions, in order. */
const liveRows = (rows: ReadonlyArray<QuestionPanelRow>): QuestionPanelRow[] => rows.filter((r) => !r.orphaned);

/**
 * The question to show: `current` while it is still a question of the
 * document, else the first open one, else the first one. Null when the
 * document has no question (focus mode then draws the whole document).
 */
export const focusedQuestionKey = (
  rows: ReadonlyArray<QuestionPanelRow>,
  current: string | null,
): string | null => {
  const live = liveRows(rows);
  if (live.length === 0) return null;
  if (current && live.some((r) => r.key === current)) return current;
  return (live.find((r) => r.status === 'open') ?? live[0]).key;
};

export interface FocusPosition {
  /** 1-based position of the focused question. */
  number: number;
  total: number;
  /** Answered or settled questions. */
  done: number;
  previousKey: string | null;
  nextKey: string | null;
  /** Each question's state, in order (the bar's dots). */
  steps: { key: string; status: QuestionPanelRow['status']; current: boolean }[];
}

export const focusPosition = (rows: ReadonlyArray<QuestionPanelRow>, key: string): FocusPosition | null => {
  const live = liveRows(rows);
  const index = live.findIndex((r) => r.key === key);
  if (index < 0) return null;
  return {
    number: index + 1,
    total: live.length,
    done: live.filter((r) => r.status === 'answered' || r.status === 'settled').length,
    previousKey: index > 0 ? live[index - 1].key : null,
    nextKey: index < live.length - 1 ? live[index + 1].key : null,
    steps: live.map((r, i) => ({ key: r.key, status: r.status, current: i === index })),
  };
};

/** What the person does next, as the bar's first line says it. */
export type FocusNextAction =
  | { kind: 'answer'; number: number; total: number }
  | { kind: 'go'; key: string; number: number; total: number }
  | { kind: 'send'; total: number };

/**
 * The focused question while it is open; once it is answered, skipped or
 * settled, the next open question after it (wrapping); when none is open,
 * sending the answers.
 */
export const focusNextAction = (rows: ReadonlyArray<QuestionPanelRow>, key: string): FocusNextAction => {
  const live = liveRows(rows);
  const total = live.length;
  const index = live.findIndex((r) => r.key === key);
  if (index >= 0 && live[index].status === 'open') return { kind: 'answer', number: index + 1, total };
  for (let step = 1; step <= total; step++) {
    const at = (Math.max(index, 0) + step) % total;
    if (live[at].status === 'open') return { kind: 'go', key: live[at].key, number: at + 1, total };
  }
  return { kind: 'send', total };
};

/** The words of the bar's first line. */
export const focusNextActionText = (action: FocusNextAction): string => {
  switch (action.kind) {
    case 'answer':
      return `Next: answer question ${action.number} of ${action.total}`;
    case 'go':
      return `Next: question ${action.number} of ${action.total}`;
    case 'send':
      return action.total === 1 ? 'Next: send your answer' : `Next: send your ${action.total} answers`;
  }
};

/** The block shape the excerpt reads. */
export interface FocusSourceBlock {
  id: string;
  type: string;
  content: string;
}

const PROSE_TYPES = new Set(['paragraph', 'heading', 'list-item', 'blockquote']);

/**
 * The prose between the previous question and this one (or the document's
 * start), as one short line (about 280 characters, cut at a sentence or a
 * word), so the lone question keeps its context. Null when there is none.
 */
export const focusExcerpt = (blocks: ReadonlyArray<FocusSourceBlock>, questionBlockId: string, questionBlockIds: ReadonlySet<string>): string | null => {
  const at = blocks.findIndex((b) => b.id === questionBlockId);
  if (at < 0) return null;
  const prose: string[] = [];
  for (let i = at - 1; i >= 0 && !questionBlockIds.has(blocks[i].id); i--) {
    // A heading keeps its mark so the excerpt sets it off ("Upload: The upload fails…").
    if (PROSE_TYPES.has(blocks[i].type)) prose.unshift(blocks[i].type === 'heading' ? `# ${blocks[i].content}` : blocks[i].content);
  }
  return prose.length > 0 ? inboxDecisionExcerpt(prose.join('\n\n')) : null;
};
