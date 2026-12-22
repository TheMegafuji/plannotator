import { describe, expect, test } from 'bun:test';
import { answerLines, answerParts, askAiNote, readAskAiLines } from './askAi';

describe('Ask AI helpers', () => {
  // A chunk boundary inside a line must not drop or break an event (the answer would lose words).
  test('readAskAiLines keeps the unfinished line for the next chunk', () => {
    const a = readAskAiLines('{"tipo":"texto","delta":"Sim"}\n{"tipo":"te');
    expect(a.events).toEqual([{ tipo: 'texto', delta: 'Sim' }]);
    const b = readAskAiLines(`${a.rest}xto","delta":" [F2]"}\n`);
    expect(b.events).toEqual([{ tipo: 'texto', delta: ' [F2]' }]);
    expect(b.rest).toBe('');
  });

  // Each citation must become its own clickable part, the text around it unchanged.
  test('answerParts cuts citations out of the first line', () => {
    expect(answerParts('Porque X [F2] e Y [F10].')).toEqual([
      { kind: 'text', text: 'Porque X ' },
      { kind: 'cite', id: 'F2' },
      { kind: 'text', text: ' e Y ' },
      { kind: 'cite', id: 'F10' },
      { kind: 'text', text: '.' },
    ]);
    expect(answerLines('Resposta [F1].\n\n- um\n- dois')).toEqual({ first: 'Resposta [F1].', rest: ['um', 'dois'] });
  });

  // The note the agent receives carries the question, the answer and where it came from.
  test('askAiNote names the question and the sources', () => {
    const note = askAiNote('pt-BR', { pergunta: 'Quebra o kiosk?', n: 2 }, 'Não [F1].', [
      { id: 'F1', arquivo: 'contexto/plano-completo.md', de: 3, ate: 9, texto: '' },
    ]);
    expect(note).toBe(
      'Perguntei à IA (pergunta 2): Quebra o kiosk?\nResposta da IA: Não [F1].\n(F1 contexto/plano-completo.md:3-9)',
    );
  });
});
