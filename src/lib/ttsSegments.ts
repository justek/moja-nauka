// Turns activity content into language-tagged speech segments. The language
// rules themselves live in language.ts.

import { splitByLanguage, textLanguage, type SpeechLang, type SpeechSegment, type TopicVocab } from '@/lib/language';
import type { Subject } from '@/lib/types';

const isEnglish = (subject: Subject | undefined) => subject === 'jezyk_angielski';

/** English and Polish words known from the topic's pairs. */
export function topicVocab(
  pairs: ReadonlyArray<{ front: string; back: string }>,
  subject: Subject | undefined
): TopicVocab {
  const english = new Set<string>();
  const polish = new Set<string>();
  if (isEnglish(subject)) {
    const add = (set: Set<string>, text: string) => {
      for (const w of text.toLowerCase().split(/[^\p{L}']+/u)) if (w.length > 1) set.add(w);
    };
    for (const { front, back } of pairs) {
      // Pairs are "English – Polish", but some topics have them reversed.
      const reversed = textLanguage(front) === 'pl' && textLanguage(back) !== 'pl';
      add(english, reversed ? back : front);
      add(polish, reversed ? front : back);
    }
  }
  return { english, polish };
}

/** Left side of a pair: English unless it is clearly Polish. */
export function flashcardFrontSegments(text: string, subject: Subject | undefined): SpeechSegment[] {
  return sideSegments(text, subject, 'en-GB');
}

/** Right side of a pair: Polish unless it is clearly English. */
export function flashcardBackSegments(text: string, subject: Subject | undefined): SpeechSegment[] {
  return sideSegments(text, subject, 'pl-PL');
}

export const matchingLeftSegments = flashcardFrontSegments;
export const matchingRightSegments = flashcardBackSegments;

function sideSegments(text: string, subject: Subject | undefined, side: SpeechLang, vocab?: TopicVocab): SpeechSegment[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  // A side is normally one language, so only a definite answer overrides it.
  if (isEnglish(subject) && textLanguage(trimmed, vocab) === null && !/["'„“”‘’]/.test(trimmed)) {
    return [{ text: trimmed, lang: side }];
  }
  return splitByLanguage(trimmed, subject, vocab, side);
}

/** Quiz question: usually Polish with an English word or a quoted sentence. */
export function quizPromptSegments(prompt: string, vocab: TopicVocab, subject: Subject | undefined): SpeechSegment[] {
  return splitByLanguage(prompt, subject, vocab);
}

/** Quiz answer. The other answers settle words such as "robot". */
export function quizOptionSegments(
  option: string,
  vocab: TopicVocab,
  subject: Subject | undefined,
  allOptions: readonly string[] = []
): SpeechSegment[] {
  const langs = allOptions.map((o) => textLanguage(o, vocab));
  const english = langs.includes('en') && !langs.includes('pl');
  return splitByLanguage(option, subject, vocab, english ? 'en-GB' : 'pl-PL');
}

/** True/false statement: a "front – back" pair or a sentence. */
export function statementSegments(text: string, subject: Subject | undefined, vocab: TopicVocab): SpeechSegment[] {
  const parts = text.split(/\s+[–—-]\s+/);
  if (parts.length === 2 && isEnglish(subject)) {
    return [...sideSegments(parts[0], subject, 'en-GB', vocab), ...sideSegments(parts[1], subject, 'pl-PL', vocab)];
  }
  return splitByLanguage(text, subject, vocab);
}

/** Paragraph of notes / source content. */
export function paragraphSegments(text: string, subject: Subject | undefined, vocab?: TopicVocab): SpeechSegment[] {
  return splitByLanguage(text, subject, vocab);
}

/** Segments for a vocab pair in the material view: front then back. */
export function vocabPairSegments(front: string, back: string, subject: Subject | undefined): SpeechSegment[] {
  return [...flashcardFrontSegments(front, subject), ...flashcardBackSegments(back, subject)];
}
