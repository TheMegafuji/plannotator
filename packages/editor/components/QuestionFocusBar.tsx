import React from 'react';
import type { FocusNextAction, FocusPosition } from '../questionFocus';
import { focusNextActionText } from '../questionFocus';

interface QuestionFocusBarProps {
  action: FocusNextAction;
  position: FocusPosition;
  /** The prose above the question, one short line; null draws none. */
  excerpt: string | null;
  onGo: (key: string) => void;
  onShowWholeDocument: () => void;
}

const STEP_FILL: Record<FocusPosition['steps'][number]['status'], string> = {
  answered: 'bg-success border-success',
  settled: 'bg-success border-success',
  skipped: 'bg-muted-foreground/40 border-muted-foreground/40',
  open: 'bg-transparent border-muted-foreground/60',
};

const BUTTON = 'rounded-md px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40 disabled:cursor-default';

/**
 * Question focus's bar above the lone question: the next action first, then
 * "Question N of M" with a dot per question, Previous / Next, and the prose
 * that leads to the question. Never an "accept" action: the choices stay the
 * person's to make in the card below.
 */
export const QuestionFocusBar: React.FC<QuestionFocusBarProps> = ({ action, position, excerpt, onGo, onShowWholeDocument }) => (
  <section
    aria-label="Question focus"
    data-focus-bar=""
    className="mx-auto mb-4 w-full max-w-[832px] rounded-xl border border-border bg-card px-4 py-3 text-card-foreground shadow-sm"
  >
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p data-focus-next-action={action.kind} role="status" className="text-lg font-semibold leading-snug">
        {focusNextActionText(action)}
      </p>
      {action.kind === 'go' && (
        <button type="button" onClick={() => onGo(action.key)} className={`${BUTTON} bg-primary text-primary-foreground hover:bg-primary/90`}>
          Go to question {action.number}
        </button>
      )}
    </div>
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
      <span data-focus-progress="" className="text-sm font-medium">
        Question {position.number} of {position.total}
      </span>
      <ol aria-hidden="true" className="flex items-center gap-1">
        {position.steps.map((step) => (
          <li
            key={step.key}
            className={`h-2.5 rounded-full border ${STEP_FILL[step.status]} ${step.current ? 'w-6' : 'w-2.5'}`}
          />
        ))}
      </ol>
      <span className="text-sm text-muted-foreground">{position.done} done</span>
      <span className="ml-auto flex items-center gap-1">
        <button
          type="button"
          disabled={!position.previousKey}
          onClick={() => position.previousKey && onGo(position.previousKey)}
          className={`${BUTTON} text-muted-foreground hover:bg-muted hover:text-foreground`}
        >
          Previous
        </button>
        <button
          type="button"
          disabled={!position.nextKey}
          onClick={() => position.nextKey && onGo(position.nextKey)}
          className={`${BUTTON} border border-border hover:bg-muted`}
        >
          Next
        </button>
      </span>
    </div>
    {excerpt && (
      <p data-focus-excerpt="" className="mt-2 border-t border-border pt-2 text-sm text-muted-foreground">
        {excerpt}
      </p>
    )}
    <button
      type="button"
      onClick={onShowWholeDocument}
      className="mt-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
    >
      Show the whole document
    </button>
  </section>
);
