/**
 * The plan page's "Ask AI" box (Plano em Vídeo fork): pure helpers. The server route is `/api/pev/perguntar`
 * (packages/server/pev-ask.ts); it streams NDJSON events, one per line. The box is
 * `components/AskAiBox.tsx`. Nothing here answers a question or picks an option: an answer can only become a
 * note that rides the next send.
 */

export const ASK_AI_PATH = '/api/pev/perguntar';

export interface AskAiSource {
  id: string;
  arquivo: string;
  de: number;
  ate: number;
  o_que?: string;
  texto: string;
}

export type AskAiEvent =
  | { tipo: 'fontes'; fontes: AskAiSource[]; fora: number }
  | { tipo: 'aviso'; mensagem: string }
  | { tipo: 'texto'; delta: string }
  | { tipo: 'fim'; modelo: string; uso: { entrada: number; saida: number }; citadas: string[]; semContexto: boolean }
  | { tipo: 'erro'; mensagem: string };

/** Splits a stream chunk into complete NDJSON events; returns the events and the unfinished tail. */
export function readAskAiLines(buffer: string): { events: AskAiEvent[]; rest: string } {
  const lines = buffer.split('\n');
  const rest = lines.pop() ?? '';
  const events: AskAiEvent[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      events.push(JSON.parse(line) as AskAiEvent);
    } catch {
      // a broken line is skipped, never shown
    }
  }
  return { events, rest };
}

/** An answer line cut into text and `[Fn]` citations, so each citation becomes a button. */
export type AnswerPart = { kind: 'text'; text: string } | { kind: 'cite'; id: string };

export function answerParts(line: string): AnswerPart[] {
  const parts: AnswerPart[] = [];
  let at = 0;
  for (const m of line.matchAll(/\[(F\d+)\]/g)) {
    if (m.index! > at) parts.push({ kind: 'text', text: line.slice(at, m.index) });
    parts.push({ kind: 'cite', id: m[1] });
    at = m.index! + m[0].length;
  }
  if (at < line.length) parts.push({ kind: 'text', text: line.slice(at) });
  return parts;
}

/** The answer's first line (the answer itself) and the rest, without the leading "- ". */
export function answerLines(text: string): { first: string; rest: string[] } {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return { first: lines[0] ?? '', rest: lines.slice(1).map((l) => l.replace(/^[-*•]\s*/, '')) };
}

/** "arquivo:12-30" for a source chip. */
export const sourceLabel = (s: AskAiSource): string =>
  `${s.arquivo}:${s.de === s.ate ? s.de : `${s.de}-${s.ate}`}`;

/** "1.2k" for token counts. */
export const tokens = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

export type AskAiLang = 'pt-BR' | 'en';

export const ASK_AI_TEXT: Record<AskAiLang, {
  title: string;
  open: (n?: number) => string;
  aboutQuestion: (n: number) => string;
  aboutPlan: string;
  placeholder: string;
  ask: string;
  asking: string;
  sources: string;
  noBasis: string;
  note: string;
  noted: string;
  notePrefix: (n?: number) => string;
  answerPrefix: string;
  failed: string;
  left: (n: number) => string;
}> = {
  'pt-BR': {
    title: 'Perguntar à IA',
    open: (n) => (n ? `Dúvida? Pergunte à IA sobre a pergunta ${n}` : 'Dúvida? Pergunte à IA sobre o plano'),
    aboutQuestion: (n) => `Pergunta ${n}`,
    aboutPlan: 'O plano todo',
    placeholder: 'Ex.: por que a opção B é pior? Isso quebra o kiosk?',
    ask: 'Perguntar',
    asking: 'Lendo o plano…',
    sources: 'De onde veio',
    noBasis: 'O plano não sustenta essa resposta',
    note: 'Mandar como nota ao agente',
    noted: 'Vira nota: vai junto quando você enviar',
    notePrefix: (n) => (n ? `Perguntei à IA (pergunta ${n}):` : 'Perguntei à IA:'),
    answerPrefix: 'Resposta da IA:',
    failed: 'A IA não respondeu',
    left: (n) => `${n} trechos ficaram de fora pelo tamanho`,
  },
  en: {
    title: 'Ask AI',
    open: (n) => (n ? `Unsure? Ask AI about question ${n}` : 'Unsure? Ask AI about the plan'),
    aboutQuestion: (n) => `Question ${n}`,
    aboutPlan: 'Whole plan',
    placeholder: 'E.g. why is option B worse? Does this break the kiosk?',
    ask: 'Ask',
    asking: 'Reading the plan…',
    sources: 'Where this came from',
    noBasis: 'The plan does not back this answer',
    note: 'Send as a note to the agent',
    noted: 'Now a note: it goes with your send',
    notePrefix: (n) => (n ? `I asked the AI (question ${n}):` : 'I asked the AI:'),
    answerPrefix: 'AI answer:',
    failed: 'The AI did not answer',
    left: (n) => `${n} excerpts left out for size`,
  },
};

/** The note that goes back to the agent: the question, the answer and the sources it cited. */
export function askAiNote(
  lang: AskAiLang,
  q: { pergunta: string; n?: number },
  answer: string,
  cited: AskAiSource[],
): string {
  const t = ASK_AI_TEXT[lang];
  const from = cited.length ? `\n(${cited.map((s) => `${s.id} ${sourceLabel(s)}`).join(', ')})` : '';
  return `${t.notePrefix(q.n)} ${q.pergunta.trim()}\n${t.answerPrefix} ${answer.trim()}${from}`;
}
