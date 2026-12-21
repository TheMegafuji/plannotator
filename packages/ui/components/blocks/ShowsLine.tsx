/**
 * A `Shows:` line on its own, outside any question (a plan's overview clip at the top, a PR's summary): the same
 * player a question's `Shows:` recording gets, "Generating video…" included, or the picture it names. Without it
 * such a line is a relative link the browser cannot open.
 *
 * The host draws the look (`Viewer` `renderShowsLine`), since only it knows the folder the file sits in; the line
 * itself still reads as written under it, as the question card's does.
 */
import React from 'react';
import { lookKindOf } from './QuestionLooks';
import { QuestionRecording, SHOWS_LINE_RE, type QuestionRecordingClip } from './QuestionRecording';
import { getImageSrc } from '../ImageThumbnail';

export interface ShowsLineLook extends QuestionRecordingClip {
  kind: 'recording' | 'picture';
}

/**
 * The look a paragraph names when the whole paragraph is one `Shows:` line pointing at a recording (`.mp4`, `.webm`,
 * `.mov`, `.m4v`) or a picture (`.png`, `.jpg`, `.gif`, `.webp`, `.avif`, `.svg`). Null: any other paragraph, a
 * web page, a file of another kind (it stays a link) or a picture already written as one.
 */
export function showsLineLook(text: string): ShowsLineLook | null {
  if (text.includes('\n')) return null;
  const m = SHOWS_LINE_RE.exec(text);
  if (!m) return null;
  const kind = lookKindOf(m[2]!);
  if (kind !== 'recording' && kind !== 'picture') return null;
  // `Shows: ![name](a.png)` already draws as a picture inline; only the link form needs one.
  if (kind === 'picture' && /Shows:(?:[*_]{1,2})?\s*!\[/i.test(text)) return null;
  const why = m[3]!.replace(/^[-–—:]\s*/, '').trim();
  return { kind, src: m[2]!, label: m[1]!.trim(), ...(why ? { why } : {}) };
}

interface Props {
  look: ShowsLineLook;
  /** The folder relative paths resolve in: the document's, or the plan file's. */
  baseDir: string | undefined;
}

export const ShowsLine: React.FC<Props> = ({ look, baseDir }) => {
  if (look.kind === 'recording') {
    return (
      <div data-shows-line="recording" className="mb-2">
        <QuestionRecording clip={look} baseDir={baseDir} answerHint={false} />
      </div>
    );
  }
  const name = look.label || look.src.split('/').pop() || look.src;
  return (
    <figure data-shows-line="picture" className="m-0 mt-2 mb-2 w-full max-w-[560px]">
      <img
        src={getImageSrc(look.src, baseDir)}
        alt={name}
        loading="lazy"
        className="block max-h-[420px] w-auto max-w-full rounded-md border border-border"
      />
    </figure>
  );
};
