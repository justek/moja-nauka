// Helpers that turn activity content into language-tagged speech segments,
// aware of the topic subject so English vocabulary uses English voices.

import {
  detectLang,
  langForSide,
  segmentMixed,
  segmentPairStatement,
  baseLangForSubject,
  type SpeechLang,
  type SpeechSegment,
} from '@/lib/tts';
import type { Subject } from '@/lib/types';

/** Build the set of known English words for mixed-language segmentation.
 * Includes words from both sides of each pair to handle reversed flashcards. */
export function englishVocabSet(pairs: ReadonlyArray<{ front: string; back: string }>, subject: Subject | undefined): Set<string> {
  if (subject !== 'jezyk_angielski') return new Set();
  const set = new Set<string>();
  const diacritic = /[ąćęłńóśźż]/i;
  for (const p of pairs) {
    for (const side of [p.front, p.back]) {
      for (const w of side.split(/[^A-Za-z]+/).filter((w) => w.length > 1)) {
        if (!diacritic.test(w)) set.add(w.toLowerCase());
      }
    }
  }
  return set;
}

/** Segments for a flashcard front — uses side-based language, but overrides
 * to Polish if the text contains Polish diacritics (reversed flashcard). */
export function flashcardFrontSegments(text: string, subject: Subject | undefined): SpeechSegment[] {
  const lang = langForSide(subject, 'front');
  // If front is supposed to be English but contains Polish diacritics, it's
  // a reversed flashcard — speak it as Polish instead.
  const finalLang = lang === 'en-GB' && /[ąćęłńóśźż]/i.test(text) ? 'pl-PL' : lang;
  return text.trim() ? [{ text: text.trim(), lang: finalLang }] : [];
}

/** Segments for a flashcard back — uses side-based language, but overrides
 * to English if the text looks English (reversed flashcard). */
export function flashcardBackSegments(text: string, subject: Subject | undefined): SpeechSegment[] {
  const lang = langForSide(subject, 'back');
  // If back is supposed to be Polish but contains no Polish diacritics AND
  // the subject is English, it might be a reversed flashcard with an English
  // back. Check if it looks English before tagging.
  const finalLang = lang === 'pl-PL' && subject === 'jezyk_angielski' && detectLang(text, subject) === 'en-GB' ? 'en-GB' : lang;
  return text.trim() ? [{ text: text.trim(), lang: finalLang }] : [];
}

/** Segments for a matching left item — uses side-based language (front=English). */
export function matchingLeftSegments(text: string, subject: Subject | undefined): SpeechSegment[] {
  const lang = langForSide(subject, 'front');
  return text.trim() ? [{ text: text.trim(), lang }] : [];
}

/** Segments for a matching right item — uses side-based language (back=Polish). */
export function matchingRightSegments(text: string, subject: Subject | undefined): SpeechSegment[] {
  const lang = langForSide(subject, 'back');
  return text.trim() ? [{ text: text.trim(), lang }] : [];
}

/** Segments for a quiz prompt (Polish instruction, may contain English words). */
export function quizPromptSegments(
  prompt: string,
  vocab: ReadonlySet<string>,
  subject: Subject | undefined,
): SpeechSegment[] {
  return segmentMixed(prompt, vocab, baseLangForSubject(subject));
}

/** Segments for a single quiz answer option (may be Polish or English). */
export function quizOptionSegments(
  option: string,
  vocab: ReadonlySet<string>,
  subject: Subject | undefined,
): SpeechSegment[] {
  return segmentMixed(option, vocab, baseLangForSubject(subject));
}

/** Segments for a true/false statement ("front – back"). */
export function statementSegments(
  text: string,
  subject: Subject | undefined,
  vocab: ReadonlySet<string>,
): SpeechSegment[] {
  const baseLang = baseLangForSubject(subject);
  const segs = segmentPairStatement(text, baseLang, baseLang);
  // If segmentation fell back to a single segment (no dash), still split
  // mixed-language words using the vocab set.
  if (segs.length === 1) return segmentMixed(text, vocab, baseLang);
  return segs;
}

/** Segments for a Polish paragraph (notes / source content). */
export function paragraphSegments(text: string, subject: Subject | undefined, vocab?: ReadonlySet<string>): SpeechSegment[] {
  if (vocab && vocab.size > 0) return segmentMixed(text, vocab, baseLangForSubject(subject));
  return text.trim() ? [{ text: text.trim(), lang: baseLangForSubject(subject) as SpeechLang }] : [];
}

/** Segments for a vocab pair in the material view: front then back. */
export function vocabPairSegments(
  front: string,
  back: string,
  subject: Subject | undefined,
): SpeechSegment[] {
  return [
    ...flashcardFrontSegments(front, subject),
    ...flashcardBackSegments(back, subject),
  ];
}

export { detectLang, langForSide, baseLangForSubject };
