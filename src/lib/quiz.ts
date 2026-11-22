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
