import { describe, expect, it } from 'vitest';
import {
  activityStatements,
  buildActivityContent,
  canGenerate,
  flashcardsWithQuestions,
  isValidActivityContent,
  materialShape,
  validateActivity,
  type LearningActivity,
} from '@/lib/activities';
import { parseMaterial, planItemSync } from '@/lib/parse';
import { prepareQuiz, validateQuestion } from '@/lib/quiz';

const mcq = (prompt: string, options: string[], correct_answer: string) => ({
  type: 'mcq' as const, prompt, options, correct_answer,
});
const activity = (activity_type: LearningActivity['activity_type'], content: Record<string, unknown>): LearningActivity => ({
  id: 'a', topic_id: 't', activity_type, title: '', content, is_enabled: true, status: 'published',
  source_version: '', created_at: '', updated_at: '',
});

describe('parseMaterial with uneven spacing around the dash', () => {
  it('accepts a dash with a space on one side only', () => {
    const { items } = parseMaterial('action figure- figurka z ruchomymi kończynami  \ndoll- lalka \nwatch –zegarek \nnew –nowy');
    expect(items).toEqual([
      { front: 'action figure', back: 'figurka z ruchomymi kończynami' },
      { front: 'doll', back: 'lalka' },
      { front: 'watch', back: 'zegarek' },
      { front: 'new', back: 'nowy' },
    ]);
  });

  it('prefers the spaced separator over a hyphen inside a word', () => {
    expect(parseMaterial('T-shirt - koszulka').items).toEqual([{ front: 'T-shirt', back: 'koszulka' }]);
  });

  it('leaves sentences, syllables, headings and negative numbers as notes', () => {
    const raw = 'Słownictwo: zabawki.\nma-ma (2 sylaby), ko-tek (2)\nZimą bywa -5 stopni.\n- kot';
    expect(parseMaterial(raw)).toEqual({ items: [], notes: raw });
  });
});

describe('planItemSync', () => {
  const stored = [
    { id: '1', front: 'ball', back: 'piłka', position: 0 },
    { id: '2', front: 'teddy bear', back: 'miś pluszowy', position: 1 },
    { id: '3', front: 'car', back: 'samochód', position: 2 },
    { id: '4', front: 'Ball', back: 'piłka', position: 3 },
  ];

  it('updates changed translations, adds new pairs and removes missing or repeated ones', () => {
    const plan = planItemSync(stored, [
      { front: 'ball', back: 'piłka' },
      { front: 'teddy bear', back: 'miś' },
      { front: 'doll', back: 'lalka' },
      { front: 'doll', back: 'lala' },
    ]);
    expect(plan.update).toEqual([{ id: '2', front: 'teddy bear', back: 'miś', position: 1 }]);
    expect(plan.insert).toEqual([{ front: 'doll', back: 'lalka', position: 2 }]);
    expect(plan.removeIds.sort()).toEqual(['3', '4']);
  });
});

describe('prepareQuiz', () => {
  it('skips repeated questions but keeps the same prompt with another answer', () => {
    const list = [
      mcq('Co się dzieje wiosną?', ['a', 'b', 'c', 'd'], 'c'),
      mcq('co się dzieje  wiosną?', ['c', 'x', 'y', 'z'], 'C'),
      mcq('Co się dzieje wiosną?', ['a', 'b', 'c', 'd'], 'd'),
    ];
    expect(prepareQuiz(list).map((q) => q.correct_answer)).toEqual(['c', 'd']);
  });

  it('puts the correct answer in every position over many runs', () => {
    const q = mcq('?', ['a', 'b', 'c', 'd'], 'a');
    const seen = new Set(Array.from({ length: 300 }, () => prepareQuiz([q])[0].options?.indexOf('a')));
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
    expect(q.options).toEqual(['a', 'b', 'c', 'd']);
  });

  it('uses the exact spelling of the matching option', () => {
    expect(prepareQuiz([mcq('?', ['Lalka', 'b', 'c', 'd'], 'lalka')])[0].correct_answer).toBe('Lalka');
  });
});

describe('validateQuestion', () => {
  it('accepts a complete question and rejects unfinished ones', () => {
    expect(validateQuestion(mcq('?', ['a', 'b', 'c', 'd'], 'a'))).toEqual([]);
    expect(validateQuestion(mcq('', ['a', 'b', 'c', 'd'], 'a'))).toHaveLength(1);
    expect(validateQuestion(mcq('?', ['a', '', 'c', 'd'], 'a'))).toHaveLength(1);
    expect(validateQuestion(mcq('?', ['a', 'A', 'c', 'd'], 'a'))).toHaveLength(1);
    expect(validateQuestion(mcq('?', ['a', 'b', 'c', 'd'], 'e'))).toHaveLength(1);
    expect(validateQuestion({ type: 'flashcard', prompt: 'ball', options: null, correct_answer: ' ' })).toHaveLength(1);
  });
});

describe('student content', () => {
  it('fills the flashcards marker with approved flashcards only', () => {
    const card = (prompt: string, status: string) => ({ type: 'flashcard', status, prompt, correct_answer: 'x' });
    const marker = activity('flashcards', { mode: 'questions' });
    expect(isValidActivityContent(marker)).toBe(false);
    const filled = flashcardsWithQuestions(marker, [
      card('a', 'approved'), card('b', 'approved'), card('c', 'approved'), card('d', 'pending'),
      { type: 'mcq', prompt: 'e', correct_answer: 'x' },
    ]);
    expect(filled.content.pairs).toHaveLength(3);
    expect(isValidActivityContent(filled)).toBe(true);
  });

  it('keeps explanations of true/false statements', () => {
    const a = activity('true_false', { statements: [{ text: 'ball – piłka', is_true: true, explanation: 'Bo tak.' }] });
    expect(activityStatements(a)).toEqual([{ text: 'ball – piłka', is_true: true, explanation: 'Bo tak.' }]);
  });
});

describe('sorting into baskets', () => {
  const animals = parseMaterial('żaba – płaz\ntraszka – płaz\nwąż – gad\nżółw – Gad\njeż – ssak\nkrowa – ssak');

  it('builds baskets from pairs that share a right side', () => {
    expect(canGenerate('sorting', materialShape(animals))).toBe(true);
    const content = buildActivityContent('sorting', animals.items);
    expect(content?.groups).toEqual(['Płaz', 'Gad', 'Ssak']);
    expect((content?.items as { group: number }[]).map((i) => i.group)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(validateActivity(activity('sorting', content ?? {}))).toEqual([]);
  });

  it('is not offered for vocabulary, where every translation differs', () => {
    const words = parseMaterial('ball - piłka\ndoll - lalka\nkite - latawiec\ncar - samochód');
    expect(canGenerate('sorting', materialShape(words))).toBe(false);
  });

  it('rejects unfinished content', () => {
    const card = (text: string, group: number) => ({ text, group });
    const ok = [card('a', 0), card('b', 0), card('c', 1), card('d', 1)];
    const issues = (groups: string[], items: unknown[]) => validateActivity(activity('sorting', { groups, items }));
    expect(issues(['X', 'Y'], ok)).toEqual([]);
    expect(issues(['X', ''], ok)).toHaveLength(1);
    expect(issues(['X', 'x'], ok)).toHaveLength(1);
    expect(issues(['X', 'Y', 'Z'], ok)).toHaveLength(1);
    expect(issues(['X', 'Y'], [...ok, card('e', -1)])).toHaveLength(1);
    expect(issues(['X', 'Y'], [...ok, card('A', 1)])).toHaveLength(1);
    expect(isValidActivityContent(activity('sorting', {}))).toBe(false);
  });
});
