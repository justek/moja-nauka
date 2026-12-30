import { shuffle } from './quiz';
import type { DraftQuestion, Subject } from './types';

const EDGE_FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-questions`;

/**
 * Call the server-side AI generator. The API key lives only in the edge
 * function's secrets — the browser never sees it. The function accepts only
 * administrators, so the signed-in user's token is sent, not the public key.
 * Throws with a Polish message on failure. Never invents mock data silently.
 */
export async function generateQuestions(
  sourceContent: string,
  subjectLabel: string,
  grade: number,
  accessToken: string
): Promise<DraftQuestion[]> {
  let response: Response;
  try {
    response = await fetch(EDGE_FUNCTION_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ sourceContent, subjectLabel, grade }),
    });
  } catch {
    throw new Error('Nie udało się połączyć z serwerem AI. Sprawdź połączenie i spróbuj ponownie.');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error(`Serwer AI zwrócił nieprawidłową odpowiedź (kod ${response.status}).`);
  }

  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string'
        ? (body as { error: string }).error
        : `Generowanie nie powiodło się (kod ${response.status}).`;
    throw new Error(message);
  }

  const parsed = GeneratedQuestionsSchema.safeParse(body);
  if (!parsed.success) {
    throw new Error('Serwer AI zwrócił dane w nieoczekiwanym formacie.');
  }
  return parsed.data.questions;
}

export function isAiNotConfiguredError(err: unknown): boolean {
  return err instanceof Error && err.message.includes('nie jest skonfigurowany');
}

/**
 * Build flashcards and MCQs locally from vocabulary pairs ("ball - piłka").
 * Distractors come from other pairs in the same material, so the questions
 * stay inside the source content. Requires at least 3 pairs for MCQs;
 * flashcards alone work with 2+.
 */
export function generateLocalQuestions(pairs: { front: string; back: string }[]): DraftQuestion[] {
  const out: DraftQuestion[] = [];
  for (const { front, back } of pairs) {
    out.push({
      type: 'flashcard',
      prompt: front,
      options: [],
      correct_answer: back,
      source_ref: `${front} - ${back}`,
      status: 'pending',
      explanation: '',
    });
  }
  if (pairs.length >= 3) {
    for (const { front, back } of pairs) {
      const others = new Map(pairs.map((p) => [p.back.toLowerCase(), p.back]));
      others.delete(back.toLowerCase());
      const distractors = shuffle([...others.values()]).slice(0, 3);
      if (distractors.length < 3) continue;
      const options = shuffle([back, ...distractors]);
      out.push({
        type: 'mcq',
        prompt: `Co znaczy „${front}”?`,
        options,
        correct_answer: back,
        source_ref: `${front} - ${back}`,
        status: 'pending',
        explanation: `„${front}” oznacza „${back}”.`,
      });
    }
  }
  return out;
}

export const SUBJECT_DB_TO_LABEL: Record<Subject, string> = {
  jezyk_polski: 'Język polski',
  jezyk_angielski: 'Język angielski',
  matematyka: 'Matematyka',
  przyroda: 'Przyroda',
};

const GeneratedQuestionsSchema = {
  safeParse(value: unknown): { success: true; data: { questions: DraftQuestion[] } } | { success: false } {
    if (!value || typeof value !== 'object') return { success: false };
    const questions = (value as { questions?: unknown }).questions;
    if (!Array.isArray(questions)) return { success: false };

    const out: DraftQuestion[] = [];
    for (const q of questions) {
      if (!q || typeof q !== 'object') return { success: false };
      const obj = q as Record<string, unknown>;
      const type = obj.type === 'flashcard' || obj.type === 'mcq' ? obj.type : null;
      if (!type || typeof obj.prompt !== 'string' || !obj.prompt.trim()) return { success: false };
      if (typeof obj.correct_answer !== 'string' || !obj.correct_answer.trim()) return { success: false };
      let options: string[] = [];
      if (type === 'mcq') {
        if (!Array.isArray(obj.options)) return { success: false };
        options = obj.options.filter((o): o is string => typeof o === 'string' && o.trim().length > 0);
        if (options.length !== 4) return { success: false };
      }
      out.push({
        type,
        prompt: obj.prompt.trim(),
        options,
        correct_answer: obj.correct_answer.trim(),
        source_ref: typeof obj.source_ref === 'string' && obj.source_ref.trim() ? obj.source_ref.trim() : null,
        status: 'pending',
        explanation: typeof obj.explanation === 'string' ? obj.explanation.trim() : '',
      });
    }
    return { success: true, data: { questions: out } };
  },
};
