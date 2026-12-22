/**
 * A question's `Shows:` recording in plan review and annotate (`questionContractLines` off): a player under the
 * prompt, so the person can watch the clip the question is about before they pick. The clip may not exist yet (an
 * agent still rendering it): the card says "Generating video…" and turns into the player on its own once the file
 * is there. Nothing waits on it: the choices answer the same whether the clip was watched, is still coming or
 * never comes.
 *
 * The file plays through the servers' `/api/annotate-media` (Range, so it seeks), beside the document or the plan
 * file. A 404 there is "not written yet" and is asked again; any other refusal (no plan file, outside the folder)
 * draws nothing, and the `Shows:` line stays the link it always was.
 */
import React, { useEffect, useRef, useState } from 'react';
import type { ParsedQuestion } from '@plannotator/core/question-block';
import { playUiSound } from '../../utils/uiSounds';
import { lookKindOf } from './QuestionLooks';

export interface QuestionRecordingClip {
  src: string;
  label: string;
  /** The words after the link on its `Shows:` line. */
  why?: string;
}

// `Shows: [name](clip.mp4) why` or `Shows: ![name](clip.mp4) why`, bold marks allowed around the field name.
export const SHOWS_LINE_RE = /^\s*(?:[*_]{1,2})?Shows:(?:[*_]{1,2})?\s*!?\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?\s*\)\s*(.*)$/i;

/**
 * The question's first `Shows:` recording (`.mp4`, `.webm`, `.mov`, `.m4v`), read from its parsed `shows` when the
 * card reads contract lines and from its context lines when it does not (plan review, annotate). Null: none.
 */
export function questionRecording(question: ParsedQuestion): QuestionRecordingClip | null {
  const looks = question.looks ?? (question.shows ? [question.shows] : []);
  const parsed = looks.find((look) => lookKindOf(look.src) === 'recording');
  if (parsed) return { src: parsed.src, label: parsed.label, ...(parsed.why ? { why: parsed.why } : {}) };
  for (const line of question.context.split('\n')) {
    const m = SHOWS_LINE_RE.exec(line);
    if (!m || lookKindOf(m[2]!) !== 'recording') continue;
    const why = m[3]!.replace(/^[-–—:]\s*/, '').trim();
    return { src: m[2]!, label: m[1]!.trim(), ...(why ? { why } : {}) };
  }
  return null;
}

/** Where the clip plays from: a web address as written, a relative path through `/api/annotate-media`. */
export function questionRecordingUrl(src: string, baseDir: string | undefined): string | null {
  if (/^https?:\/\//i.test(src)) return src;
  if (!baseDir || /^[a-z][a-z\d+.-]*:/i.test(src) || src.startsWith('/')) return null;
  return `/api/annotate-media?path=${encodeURIComponent(src)}&base=${encodeURIComponent(baseDir)}`;
}

export type QuestionRecordingState = 'checking' | 'generating' | 'ready' | 'unavailable';

/** What one look at the file says: there (200, 206), not written yet (404), or refused for good. */
export function recordingStateOf(status: number): QuestionRecordingState {
  if (status === 200 || status === 206) return 'ready';
  return status === 404 ? 'generating' : 'unavailable';
}

/** How often a clip that is still being made is looked for again. */
export const RECORDING_RECHECK_MS = 2000;

interface Props {
  clip: QuestionRecordingClip;
  /** The folder relative paths resolve in: the document's, or the plan file's. */
  baseDir: string | undefined;
  /** "You can answer now." under "Generating video…": off for a clip that is not a question's (`ShowsLine`). */
  answerHint?: boolean;
}

export const QuestionRecording: React.FC<Props> = ({ clip, baseDir, answerHint = true }) => {
  const url = questionRecordingUrl(clip.src, baseDir);
  const [state, setState] = useState<QuestionRecordingState>(() => (url && /^https?:/i.test(url) ? 'ready' : 'checking'));
  // Bumped when the player cannot read the file (still being written): look again, after a pause.
  const [attempt, setAttempt] = useState(0);
  // Whether this card has shown "Generating video…": only a clip that arrives while the page is open pops.
  const waitedRef = useRef(false);

  useEffect(() => {
    if (!url || /^https?:/i.test(url)) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      // One byte: enough to know the file is there, without loading the clip twice.
      fetch(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store' })
        .then((res) => recordingStateOf(res.status), () => 'generating' as const)
        .then((next) => {
          if (!alive) return;
          // The clip that was being made is here: a short pop as it turns into the player.
          if (next === 'ready' && waitedRef.current) playUiSound('ready');
          if (next === 'generating') waitedRef.current = true;
          setState(next);
          if (next === 'generating') timer = setTimeout(look, RECORDING_RECHECK_MS);
        });
    };
    if (attempt === 0) look();
    else timer = setTimeout(look, RECORDING_RECHECK_MS);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [url, attempt]);

  if (!url || state === 'unavailable' || state === 'checking') return null;
  const name = clip.label || clip.src.split('/').pop() || clip.src;
  if (state === 'generating') {
    return (
      <div
        role="status"
        aria-live="polite"
        data-question-recording="generating"
        className="mt-2 flex aspect-video w-full max-w-[560px] flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-border bg-muted/40 px-4 text-center"
      >
        <span className="flex items-center gap-2 text-[13px] font-medium text-foreground">
          <span aria-hidden="true" className="h-3 w-3 animate-spin rounded-full border-2 border-muted-foreground/40 border-t-foreground motion-reduce:animate-none" />
          Generating video…
        </span>
        <span className="text-[12px] text-muted-foreground">{name} plays here once it is ready.{answerHint ? ' You can answer now.' : ''}</span>
      </div>
    );
  }
  return (
    // The `Shows:` line under it still reads as written (name and reason), so the player carries no caption.
    <figure className="m-0 mt-2 w-full max-w-[560px]" data-question-recording="ready">
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        aria-label={name}
        className="block aspect-video w-full rounded-md border border-border bg-black"
        onError={() => {
          if (/^https?:/i.test(url)) return;
          setState('generating');
          setAttempt((n) => n + 1);
        }}
      />
    </figure>
  );
};
