import { afterEach, describe, expect, test } from 'bun:test';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BlockRenderer } from '../BlockRenderer';
import { RECORDING_RECHECK_MS } from './QuestionRecording';
import { ShowsLine, showsLineLook } from './ShowsLine';
import type { Block } from '../../types';

const hasDom = typeof document !== 'undefined';
const BASE = '/plans/today';

describe('showsLineLook', () => {
  test('a paragraph that is one Shows line names its recording or picture; anything else stays a link', () => {
    expect(showsLineLook('Shows: [Overview](overview.mp4) watch first')).toEqual({ kind: 'recording', src: 'overview.mp4', label: 'Overview', why: 'watch first' });
    expect(showsLineLook('**Shows:** [Before](shots/before.png)')).toEqual({ kind: 'picture', src: 'shots/before.png', label: 'Before' });
    expect(showsLineLook('Shows: [The PR](https://github.com/o/r/pull/3)')).toBeNull();
    expect(showsLineLook('Shows: [Log](run.log)')).toBeNull();
    expect(showsLineLook('See [Overview](overview.mp4)')).toBeNull();
    expect(showsLineLook('Shows: ![Before](before.png)')).toBeNull();
    expect(showsLineLook('Shows: [A](a.mp4)\nand more')).toBeNull();
  });
});

describe.if(hasDom)('a Shows line outside a question', () => {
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

  const paragraph = (content: string): Block => ({ id: 'b1', type: 'paragraph', content, order: 0, startLine: 1 } as Block);

  test('reads "Generating video…" until the clip is written, then plays it through annotate-media, above the line', async () => {
    let written = false;
    globalThis.fetch = (async () => new Response(written ? 'x' : 'Video unavailable', { status: written ? 206 : 404 })) as unknown as typeof fetch;
    const later: Array<() => void> = [];
    globalThis.setTimeout = ((fn: () => void, ms?: number) => {
      if (ms === RECORDING_RECHECK_MS) { later.push(fn); return 0; }
      return realSetTimeout(fn, ms);
    }) as unknown as typeof setTimeout;

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const block = paragraph('Shows: [Overview](overview.mp4)');
    await act(async () => root?.render(
      <BlockRenderer block={block} renderShowsLine={(look) => <ShowsLine look={look} baseDir={BASE} />} />,
    ));
    expect(host.querySelector('[data-question-recording="generating"]')?.textContent).toContain('Generating video');
    // The line still reads as written under the look.
    expect(host.querySelector('[data-block-id="b1"]')?.textContent).toContain('Overview');

    written = true;
    await act(async () => { later.shift()?.(); });
    expect(host.querySelector('video[controls]')?.getAttribute('src')).toBe(`/api/annotate-media?path=overview.mp4&base=${encodeURIComponent(BASE)}`);
  });

  test('a picture draws as an image beside the document, and without a host the line is left alone', async () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const block = paragraph('Shows: [Before](before.png)');
    await act(async () => root?.render(
      <BlockRenderer block={block} renderShowsLine={(look) => <ShowsLine look={look} baseDir={BASE} />} />,
    ));
    const img = host.querySelector('[data-shows-line="picture"] img');
    expect(img?.getAttribute('src')).toContain('before.png');
    expect(img?.getAttribute('alt')).toBe('Before');

    await act(async () => root?.render(<BlockRenderer block={block} />));
    expect(host.querySelector('[data-shows-line]')).toBeNull();
  });
});
