// Quiz scoring — pure functions so they can be unit-tested without Supabase.

export interface ScoreResult {
  correct: number;
  total: number;
  percent: number;
}

export function computeScore(answers: boolean[]): ScoreResult {
  const total = answers.length;
  const correct = answers.filter(Boolean).length;
  const percent = total === 0 ? 0 : Math.round((correct / total) * 100);
  return { correct, total, percent };
}

export function isCorrectAnswer(
  selected: string,
  correct: string,
  options: string[] | null
): boolean {
  if (selected === correct) return true;
  // Case-insensitive fallback so "Pociąg" and "pociąg" both count.
  if (selected.toLowerCase() === correct.toLowerCase()) return true;
  if (options && options.length > 0) {
    const match = options.find((o) => o.toLowerCase() === selected.toLowerCase());
    const correctMatch = options.find((o) => o.toLowerCase() === correct.toLowerCase());
    if (match && correctMatch) return match === correctMatch;
  }
  return false;
}

export function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

interface QuizItem {
  type: 'flashcard' | 'mcq';
  prompt: string;
  options: string[] | null;
  correct_answer: string;
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Two exercises repeat each other when type, prompt and correct answer match. */
export function questionKey(q: Pick<QuizItem, 'type' | 'prompt' | 'correct_answer'>): string {
  return JSON.stringify([q.type, norm(q.prompt), norm(q.correct_answer)]);
}

export function uniqueQuestions<T extends Pick<QuizItem, 'type' | 'prompt' | 'correct_answer'>>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((q) => {
    const key = questionKey(q);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Student-ready list: repeats skipped, answer options in random order. */
export function prepareQuiz<T extends QuizItem>(list: T[]): T[] {
  return uniqueQuestions(list).map((q) => {
    if (q.type !== 'mcq' || !q.options) return q;
    // The views compare options with ===, so use the option's exact spelling.
    const correct = q.options.find((o) => norm(o) === norm(q.correct_answer)) ?? q.correct_answer;
    return { ...q, options: shuffle(q.options), correct_answer: correct };
  });
}

/** Polish validation issues; an empty array means the exercise can be approved. */
export function validateQuestion(q: QuizItem): string[] {
  if (q.type === 'flashcard') {
    return q.prompt.trim() && q.correct_answer.trim() ? [] : ['Uzupełnij obie strony fiszki.'];
  }
  if (!q.prompt.trim()) return ['Wpisz treść pytania.'];
  const options = (q.options ?? []).map(norm);
  if (options.length !== 4 || options.some((o) => !o)) return ['Uzupełnij wszystkie cztery odpowiedzi.'];
  if (new Set(options).size !== 4) return ['Odpowiedzi nie mogą się powtarzać.'];
  if (!options.includes(norm(q.correct_answer))) return ['Zaznacz, która odpowiedź jest poprawna.'];
  return [];
}
