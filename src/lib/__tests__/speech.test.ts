import { describe, expect, it } from 'vitest';
import {
  flashcardBackSegments,
  flashcardFrontSegments,
  paragraphSegments,
  quizOptionSegments,
  quizPromptSegments,
  statementSegments,
  topicVocab,
} from '@/lib/ttsSegments';
import type { SpeechSegment } from '@/lib/tts';

const pairs = [
  ['ball', 'piłka'], ['doll', 'lalka'], ['kite', 'latawiec'], ['robot', 'robot'], ['aeroplane', 'samolot'],
  ['teddy bear', 'miś'], ['train', 'pociąg'], ['sad', 'smutny'], ['board game', 'gra planszowa'], ['toy horse', 'konik zabawkowy'],
].map(([front, back]) => ({ front, back }));
const EN = 'jezyk_angielski';
const vocab = topicVocab(pairs, EN);

/** "pl:Co znaczy | en:train" */
const show = (segs: SpeechSegment[]) => segs.map((s) => `${s.lang.slice(0, 2)}:${s.text}`).join(' | ');
const prompt = (text: string) => show(quizPromptSegments(text, vocab, EN));

describe('reading mixed Polish and English aloud', () => {
  it.each([
    ["Co mam, jeśli powiem 'I have a ball'?", 'pl:Co mam, jeśli powiem | en:I have a ball'],
    ["Co oznacza zdanie 'My kite is red.'?", 'pl:Co oznacza zdanie | en:My kite is red.'],
    ["Co oznacza słowo 'doll'?", 'pl:Co oznacza słowo | en:doll'],
    ["Co to jest 'teddy bear'?", 'pl:Co to jest | en:teddy bear'],
    ['Co znaczy „train”?', 'pl:Co znaczy | en:train'],
    ['Co znaczy "I don\'t like it"?', "pl:Co znaczy | en:I don't like it"],
    ["Co znaczy 'I don't like it' po polsku?", "pl:Co znaczy | en:I don't like it | pl:po polsku?"],
    ["Co znaczy 'hedgehog'?", 'pl:Co znaczy | en:hedgehog'],
    ["Połącz 'kite' i 'ball'.", 'pl:Połącz | en:kite | pl:i | en:ball'],
  ])('reads the quoted part in English: %s', (text, expected) => expect(prompt(text)).toBe(expected));

  it.each([
    ["Jak powiesz po angielsku 'lalka'?", "pl:Jak powiesz po angielsku lalka?"],
    ["Jak jest po angielsku 'piłka'?", 'pl:Jak jest po angielsku piłka?'],
  ])('keeps a quoted Polish word Polish: %s', (text, expected) => expect(prompt(text)).toBe(expected));

  it.each([
    ['Co znaczy train?', 'pl:Co znaczy | en:train'],
    ['Co to jest kite i ball?', 'pl:Co to jest | en:kite | pl:i | en:ball'],
    ['Dopasuj obrazek do kite', 'pl:Dopasuj obrazek do | en:kite'],
    ['Co znaczy zdanie: I have a doll', 'pl:Co znaczy zdanie: | en:I have a doll'],
    ['Jakie zdanie mówi o pociągu?', 'pl:Jakie zdanie mówi o pociągu?'],
    ['Wybierz kolor misia', 'pl:Wybierz kolor misia'],
  ])('finds English without quotes: %s', (text, expected) => expect(prompt(text)).toBe(expected));

  it('reads answers in the language of the whole set', () => {
    const read = (options: string[]) => options.map((o) => show(quizOptionSegments(o, vocab, EN, options)));
    expect(read(['samolot', 'latawiec', 'robot', 'miś pluszowy'])).toEqual(['pl:samolot', 'pl:latawiec', 'pl:robot', 'pl:miś pluszowy']);
    expect(read(['robot', 'ball', 'car', 'doll'])).toEqual(['en:robot', 'en:ball', 'en:car', 'en:doll']);
    expect(read(['I have a ball.', 'The train is blue.'])).toEqual(['en:I have a ball.', 'en:The train is blue.']);
    expect(read(['Mam pociąg.', 'Mam lalkę.'])).toEqual(['pl:Mam pociąg.', 'pl:Mam lalkę.']);
  });

  it('reads flashcards and pairs side by side', () => {
    for (const { front, back } of pairs) {
      expect(show(flashcardFrontSegments(front, EN))).toBe(`en:${front}`);
      expect(show(flashcardBackSegments(back, EN))).toBe(`pl:${back}`);
      expect(show(statementSegments(`${front} – ${back}`, EN, vocab))).toBe(`en:${front} | pl:${back}`);
    }
    expect(show(flashcardFrontSegments('piłka', EN))).toBe('pl:piłka');
    expect(show(flashcardBackSegments('ball', EN))).toBe('en:ball');
  });

  it('reads every other subject in Polish', () => {
    for (const w of ['krowa', 'delfin', 'jaszczurka', 'krokodyl', 'Co to jest „park”?']) {
      expect(show(quizOptionSegments(w, topicVocab([], 'przyroda'), 'przyroda'))).toBe(`pl:${w}`);
      expect(show(paragraphSegments(w, 'przyroda'))).toBe(`pl:${w}`);
    }
  });
});
