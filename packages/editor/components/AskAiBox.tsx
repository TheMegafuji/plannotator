/**
 * "Ask AI" on the plan page (Plano em Vídeo fork): about the question on screen or the whole plan. The answer
 * streams from `/api/pev/perguntar` (the key stays on the local server), its first line is the answer, and each
 * `[Fn]` opens the excerpt it came from. It never answers a question card: the answer can only become a note.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircleQuestion, NotebookPen, X } from 'lucide-react';
import {
  ASK_AI_PATH,
  ASK_AI_TEXT,
  type AnswerPart,
  type AskAiLang,
  type AskAiSource,
  answerLines,
  answerParts,
  askAiNote,
  readAskAiLines,
  sourceLabel,
  tokens,
} from '../askAi';
import { playPlanSound } from '../planSounds';

interface AskAiBoxProps {
  /** The question on screen (focus mode), or null for the whole plan only. */
  question: { number: number; prompt: string } | null;
  /** Adds the note that rides the next send (a global comment). */
  onNote: (text: string) => void;
}

interface Answer {
  pergunta: string;
  n?: number;
  text: string;
  sources: AskAiSource[];
  warning?: string;
  error?: string;
  done: boolean;
  noBasis: boolean;
  model?: string;
  usage?: { entrada: number; saida: number };
  noted: boolean;
}

export const AskAiBox: React.FC<AskAiBoxProps> = ({ question, onNote }) => {
  const [lang, setLang] = useState<AskAiLang | null>(null);
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<'question' | 'plan'>('question');
  const [draft, setDraft] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(ASK_AI_PATH)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (alive && j?.ligado) setLang(j.idioma === 'en' ? 'en' : 'pt-BR');
      })
      .catch(() => {});
    return () => {
      alive = false;
      abortRef.current?.abort();
    };
  }, []);

  const onQuestion = scope === 'question' && question !== null;

  const ask = useCallback(async () => {
    const pergunta = draft.trim();
    if (pergunta.length < 2 || !lang) return;
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    const n = onQuestion ? question!.number : undefined;
    let current: Answer = { pergunta, n, text: '', sources: [], done: false, noBasis: false, noted: false };
    setAnswer(current);
    setShown(null);
    const update = (patch: Partial<Answer>) => {
      current = { ...current, ...patch };
      setAnswer(current);
    };
    try {
      const r = await fetch(ASK_AI_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(onQuestion ? { pergunta, n, enunciado: question!.prompt.slice(0, 600) } : { pergunta }),
        signal: abort.signal,
      });
      if (!r.ok || !r.body) throw new Error(String(r.status));
      const reader = r.body.getReader();
      const decoder = new TextDecoder();
      let rest = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const read = readAskAiLines(rest + decoder.decode(value, { stream: true }));
        rest = read.rest;
        for (const ev of read.events) {
          if (ev.tipo === 'fontes') update({ sources: ev.fontes });
          else if (ev.tipo === 'aviso') update({ warning: ev.mensagem });
          else if (ev.tipo === 'texto') update({ text: current.text + ev.delta });
          else if (ev.tipo === 'erro') update({ error: ev.mensagem, done: true });
          else if (ev.tipo === 'fim') {
            update({ done: true, noBasis: ev.semContexto, model: ev.modelo, usage: ev.uso });
            playPlanSound('ready');
          }
        }
      }
      if (!current.done) update({ done: true });
    } catch (error) {
      if (!abort.signal.aborted) update({ error: error instanceof Error ? error.message : String(error), done: true });
    }
  }, [draft, lang, onQuestion, question]);

  if (!lang) return null;
  const t = ASK_AI_TEXT[lang];

  if (!open) {
    return (
      <button
        type="button"
        data-ask-ai-open=""
        onClick={() => setOpen(true)}
        className="mx-auto mb-4 flex w-full max-w-[832px] items-center gap-2 rounded-xl border border-dashed border-border px-4 py-2 text-left text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
      >
        <MessageCircleQuestion className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t.open(question?.number)}
      </button>
    );
  }

  const bySource = new Map((answer?.sources ?? []).map((s) => [s.id, s]));
  const cite = (id: string, key: number) => {
    const s = bySource.get(id);
    return (
      <button
        key={key}
        type="button"
        data-ask-ai-cite={id}
        disabled={!s}
        title={s ? sourceLabel(s) : undefined}
        onClick={() => setShown((v) => (v === id ? null : id))}
        className={`mx-0.5 rounded px-1 align-baseline font-mono text-[11px] ${shown === id ? 'bg-primary text-primary-foreground' : 'bg-primary/15 text-primary hover:bg-primary/25'}`}
      >
        {id}
      </button>
    );
  };
  const renderParts = (parts: AnswerPart[]) =>
    parts.map((p, i) => (p.kind === 'cite' ? cite(p.id, i) : <React.Fragment key={i}>{p.text}</React.Fragment>));
  const lines = answer ? answerLines(answer.text) : null;
  const cited = answer
    ? [...new Set([...answer.text.matchAll(/\[(F\d+)\]/g)].map((m) => m[1]))].flatMap((id) => bySource.get(id) ?? [])
    : [];
  const shownSource = shown ? bySource.get(shown) : undefined;

  return (
    <section
      aria-label={t.title}
      data-ask-ai=""
      className="mx-auto mb-4 w-full max-w-[832px] rounded-xl border border-border bg-card px-4 py-3 text-card-foreground shadow-sm"
    >
      <div className="flex items-center gap-2">
        <MessageCircleQuestion className="h-4 w-4 text-primary" aria-hidden="true" />
        <h2 className="text-sm font-semibold">{t.title}</h2>
        {question && (
          <div role="tablist" className="ml-2 flex rounded-md border border-border p-0.5 text-xs">
            {(['question', 'plan'] as const).map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={scope === s}
                data-ask-ai-scope={s}
                onClick={() => setScope(s)}
                className={`rounded px-2 py-0.5 ${scope === s ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {s === 'question' ? t.aboutQuestion(question.number) : t.aboutPlan}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          aria-label="Close"
          onClick={() => setOpen(false)}
          className="ml-auto rounded p-1 text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <input
          data-ask-ai-input=""
          value={draft}
          maxLength={1000}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t.placeholder}
          className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
        <button
          type="submit"
          disabled={draft.trim().length < 2 || (answer !== null && !answer.done)}
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
        >
          {answer && !answer.done ? t.asking : t.ask}
        </button>
      </form>

      {answer && (
        <div data-ask-ai-answer={answer.done ? 'done' : 'streaming'} className="mt-3 text-sm" aria-live="polite">
          {answer.warning && <p className="mb-1 text-xs text-muted-foreground">{answer.warning}</p>}
          {answer.noBasis && (
            <p data-ask-ai-no-basis="" className="mb-1 inline-block rounded bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning">
              {t.noBasis}
            </p>
          )}
          {lines && lines.first ? (
            <>
              <p data-ask-ai-first="" className="text-base font-semibold leading-snug">
                {renderParts(answerParts(lines.first))}
              </p>
              {lines.rest.length > 0 && (
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                  {lines.rest.map((l, i) => (
                    <li key={i}>{renderParts(answerParts(l))}</li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            !answer.error && <p className="text-muted-foreground">{t.asking}</p>
          )}
          {answer.error && (
            <p data-ask-ai-error="" className="text-destructive">
              {t.failed}: {answer.error}
            </p>
          )}

          {cited.length > 0 && (
            <div data-ask-ai-sources="" className="mt-2 flex flex-wrap items-center gap-1 text-xs">
              <span className="text-muted-foreground">{t.sources}:</span>
              {cited.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  data-ask-ai-source={s.id}
                  onClick={() => setShown((v) => (v === s.id ? null : s.id))}
                  className={`rounded border px-1.5 py-0.5 font-mono ${shown === s.id ? 'border-primary text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}
                >
                  {s.id} {sourceLabel(s)}
                </button>
              ))}
            </div>
          )}
          {shownSource && (
            <blockquote
              data-ask-ai-excerpt={shownSource.id}
              className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border-l-2 border-primary bg-muted/40 px-3 py-2 font-mono text-xs"
            >
              <span className="mb-1 block font-sans font-semibold">
                {sourceLabel(shownSource)}
                {shownSource.o_que ? ` · ${shownSource.o_que}` : ''}
              </span>
              {shownSource.texto}
            </blockquote>
          )}

          {answer.done && !answer.error && answer.text.trim() && (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <button
                type="button"
                data-ask-ai-note=""
                disabled={answer.noted}
                onClick={() => {
                  onNote(askAiNote(lang, { pergunta: answer.pergunta, n: answer.n }, answer.text, cited));
                  setAnswer({ ...answer, noted: true });
                }}
                className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:text-foreground disabled:opacity-60"
              >
                <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
                {answer.noted ? t.noted : t.note}
              </button>
              {answer.model && answer.usage && (
                <span data-ask-ai-usage="">
                  {answer.model} · {tokens(answer.usage.entrada)} → {tokens(answer.usage.saida)} tokens
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
