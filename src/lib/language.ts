// Decides which parts of a text are English and which are Polish, so each part
// is read with the right voice.
//
// Rules, strongest first:
//  1. Only the English subject contains English; everything else is Polish.
//  2. Text in quotes ('…', "…", „…”) is English unless it is clearly Polish.
//  3. Outside quotes, known English words are English, the rest is Polish.
// Nothing is English merely because it has no Polish letters ("lalka", "krowa").

import type { Subject } from '@/lib/types';

export type SpeechLang = 'pl-PL' | 'en-GB' | 'en-US';

export interface SpeechSegment {
  text: string;
  lang: SpeechLang;
}

/** Words taken from the topic's word pairs. */
export interface TopicVocab {
  english: ReadonlySet<string>;
  polish: ReadonlySet<string>;
}

export const EMPTY_VOCAB: TopicVocab = { english: new Set(), polish: new Set() };

const words = (list: string) => new Set(list.trim().split(/\s+/));

/** Grammar words that occur only in English. */
const EN_GRAMMAR = words(`
  you she it they him her us them your his its our their an the am is are were be been have has had did does will can
  cannot can't don't doesn't isn't aren't i'm it's he's she's you're we're they're i've let's what's this that these
  those and or not what who where when why how with from for at of there here very yes
`);

const EN_WORDS = words(`
  red blue green yellow black white orange pink purple brown grey gray colour color
  one two three four five six seven eight nine eleven twelve twenty
  mum mummy dad daddy mother father sister brother grandma grandpa granny family baby boy girl friend teacher man woman
  children child people
  cat dog fish bird horse cow pig sheep duck hen chicken rabbit mouse frog snake lion tiger elephant monkey giraffe
  bear hamster parrot turtle spider bee butterfly animal animals pet pets
  ball doll kite train car bus bike plane aeroplane boat ship truck lorry scooter toy toys teddy puzzle game board
  dinosaur watch clock balloon
  school book pen pencil rubber ruler bag schoolbag desk chair table window door classroom crayon scissors glue notebook
  head hair eye eyes ear ears nose mouth face arm arms leg legs hand hands foot feet toe toes finger fingers body tooth teeth
  apple banana pear plum grapes strawberry lemon potato carrot tomato onion bread butter cheese milk water juice tea
  egg eggs cake cookie cookies chocolate sweets sandwich soup breakfast lunch dinner ice cream hungry thirsty
  house home room kitchen bathroom bedroom garden bed bath tree flower grass sun moon sky rain snow wind cloud
  hat cap coat jacket shirt t-shirt dress skirt trousers shoes boots socks gloves scarf jumper
  big small little old new long short tall fast slow hot cold happy angry scared tired funny good bad nice hard soft
  hello hi bye goodbye please thank thanks sorry morning night day today birthday christmas easter
  spring summer autumn winter monday tuesday wednesday thursday friday saturday sunday
  see sees like likes want wants play plays get gets run jump swim fly sing dance read write draw eat drink sleep walk
  sit stand open close look listen say says said point touch clap stop love make goes going went
`);

const PL_WORDS = words(`
  i w z o u na do po od za ze we co to ten ta te tym tego jest nie tak jak czy kto gdzie kiedy ile mam masz ma
  mamy moja moje mojego twoja twoje lub albo dla przy pod nad oraz ale jaki jaka jakie jakim jej jego ich on ona ono oni
  znaczy oznacza oznaczaj zdanie zdania wyraz tekst pasuje pytanie wybierz zaznacz podaj powiedz powiem polsku polski
  angielsku angielski angielskie angielskiego angielska kolor zabawka zabawki obrazek obrazku nazywa mówi
  piotr ala ola dom kot pies krowa mama tata brat siostra lalka samolot latawiec misia zegarek hulajnoga
`);

/** Real words in both languages: they follow the text around them. */
const SHARED = words(`
  a i me my no go do on to he by we was but pan sad ten most list fan bat top test robot zebra panda koala zoo
  banan park hotel sport radio pilot film problem plan balkon
`);

const PL_LETTER = /[ąćęłńóśźż]/i;
const EN_SHAPE = /th|sh|ck|ee|oo|wh|ght|ing$|[qvx]/;
const PL_SHAPE =
  /sz|cz|rz|dz|[bcdfghklmnprstwz]j|[aeouy]j$|(?:ka|wa|na|ra|la|ta|da|cja|nia|nie|cie|wie|ego|emu|ych|ymi|ami|ach|iec|ek|owy|owa|ij)$/;

const WORD = /[\p{L}]+(?:['’-][\p{L}]+)*/gu;

type WordKind = 'en' | 'pl' | 'shared' | 'unknown';

function normalise(word: string): string {
  return word.toLowerCase().replace(/’/g, "'");
}

function wordKind(word: string, vocab: TopicVocab): WordKind {
  const w = normalise(word);
  if (PL_LETTER.test(w)) return 'pl';
  const en = vocab.english.has(w);
  const pl = vocab.polish.has(w);
  // Lone "i" is the Polish "and"; "I" is the English pronoun.
  if (w === 'i') return word === 'I' ? 'shared' : 'pl';
  if (en && pl) return 'shared';
  if (EN_GRAMMAR.has(w)) return 'en';
  if (SHARED.has(w)) return en && w.length > 2 ? 'en' : 'shared';
  if (en) return 'en';
  if (pl) return 'pl';
  if (EN_WORDS.has(w)) return 'en';
  if (PL_WORDS.has(w)) return 'pl';
  if (EN_SHAPE.test(w)) return 'en';
  if (PL_SHAPE.test(w)) return 'pl';
  return 'unknown';
}

/** Language of a whole text, or null when it is mixed or cannot be told. */
export function textLanguage(text: string, vocab: TopicVocab = EMPTY_VOCAB): 'en' | 'pl' | null {
  let en = 0;
  let pl = 0;
  let unknown = 0;
  for (const [word] of text.matchAll(WORD)) {
    const kind = wordKind(word, vocab);
    if (kind === 'en') en += EN_GRAMMAR.has(normalise(word)) ? 2 : 1;
    else if (kind === 'pl') pl += 1;
    else if (kind === 'unknown') unknown += 1;
  }
  if (en > 0 && pl === 0 && en > unknown) return 'en';
  if (pl > 0 && en === 0) return 'pl';
  return null;
}

// An apostrophe inside a word ("don't") neither opens nor closes a quote.
const QUOTED =
  /[„“”"«]([^„“”"«»]+)[”“"»]|(?<!\p{L})['‘’‚]((?:[^'‘’‚]|(?<=\p{L})['’](?=\p{L}))+)['’‘](?!\p{L})/gu;

function pushSegment(out: SpeechSegment[], text: string, lang: SpeechLang) {
  const last = out[out.length - 1];
  if (last && last.lang === lang) last.text += text;
  else out.push({ text, lang });
}

/** Text without quotes: English runs inside a Polish sentence. */
function splitUnquoted(text: string, vocab: TopicVocab, out: SpeechSegment[]) {
  const tokens = [...text.matchAll(WORD)].map((m) => ({
    word: m[0],
    start: m.index,
    end: m.index + m[0].length,
    kind: wordKind(m[0], vocab),
  }));
  let done = 0;
  let i = 0;
  while (i < tokens.length) {
    // Words joined only by spaces or commas, all English or shared.
    let j = i;
    while (
      j < tokens.length &&
      (tokens[j].kind === 'en' || tokens[j].kind === 'shared') &&
      (j === i || /^[\s,]+$/.test(text.slice(tokens[j - 1].end, tokens[j].start)))
    )
      j++;
    const run = tokens.slice(i, j);
    const firstEn = run.findIndex((t) => t.kind === 'en');
    if (firstEn >= 0) {
      // "My old kite", "I have…": a capitalised shared word opens the phrase,
      // while in "dopasuj do kite" the lowercase one stays Polish.
      const opening = run.findIndex((t, k) => k < firstEn && /^\p{Lu}/u.test(t.word));
      const from = run[opening >= 0 ? opening : firstEn].start;
      let lastEn = run.length - 1;
      while (run[lastEn].kind !== 'en') lastEn--;
      const to = run[lastEn].end;
      if (from > done) pushSegment(out, text.slice(done, from), 'pl-PL');
      pushSegment(out, text.slice(from, to), 'en-GB');
      done = to;
    }
    i = Math.max(j, i + 1);
  }
  if (done < text.length) pushSegment(out, text.slice(done), 'pl-PL');
}

function splitPlain(text: string, vocab: TopicVocab, fallback: SpeechLang, out: SpeechSegment[]) {
  const whole = textLanguage(text, vocab);
  if (whole) pushSegment(out, text, whole === 'en' ? 'en-GB' : 'pl-PL');
  else if ([...text.matchAll(WORD)].some(([w]) => ['en', 'pl'].includes(wordKind(w, vocab)))) splitUnquoted(text, vocab, out);
  else pushSegment(out, text, fallback);
}

/**
 * Split a text into parts read with one voice each. `fallback` is the language
 * used when the words themselves do not tell ("robot").
 */
export function splitByLanguage(
  text: string,
  subject: Subject | undefined,
  vocab: TopicVocab = EMPTY_VOCAB,
  fallback: SpeechLang = 'pl-PL'
): SpeechSegment[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (subject !== 'jezyk_angielski') return [{ text: trimmed, lang: 'pl-PL' }];

  const out: SpeechSegment[] = [];
  let done = 0;
  for (const m of trimmed.matchAll(QUOTED)) {
    if (m.index > done) splitPlain(trimmed.slice(done, m.index), vocab, fallback, out);
    const quoted = m[1] ?? m[2];
    const lang = textLanguage(quoted, vocab);
    const hasPolish = [...quoted.matchAll(WORD)].some(([w]) => wordKind(w, vocab) === 'pl');
    if (lang === null && hasPolish) splitPlain(quoted, vocab, fallback, out);
    else pushSegment(out, quoted, lang === 'pl' ? 'pl-PL' : 'en-GB');
    pushSegment(out, ' ', out[out.length - 1].lang);
    done = m.index + m[0].length;
  }
  if (done < trimmed.length) splitPlain(trimmed.slice(done), vocab, fallback, out);

  // Punctuation left between the parts must not be read out on its own.
  return out
    .map((s, i) => ({ ...s, text: (i > 0 ? s.text.replace(/^[^\p{L}\p{N}]+/u, '') : s.text).replace(/\s+([?!.,;:])/g, '$1').trim() }))
    .filter((s) => /[\p{L}\p{N}]/u.test(s.text));
}
