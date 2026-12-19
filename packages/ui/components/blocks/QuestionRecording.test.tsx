import { afterEach, describe, expect, test } from 'bun:test';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { parseQuestionBlock } from '@plannotator/core/question-block';
import { QuestionRecording, questionRecording, RECORDING_RECHECK_MS } from './QuestionRecording';

const hasDom = typeof document !== 'undefined';
const BASE = '/plans/today';

describe('questionRecording', () => {
  test('plan review reads a Shows recording from its context line; a picture is not one', () => {
    const body = ['Which upload flow?', 'Shows: [The failing upload](q1.mp4) at 0:42', '- [ ] Retry', '- [ ] Fail fast'].join('\n');
    const parsed = parseQuestionBlock('question', body, { contractLines: false });
    expect(parsed && questionRecording(parsed)).toEqual({ src: 'q1.mp4', label: 'The failing upload', why: 'at 0:42' });
    const picture = parseQuestionBlock('question', ['Which look?', 'Shows: ![Today](today.png)', '- [ ] A', '- [ ] B'].join('\n'), { contractLines: false });
    expect(picture && questionRecording(picture)).toBeNull();
  });
});

describe.if(hasDom)('QuestionRecording', () => {
  let root: Root | undefined;
  let host: HTMLElement | undefined;
  const realFetch = globalThis.fetch;
  const realSetTimeout = globalThis.setTimeout;

  afterEach(async () => {
    globalThis.fetch = realFetch;
    globalThis.setTimeout = realSetTimeout;
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  test('a clip not written yet reads "Generating video…" and becomes the player once it is there', async () => {
    let written = false;
    const asked: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return new Response(written ? 'x' : 'Video unavailable', { status: written ? 206 : 404 });
    }) as unknown as typeof fetch;
    const later: Array<() => void> = [];
    globalThis.setTimeout = ((fn: () => void, ms?: number) => {
      if (ms === RECORDING_RECHECK_MS) { later.push(fn); return 0; }
      return realSetTimeout(fn, ms);
    }) as unknown as typeof setTimeout;

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root?.render(<QuestionRecording clip={{ src: 'q1.mp4', label: 'Upload' }} baseDir={BASE} />));
    expect(host.querySelector('[data-question-recording="generating"]')?.textContent).toContain('Generating video');
    expect(host.querySelector('video')).toBeNull();
    expect(asked[0]).toBe(`/api/annotate-media?path=q1.mp4&base=${encodeURIComponent(BASE)}`);

    written = true;
    await act(async () => { later.shift()?.(); });
    const video = host.querySelector('video');
    expect(video?.getAttribute('src')).toBe(asked[0]);
    expect(host.querySelector('[data-question-recording="generating"]')).toBeNull();
  });

  test('a refused clip (no plan file to play beside) draws nothing and is not asked again', async () => {
    let calls = 0;
    globalThis.fetch = (async () => { calls += 1; return new Response('Video unavailable', { status: 403 }); }) as unknown as typeof fetch;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root?.render(<QuestionRecording clip={{ src: 'q1.mp4', label: 'Upload' }} baseDir={BASE} />));
    expect(host.innerHTML).toBe('');
    expect(calls).toBe(1);
  });
});
