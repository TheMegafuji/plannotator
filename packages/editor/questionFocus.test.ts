/**
 * Question focus's stepping (`questionFocus.ts`).
 *
 * What regresses if this fails: the bar points at a question that is not the
 * next open one, "Question N of M" counts an answer whose question is gone,
 * the focused question jumps away while the person is still on it, or the
 * lone question loses the prose that explains it.
 */
import { describe, expect, test } from 'bun:test';
import type { QuestionPanelRow } from '@plannotator/ui/utils/questionAnswers';
import { focusedQuestionKey, focusExcerpt, focusNextAction, focusPosition } from './questionFocus';

const row = (key: string, status: QuestionPanelRow['status'], orphaned = false): QuestionPanelRow => ({
  key, prompt: key, status, hasNote: false, orphaned,
});

const rows = [row('a', 'answered'), row('b', 'open'), row('c', 'skipped'), row('d', 'open'), row('gone', 'answered', true)];

describe('focusedQuestionKey', () => {
  test('starts on the first open question', () => {
    expect(focusedQuestionKey(rows, null)).toBe('b');
  });
  test('stays on the current question once it is answered', () => {
    expect(focusedQuestionKey([row('a', 'answered'), row('b', 'answered')], 'b')).toBe('b');
  });
  test('leaves a question that is no longer in the document', () => {
    expect(focusedQuestionKey(rows, 'gone')).toBe('b');
  });
  test('no question: null', () => {
    expect(focusedQuestionKey([], null)).toBeNull();
  });
});

describe('focusPosition', () => {
  test('counts only the document questions', () => {
    const at = focusPosition(rows, 'b')!;
    expect([at.number, at.total, at.done, at.previousKey, at.nextKey]).toEqual([2, 4, 1, 'a', 'c']);
  });
});

describe('focusNextAction', () => {
  test('an open question: answer it', () => {
    expect(focusNextAction(rows, 'b')).toEqual({ kind: 'answer', number: 2, total: 4 });
  });
  test('an answered question: the next open one, wrapping', () => {
    expect(focusNextAction(rows, 'a')).toEqual({ kind: 'go', key: 'b', number: 2, total: 4 });
    expect(focusNextAction([row('a', 'open'), row('b', 'answered')], 'b')).toEqual({ kind: 'go', key: 'a', number: 1, total: 2 });
  });
  test('nothing open: send', () => {
    expect(focusNextAction([row('a', 'answered'), row('b', 'skipped')], 'a')).toEqual({ kind: 'send', total: 2 });
  });
});

describe('focusExcerpt', () => {
  const blocks = [
    { id: 'h', type: 'heading', content: 'Upload' },
    { id: 'p1', type: 'paragraph', content: 'The upload fails on **slow** links.' },
    { id: 'q1', type: 'directive', content: 'Which flow?' },
    { id: 'p2', type: 'paragraph', content: 'Retries cost money.' },
    { id: 'code', type: 'code', content: 'const x = 1' },
    { id: 'q2', type: 'directive', content: 'How many retries?' },
  ];
  const ids = new Set(['q1', 'q2']);
  test('the prose since the previous question, as plain words', () => {
    expect(focusExcerpt(blocks, 'q1', ids)).toBe('Upload: The upload fails on slow links.');
    expect(focusExcerpt(blocks, 'q2', ids)).toBe('Retries cost money.');
  });
  test('no prose before it: null', () => {
    expect(focusExcerpt([{ id: 'q', type: 'directive', content: '' }], 'q', new Set(['q']))).toBeNull();
  });
});
