import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  GraduationCap,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { computeScore, isCorrectAnswer, prepareQuiz } from '@/lib/quiz';
import { getSubjectByDbValue } from '@/lib/subjects';
import type { Question, Topic } from '@/lib/types';
import { SpeakerButton, useTts } from '@/lib/tts';
import {
  flashcardBackSegments,
  flashcardFrontSegments,
  quizOptionSegments,
  quizPromptSegments,
} from '@/lib/ttsSegments';
import type { Subject as SubjectType } from '@/lib/types';

const PL_DIACRITIC_TEST = /[ąćęłńóśźż]/i;

type Phase = 'loading' | 'notfound' | 'error' | 'playing' | 'finished';

interface Loaded {
  topic: Topic;
  questions: Question[];
}

export default function LearnPage({ slug, navigate }: { slug: string; navigate: (to: string) => void }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const { supported, settings, stop } = useTts();
  const subject: SubjectType | undefined = loaded?.topic.subject;
  const vocab = useMemo(
    () => {
      if (subject !== 'jezyk_angielski') return new Set<string>();
      const set = new Set<string>();
      for (const q of loaded?.questions ?? []) {
        // Flashcard fronts are English vocabulary items.
        if (q.type === 'flashcard' && q.prompt.trim()) {
          for (const w of q.prompt.trim().split(/[^A-Za-z]+/).filter((w) => w.length > 1)) {
            set.add(w.toLowerCase());
          }
        }
        // MCQ options may contain English words/sentences.
        for (const opt of q.options ?? []) {
          for (const w of opt.split(/[^A-Za-z]+/).filter((w) => w.length > 1)) {
            if (!PL_DIACRITIC_TEST.test(w)) set.add(w.toLowerCase());
          }
        }
        // MCQ prompts may contain English words embedded in Polish.
        for (const w of q.prompt.split(/[^A-Za-z]+/).filter((w) => w.length > 1)) {
          if (!PL_DIACRITIC_TEST.test(w)) set.add(w.toLowerCase());
        }
      }
      return set;
    },
    [loaded, subject],
  );

  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    (async () => {
      const { data: topicData, error: topicError } = await supabase
        .from('topics')
        .select('*')
        .eq('slug', slug)
        .eq('is_published', true)
        .maybeSingle();
      if (cancelled) return;
      if (topicError) {
        setPhase('error');
        return;
      }
      if (!topicData) {
        setPhase('notfound');
        return;
      }
      const { data: qData, error: qError } = await supabase
        .from('questions')
        .select('*')
        .eq('topic_id', (topicData as Topic).id)
        .eq('status', 'approved')
        .order('position');
      if (cancelled) return;
      if (qError) {
        setPhase('error');
        return;
      }
      const questions = prepareQuiz((qData ?? []) as Question[]);
      if (questions.length === 0) {
        setPhase('notfound');
        return;
      }
      setLoaded({ topic: topicData as Topic, questions });
      setPhase('playing');
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const question = loaded?.questions[index] ?? null;
  const progress = useMemo(() => {
    if (!loaded) return 0;
    return Math.round((index / loaded.questions.length) * 100);
  }, [loaded, index]);

  // Stop speech when question changes.
  useEffect(() => {
    stop();
  }, [index, stop]);
  useEffect(() => () => stop(), [stop]);

  function restart() {
    setLoaded((l) => l && { ...l, questions: prepareQuiz(l.questions) });
    setIndex(0);
    setAnswers([]);
    setSelected(null);
    setRevealed(false);
    setPhase('playing');
  }

  function answerMcq(option: string) {
    if (revealed || !question || question.type !== 'mcq') return;
    setSelected(option);
    setRevealed(true);
    setAnswers((a) => [...a, isCorrectAnswer(option, question.correct_answer, question.options)]);
  }

  function revealFlashcard() {
    if (!question) return;
    setRevealed(true);
    setAnswers((a) => [...a, true]);
  }

  function next() {
    if (!loaded) return;
    if (index + 1 >= loaded.questions.length) {
      setPhase('finished');
      return;
    }
    setIndex((i) => i + 1);
    setSelected(null);
    setRevealed(false);
  }

  if (phase === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#faf9f7]">
        <div className="flex items-center gap-3 text-stone-500">
          <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
          <span className="text-sm">Ładowanie ćwiczeń…</span>
        </div>
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <Shell>
        <p className="text-stone-700">Wystąpił błąd podczas ładowania ćwiczeń. Spróbuj odświeżyć stronę.</p>
      </Shell>
    );
  }

  if (phase === 'notfound' || !loaded) {
    return (
      <Shell>
        <div className="mb-4 flex justify-center">
          <div className="rounded-2xl bg-amber-50 p-4">
            <GraduationCap className="h-10 w-10 text-amber-500" />
          </div>
        </div>
        <h1 className="mb-2 text-xl font-bold text-stone-800">Nie znaleziono ćwiczeń</h1>
        <p className="text-stone-600">
          Ten temat nie istnieje lub nie został jeszcze opublikowany. Sprawdź link u swojego nauczyciela.
        </p>
      </Shell>
    );
  }

  if (phase === 'finished') {
    const score = computeScore(answers);
    const message =
      score.percent === 100
        ? 'Doskonale! Wszystko poprawnie!'
        : score.percent >= 70
          ? 'Bardzo dobrze! Jesteś blisko!'
          : score.percent >= 40
            ? 'Dobrze! Poćwicz jeszcze trochę.'
            : 'Nie martw się – spróbuj jeszcze raz!';
    return (
      <Shell>
        <div className="mb-2 flex justify-center">
          <div className="rounded-3xl bg-brand-100 p-5">
            <GraduationCap className="h-12 w-12 text-brand-600" />
          </div>
        </div>
        <h1 className="text-2xl font-bold text-stone-800">Koniec ćwiczeń!</h1>
        <p className="mt-1 text-sm text-stone-500">{loaded.topic.title}</p>
        <div className="my-6">
          <p className="text-5xl font-extrabold text-brand-600">
            {score.correct}
            <span className="text-2xl text-stone-400">/{score.total}</span>
          </p>
          <p className="mt-2 font-semibold text-stone-600">{message}</p>
        </div>
        <button
          onClick={restart}
          className="mx-auto flex min-h-[52px] items-center gap-2 rounded-2xl bg-brand-600 px-8 text-base font-bold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98]"
        >
          <RotateCcw className="h-5 w-5" /> Ćwicz jeszcze raz
        </button>
      </Shell>
    );
  }

  const isLast = index + 1 >= loaded.questions.length;

  return (
    <div className="min-h-screen bg-[#faf9f7] pb-10">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto max-w-2xl px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate font-display font-bold text-stone-800">{loaded.topic.title}</span>
            <span className="shrink-0 rounded-full bg-stone-100 px-3 py-1 text-xs font-bold text-stone-500">
              {index + 1} z {loaded.questions.length}
            </span>
          </div>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand-400 to-sky2-400 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-6">
        {question?.type === 'flashcard' ? (
          <div className="rounded-3xl border border-stone-200 bg-white p-8 text-center shadow-sm">
            <div className="mb-4 flex items-center justify-center gap-2">
              <p className="text-xs font-bold uppercase tracking-widest text-brand-600">Fiszka</p>
              {supported && (
                <SpeakerButton
                  segments={flashcardFrontSegments(question.prompt, subject)}
                  label="Wymów słówko"
                  size="sm"
                />
              )}
            </div>
            <p className="text-3xl font-extrabold leading-snug text-stone-800 sm:text-4xl">
              {question.prompt}
            </p>
            {revealed ? (
              <div className="mt-8">
                <div className="mx-auto max-w-sm rounded-2xl bg-emerald-50 border-2 border-emerald-200 p-5">
                  <div className="flex items-center justify-center gap-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">
                    {subject === 'jezyk_angielski' ? 'Znaczenie' : 'Odpowiedź'}
                  </p>
                    {supported && (
                      <SpeakerButton
                        segments={flashcardBackSegments(question.correct_answer, subject)}
                        label="Wymów znaczenie"
                        size="sm"
                      />
                    )}
                  </div>
                  <p className="mt-1 text-2xl font-bold text-emerald-800">{question.correct_answer}</p>
                </div>
              </div>
            ) : (
              <button
                onClick={revealFlashcard}
                className="mx-auto mt-8 flex min-h-[56px] items-center gap-2 rounded-2xl bg-brand-600 px-10 text-base font-bold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98]"
              >
                <ArrowRight className="h-5 w-5" /> Pokaż odpowiedź
              </button>
            )}
          </div>
        ) : (
          question && (
            <div>
              <div className="mb-5 rounded-3xl border border-stone-200 bg-white p-6 text-center shadow-sm">
                <div className="mb-1 flex items-center justify-center gap-2">
                  <p className="text-xs font-bold uppercase tracking-widest text-sky2-600">Pytanie</p>
                  {supported && settings.readInstructions && (
                    <SpeakerButton
                      segments={quizPromptSegments(question.prompt, vocab, subject)}
                      label="Odsłuchaj pytanie"
                      size="sm"
                    />
                  )}
                </div>
                <p className="text-xl font-extrabold leading-snug text-stone-800 sm:text-2xl">
                  {question.prompt}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Odpowiedzi">
                {(question.options ?? []).map((option) => {
                  const isThisSelected = selected === option;
                  const state = !revealed
                    ? 'idle'
                    : option === question.correct_answer
                      ? 'correct'
                      : isThisSelected
                        ? 'wrong'
                        : 'dim';
                  return (
                    <div
                      key={option}
                      className={`flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border-2 px-5 py-4 text-left text-base font-bold transition active:scale-[0.98] ${
                        state === 'idle'
                          ? 'border-stone-200 bg-white text-stone-800 shadow-sm hover:border-brand-400 hover:bg-brand-50'
                          : state === 'correct'
                            ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                            : state === 'wrong'
                              ? 'border-red-300 bg-red-50 text-red-700'
                              : 'border-stone-200 bg-white text-stone-400'
                      }`}
                    >
                      <button
                        onClick={() => answerMcq(option)}
                        disabled={revealed}
                        className="flex-1"
                      >
                        {option}
                      </button>
                      {state === 'correct' && <Check className="h-6 w-6 shrink-0 text-emerald-600" />}
                      {state === 'wrong' && <X className="h-6 w-6 shrink-0 text-red-500" />}
                      {supported && (
                        <SpeakerButton
                          segments={quizOptionSegments(option, vocab, subject)}
                          label="Odsłuchaj odpowiedź"
                          size="sm"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              {revealed && (
                <div
                  className={`mt-5 rounded-2xl border-2 p-4 text-center ${
                    selected === question.correct_answer
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-sky2-200 bg-sky2-50 text-sky2-800'
                  }`}
                >
                  <p className="font-bold">
                    {selected === question.correct_answer
                      ? 'Brawo, poprawna odpowiedź!'
                      : 'Prawidłowa odpowiedź to:'}
                  </p>
                  {selected !== question.correct_answer && (
                    <div className="mt-1 flex items-center justify-center gap-2">
                      <p className="text-lg font-extrabold text-emerald-700">{question.correct_answer}</p>
                      {supported && (
                        <SpeakerButton
                          segments={quizOptionSegments(question.correct_answer, vocab, subject)}
                          label="Wymów poprawną odpowiedź"
                          size="sm"
                        />
                      )}
                    </div>
                  )}
                  {question.explanation && <p className="mt-2 text-sm leading-relaxed">{question.explanation}</p>}
                </div>
              )}
            </div>
          )
        )}

        {revealed && (
          <button
            onClick={next}
            className="mx-auto mt-6 flex min-h-[52px] w-full max-w-xs items-center justify-center gap-2 rounded-2xl bg-stone-800 px-8 text-base font-bold text-white shadow-sm transition hover:bg-stone-900 active:scale-[0.98]"
          >
            {isLast ? 'Zobacz wynik' : 'Następne'} <ArrowRight className="h-5 w-5" />
          </button>
        )}

        <div className="mt-8 text-center">
          {(() => {
            const subject = loaded ? getSubjectByDbValue(loaded.topic.subject) : undefined;
            const backTo = subject ? `/subjects/${subject.slug}` : '/';
            const backLabel = subject ? subject.label : 'Strona główna';
            return (
              <button
                onClick={() => navigate(backTo)}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-stone-400 transition hover:text-brand-700"
              >
                <ArrowLeft className="h-4 w-4" /> Wróć do: {backLabel}
              </button>
            );
          })()}
        </div>
      </main>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#faf9f7] px-4">
      <div className="max-w-md text-center">{children}</div>
    </div>
  );
}
