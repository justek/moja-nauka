import { describe, expect, it } from 'vitest';
import { parseDelimited, parseMaterial } from '@/lib/parse';
import { computeScore, isCorrectAnswer } from '@/lib/quiz';
import { slugify } from '@/lib/slug';

describe('parseMaterial', () => {
  it('extracts vocabulary pairs and keeps the rest as notes', () => {
    const raw = 'Słownictwo: zabawki\nball - piłka\ndoll – lalka\nkite = latawiec\nMy kite is red.';
    const { items, notes } = parseMaterial(raw);
    expect(items).toEqual([
      { front: 'ball', back: 'piłka' },
      { front: 'doll', back: 'lalka' },
      { front: 'kite', back: 'latawiec' },
    ]);
    expect(notes).toBe('Słownictwo: zabawki\nMy kite is red.');
  });

  it('handles tab-separated pairs and skips empty lines', () => {
    const { items } = parseMaterial('ball\tpiłka\n\n\ndoll\tlalka');
    expect(items).toEqual([
      { front: 'ball', back: 'piłka' },
      { front: 'doll', back: 'lalka' },
    ]);
  });

  it('does not treat a plain sentence with a colon as a pair', () => {
    const { items, notes } = parseMaterial('W roku są cztery pory: wiosna, lato, jesień i zima.');
    expect(items).toEqual([]);
    expect(notes).toContain('cztery pory');
  });
});

describe('parseDelimited (CSV/TSV)', () => {
  it('parses comma-separated pairs and skips the header row', () => {
    const { items, errors } = parseDelimited('front,back\nball,piłka\ndoll,lalka');
    expect(errors).toEqual([]);
    expect(items).toEqual([
      { front: 'ball', back: 'piłka' },
      { front: 'doll', back: 'lalka' },
    ]);
  });

  it('parses tab-separated values', () => {
    const { items, errors } = parseDelimited('ball\tpiłka\ntrain\tpociąg');
    expect(errors).toEqual([]);
    expect(items).toHaveLength(2);
  });

  it('reports rows with missing columns as errors', () => {
    const { items, errors } = parseDelimited('ball,piłka\n только одна колонка');
    expect(items).toHaveLength(1);
    expect(errors.length).toBe(1);
  });
});

describe('computeScore', () => {
  it('counts correct answers and percent', () => {
    expect(computeScore([true, true, false, true])).toEqual({
      correct: 3,
      total: 4,
      percent: 75,
    });
  });

  it('handles an empty quiz', () => {
    expect(computeScore([])).toEqual({ correct: 0, total: 0, percent: 0 });
  });

  it('rounds percent down', () => {
    expect(computeScore([true, false, false]).percent).toBe(33);
  });
});

describe('isCorrectAnswer', () => {
  it('accepts exact and case-insensitive matches', () => {
    expect(isCorrectAnswer('pociąg', 'pociąg', null)).toBe(true);
    expect(isCorrectAnswer('Pociąg', 'pociąg', null)).toBe(true);
  });

  it('rejects wrong answers', () => {
    expect(isCorrectAnswer('robot', 'pociąg', ['robot', 'pociąg', 'lalka', 'piłka'])).toBe(false);
  });
});

describe('slugify', () => {
  it('transliterates Polish characters', () => {
    expect(slugify('Litery i sylaby')).toBe('litery-i-sylaby');
    expect(slugify('Zabawa z łódką i żaglem')).toBe('zabawa-z-lodka-i-zaglem');
  });

  it('falls back when the title has no usable characters', () => {
    expect(slugify('???')).toBe('temat');
  });
});
