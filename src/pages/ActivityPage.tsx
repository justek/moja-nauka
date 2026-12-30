// Student activity views: flashcards, quiz (existing questions table),
// matching pairs, true/false. Data-driven from learning_activities content.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  GraduationCap,
  Loader2,
  RotateCcw,
  Shuffle,
  Volume2,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { computeScore, isCorrectAnswer, prepareQuiz, shuffle } from '@/lib/quiz';
import { activityPairs, activitySorting, activityStatements, validateActivity, type LearningActivity } from '@/lib/activities';
import { loadTopicMaterial, type TopicMaterial } from '@/lib/topicData';
import { SpeakerButton, useTts } from '@/lib/tts';
import {
  topicVocab,
  flashcardBackSegments,
  flashcardFrontSegments,
  matchingLeftSegments,
  matchingRightSegments,
  quizOptionSegments,
  quizPromptSegments,
  statementSegments,
} from '@/lib/ttsSegments';
import type { Subject } from '@/lib/types';

interface QuestionRow {
  id: string;
  type: 'flashcard' | 'mcq';
  prompt: string;
  options: string[] | null;
  correct_answer: string;
  explanation: string;
}

export function ActivityHeader({
  title,
  onBack,
  progress,
  counter,
}: {
  title: string;
  onBack: () => void;
  progress?: number;
  counter?: string;
}) {
  const { speaking, stop } = useTts();
  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="mx-auto max-w-2xl px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={onBack}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-stone-600 transition hover:bg-stone-100"
          >
            <ArrowLeft className="h-4 w-4" /> Wróć do tematu
          </button>
          {speaking && (
            <button
              onClick={stop}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-600 transition hover:bg-stone-50"
            >
              <Volume2 className="h-3.5 w-3.5" /> Zatrzymaj czytanie
            </button>
          )}
        </div>
        {progress !== undefined && (
          <>
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="truncate font-display font-bold text-stone-800">{title}</span>
              {counter && (
                <span className="shrink-0 rounded-full bg-stone-100 px-3 py-1 text-xs font-bold text-stone-500">
                  {counter}
                </span>
              )}
            </div>
            <div
              className="mt-3 h-2.5 overflow-hidden rounded-full bg-stone-100"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-400 to-sky2-400 transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </>
        )}
      </div>
    </header>
  );
}

export function ScoreScreen({
  score,
  topicTitle,
  onRestart,
}: {
  score: { correct: number; total: number; percent: number };
  topicTitle: string;
  onRestart: () => void;
}) {
  const message =
    score.percent === 100
      ? 'Doskonale! Wszystko poprawnie!'
      : score.percent >= 70
        ? 'Bardzo dobrze! Jesteś blisko!'
        : score.percent >= 40
          ? 'Dobrze! Poćwicz jeszcze trochę.'
          : 'Nie martw się – spróbuj jeszcze raz!';
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="mb-2 flex justify-center">
        <div className="rounded-3xl bg-brand-100 p-5">
          <GraduationCap className="h-12 w-12 text-brand-600" />
        </div>
      </div>
      <h1 className="text-2xl font-bold text-stone-800">Koniec ćwiczeń!</h1>
      <p className="mt-1 text-sm text-stone-500">{topicTitle}</p>
      <div className="my-6">
        <p className="text-5xl font-extrabold text-brand-600">
          {score.correct}
          <span className="text-2xl text-stone-400">/{score.total}</span>
        </p>
        <p className="mt-2 font-semibold text-stone-600">{message}</p>
      </div>
      <button
        onClick={onRestart}
        className="mx-auto flex min-h-[52px] items-center gap-2 rounded-2xl bg-brand-600 px-8 text-base font-bold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98]"
      >
        <RotateCcw className="h-5 w-5" /> Ćwicz jeszcze raz
      </button>
    </div>
  );
}

// ─── Flashcards ──────────────────────────────────────────────────────────────

export function FlashcardsView({
  activity,
  material,
  onBack,
}: {
  activity: LearningActivity;
  material: TopicMaterial | null;
  onBack: () => void;
}) {
  const pairs = useMemo(() => {
    const fromActivity = activityPairs(activity);
    return fromActivity.length > 0 ? fromActivity : material?.pairs ?? [];
  }, [activity, material]);
  const [shuffled, setShuffled] = useState<typeof pairs>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const { supported, settings, speak, stop } = useTts();
  const subject: Subject | undefined = material?.topic.subject;
  const autoReadRef = useRef(false);

  useEffect(() => {
    setShuffled(shuffle(pairs));
    setIndex(0);
    setRevealed(false);
    autoReadRef.current = false;
  }, [pairs]);

  // Stop speech whenever the card index changes.
  useEffect(() => {
    stop();
    if (supported && settings.autoRead && autoReadRef.current) {
      const pair = shuffled[index];
      if (pair) speak(flashcardFrontSegments(pair.front, subject));
    }
    autoReadRef.current = true;
  }, [index, shuffled, supported, settings.autoRead, speak, stop, subject]);

  // Stop speech when leaving the view.
  useEffect(() => () => stop(), [stop]);

  if (pairs.length === 0) {
    return <ActivityEmpty onBack={onBack} />;
  }
  const pair = shuffled[index];
  if (!pair) return <ActivityEmpty onBack={onBack} />;
  const progress = Math.round((index / pairs.length) * 100);

  return (
    <div className="min-h-screen bg-[#faf9f7] pb-10">
      <ActivityHeader
        title={activity.title}
        onBack={onBack}
        progress={progress}
        counter={`${index + 1} z ${pairs.length}`}
      />
      <main className="mx-auto max-w-2xl px-4 pt-6">
        <div className="rounded-3xl border border-stone-200 bg-white p-8 text-center shadow-sm">
          <div className="mb-4 flex items-center justify-center gap-2">
            <p className="text-xs font-bold uppercase tracking-widest text-brand-600">Fiszka</p>
            {supported && (
              <SpeakerButton
                segments={flashcardFrontSegments(pair.front, subject)}
                label="Wymów słówko"
                size="sm"
              />
            )}
          </div>
          <p className="text-3xl font-extrabold leading-snug text-stone-800 sm:text-4xl">{pair.front}</p>
          {revealed ? (
            <div className="mt-8">
              <div className="mx-auto max-w-sm rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-5">
                <div className="flex items-center justify-center gap-2">
                  <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">
                    {subject === 'jezyk_angielski' ? 'Znaczenie' : 'Odpowiedź'}
                  </p>
                  {supported && (
                    <SpeakerButton
                      segments={flashcardBackSegments(pair.back, subject)}
                      label="Wymów znaczenie"
                      size="sm"
                    />
                  )}
                </div>
                <p className="mt-1 text-2xl font-bold text-emerald-800">{pair.back}</p>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setRevealed(true)}
              className="mx-auto mt-8 flex min-h-[56px] items-center gap-2 rounded-2xl bg-brand-600 px-10 text-base font-bold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98]"
            >
              <ArrowRight className="h-5 w-5" /> Pokaż odpowiedź
            </button>
          )}
        </div>
        {revealed && (
          <button
            onClick={() => {
              if (index + 1 >= pairs.length) return;
              setIndex((i) => i + 1);
              setRevealed(false);
            }}
            disabled={index + 1 >= pairs.length}
            className="mx-auto mt-6 flex min-h-[52px] w-full max-w-xs items-center justify-center gap-2 rounded-2xl bg-stone-800 px-8 text-base font-bold text-white shadow-sm transition hover:bg-stone-900 active:scale-[0.98] disabled:opacity-40"
          >
            {index + 1 >= pairs.length ? 'To już wszystkie fiszki' : 'Następna'} <ArrowRight className="h-5 w-5" />
          </button>
        )}
      </main>
    </div>
  );
}

// ─── Quiz (from questions table) ────────────────────────────────────────────

export function QuizView({
  material,
  onBack,
}: {
  material: TopicMaterial | null;
  onBack: () => void;
}) {
  const [phase, setPhase] = useState<'loading' | 'error' | 'empty' | 'playing' | 'finished'>('loading');
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [topicTitle, setTopicTitle] = useState('');
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const { supported, settings, speak, stop } = useTts();
  const subject: Subject | undefined = material?.topic.subject;
  const vocab = useMemo(() => topicVocab(material?.pairs ?? [], subject), [material, subject]);
  const autoReadRef = useRef(false);

  useEffect(() => {
    if (!material) return;
    let cancelled = false;
    setPhase('loading');
    (async () => {
      const { data, error } = await supabase
        .from('questions')
        .select('id, type, prompt, options, correct_answer, explanation')
        .eq('topic_id', material.topic.id)
        .eq('type', 'mcq')
        .eq('status', 'approved')
        .order('position');
      if (cancelled) return;
      if (error) {
        setPhase('error');
        return;
      }
      const rows = prepareQuiz((data ?? []) as QuestionRow[]);
      if (rows.length === 0) {
        setPhase('empty');
        return;
      }
      setQuestions(rows);
      setTopicTitle(material.topic.title);
      setPhase('playing');
    })();
    return () => {
      cancelled = true;
    };
  }, [material]);

  const question = questions[index] ?? null;
  const progress = Math.round((index / Math.max(questions.length, 1)) * 100);

  // Stop speech when question changes; auto-read prompt if enabled.
  useEffect(() => {
    stop();
    if (supported && settings.autoRead && settings.readInstructions && autoReadRef.current && question && phase === 'playing') {
      speak(quizPromptSegments(question.prompt, vocab, subject));
    }
    autoReadRef.current = true;
  }, [index, question, phase, supported, settings.autoRead, settings.readInstructions, speak, stop, vocab, subject]);

  useEffect(() => () => stop(), [stop]);

  function restart() {
    setQuestions((list) => prepareQuiz(list));
    setIndex(0);
    setAnswers([]);
    setSelected(null);
    setRevealed(false);
    setPhase('playing');
  }

  if (phase === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#faf9f7]">
        <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
      </div>
    );
  }
  if (phase === 'error' || phase === 'empty') {
    return <ActivityEmpty onBack={onBack} />;
  }
  if (phase === 'finished') {
    return (
      <div className="min-h-screen bg-[#faf9f7]">
        <ActivityHeader title={activity_title_placeholder(topicTitle)} onBack={onBack} />
        <main className="mx-auto max-w-2xl px-4 py-8">
          <ScoreScreen score={computeScore(answers)} topicTitle={topicTitle} onRestart={restart} />
        </main>
      </div>
    );
  }

  const isLast = index + 1 >= questions.length;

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
    if (index + 1 >= questions.length) {
      setPhase('finished');
      return;
    }
    setIndex((i) => i + 1);
    setSelected(null);
    setRevealed(false);
  }

  return (
    <div className="min-h-screen bg-[#faf9f7] pb-10">
      <ActivityHeader
        title={activity_title_placeholder(topicTitle)}
        onBack={onBack}
        progress={progress}
        counter={`${index + 1} z ${questions.length}`}
      />
      <main className="mx-auto max-w-2xl px-4 pt-6">
        {question?.type === 'flashcard' ? (
          <div className="rounded-3xl border border-stone-200 bg-white p-8 text-center shadow-sm">
            <div className="mb-4 flex items-center justify-center gap-2">
              <p className="text-xs font-bold uppercase tracking-widest text-brand-600">Fiszka</p>
              {supported && settings.readInstructions && (
                <SpeakerButton
                  segments={flashcardFrontSegments(question.prompt, subject)}
                  label="Wymów słówko"
                  size="sm"
                />
              )}
            </div>
            <p className="text-3xl font-extrabold leading-snug text-stone-800 sm:text-4xl">{question.prompt}</p>
            {revealed ? (
              <div className="mt-8">
                <div className="mx-auto max-w-sm rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-5">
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
                <p className="text-xl font-extrabold leading-snug text-stone-800 sm:text-2xl">{question.prompt}</p>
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
                          segments={quizOptionSegments(option, vocab, subject, question.options ?? [])}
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
                    {selected === question.correct_answer ? 'Brawo, poprawna odpowiedź!' : 'Prawidłowa odpowiedź to:'}
                  </p>
                  {selected !== question.correct_answer && (
                    <div className="mt-1 flex items-center justify-center gap-2">
                      <p className="text-lg font-extrabold text-emerald-700">{question.correct_answer}</p>
                      {supported && (
                        <SpeakerButton
                          segments={quizOptionSegments(question.correct_answer, vocab, subject, question.options ?? [])}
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
      </main>
    </div>
  );
}

function activity_title_placeholder(title: string): string {
  return title || 'Quiz';
}

// ─── Matching pairs ─────────────────────────────────────────────────────────

export function MatchingView({
  activity,
  material,
  onBack,
}: {
  activity: LearningActivity;
  material: TopicMaterial | null;
  onBack: () => void;
}) {
  const pairs = useMemo(() => {
    const fromActivity = activityPairs(activity);
    return fromActivity.length > 0 ? fromActivity : material?.pairs ?? [];
  }, [activity, material]);

  const [lefts, setLefts] = useState<string[]>([]);
  const [rights, setRights] = useState<string[]>([]);
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [wrongPair, setWrongPair] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { supported, stop } = useTts();
  const subject: Subject | undefined = material?.topic.subject;

  useEffect(() => {
    if (pairs.length === 0) return;
    setLefts(shuffle(pairs.map((p) => p.front)));
    setRights(shuffle(pairs.map((p) => p.back)));
    setSelectedLeft(null);
    setMatched(new Set());
    setDone(false);
  }, [pairs]);

  useEffect(() => () => stop(), [stop]);

  if (pairs.length < 3) {
    return <ActivityEmpty onBack={onBack} />;
  }

  function pickRight(back: string) {
    if (!selectedLeft) return;
    const pair = pairs.find((p) => p.front === selectedLeft);
    if (pair && pair.back === back) {
      const next = new Set(matched);
      next.add(selectedLeft);
      next.add(back);
      setMatched(next);
      setSelectedLeft(null);
      if (next.size >= pairs.length * 2) setDone(true);
    } else {
      setWrongPair(back);
      setTimeout(() => setWrongPair(null), 600);
    }
  }

  function restart() {
    setLefts(shuffle(pairs.map((p) => p.front)));
    setRights(shuffle(pairs.map((p) => p.back)));
    setSelectedLeft(null);
    setMatched(new Set());
    setDone(false);
  }

  return (
    <div className="min-h-screen bg-[#faf9f7] pb-10">
      <ActivityHeader title={activity.title} onBack={onBack} />
      <main className="mx-auto max-w-2xl px-4 pt-6">
        {done ? (
          <ScoreScreen
            score={{ correct: pairs.length, total: pairs.length, percent: 100 }}
            topicTitle={activity.title}
            onRestart={restart}
          />
        ) : (
          <>
            <p className="mb-4 text-center text-sm font-semibold text-stone-500">
              Wybierz element z lewej kolumny, a potem jego parę z prawej.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <ul className="space-y-2">
                {lefts.map((front) => {
                  const isMatched = matched.has(front);
                  const isSelected = selectedLeft === front;
                  return (
                    <li key={front} className="flex items-center gap-1">
                      <button
                        onClick={() => !isMatched && setSelectedLeft(isSelected ? null : front)}
                        disabled={isMatched}
                        className={`min-h-[56px] flex-1 rounded-2xl border-2 px-4 py-3 text-left text-sm font-bold transition active:scale-[0.98] ${
                          isMatched
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-300 line-through'
                            : isSelected
                              ? 'border-brand-500 bg-brand-50 text-stone-800'
                              : 'border-stone-200 bg-white text-stone-800 hover:border-brand-300'
                        }`}
                      >
                        {front}
                      </button>
                      {supported && (
                        <SpeakerButton
                          segments={matchingLeftSegments(front, subject)}
                          label="Wymów słówko"
                          size="sm"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
              <ul className="space-y-2">
                {rights.map((back) => {
                  const isMatched = matched.has(back);
                  const isWrong = wrongPair === back;
                  return (
                    <li key={back} className="flex items-center gap-1">
                      <button
                        onClick={() => !isMatched && pickRight(back)}
                        disabled={isMatched}
                        className={`min-h-[56px] flex-1 rounded-2xl border-2 px-4 py-3 text-left text-sm font-bold transition active:scale-[0.98] ${
                          isMatched
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-300 line-through'
                            : isWrong
                              ? 'border-red-300 bg-red-50 text-red-700'
                              : 'border-stone-200 bg-white text-stone-800 hover:border-brand-300'
                        }`}
                      >
                        {back}
                      </button>
                      {supported && (
                        <SpeakerButton
                          segments={matchingRightSegments(back, subject)}
                          label="Wymów znaczenie"
                          size="sm"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

// ─── True / false ───────────────────────────────────────────────────────────

export function TrueFalseView({
  activity,
  material,
  onBack,
}: {
  activity: LearningActivity;
  material: TopicMaterial | null;
  onBack: () => void;
}) {
  const statements = useMemo(() => activityStatements(activity), [activity]);
  const [shuffled, setShuffled] = useState<typeof statements>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [picked, setPicked] = useState<boolean | null>(null);
  const { supported, settings, speak, stop } = useTts();
  const subject: Subject | undefined = material?.topic.subject;
  const vocab = useMemo(
    () => topicVocab(material?.pairs ?? [], subject),
    [material, subject],
  );
  const autoReadRef = useRef(false);

  useEffect(() => {
    setShuffled(shuffle(statements));
    setIndex(0);
    setAnswers([]);
    setRevealed(false);
    setPicked(null);
    autoReadRef.current = false;
  }, [statements]);

  // Stop speech on statement change; auto-read if enabled.
  useEffect(() => {
    stop();
    if (supported && settings.autoRead && settings.readInstructions && autoReadRef.current) {
      const st = shuffled[index];
      if (st) speak(statementSegments(st.text, subject, vocab));
    }
    autoReadRef.current = true;
  }, [index, shuffled, supported, settings.autoRead, settings.readInstructions, speak, stop, subject, vocab]);

  useEffect(() => () => stop(), [stop]);

  if (statements.length < 2) {
    return <ActivityEmpty onBack={onBack} />;
  }
  const statement = shuffled[index];
  if (!statement) return <ActivityEmpty onBack={onBack} />;
  const progress = Math.round((index / statements.length) * 100);
  const isLast = index + 1 >= statements.length;

  function pick(value: boolean) {
    if (revealed) return;
    setPicked(value);
    setRevealed(true);
    setAnswers((a) => [...a, value === statement.is_true]);
  }

  function next() {
    if (isLast) return;
    setIndex((i) => i + 1);
    setRevealed(false);
    setPicked(null);
  }

  function restart() {
    setShuffled(shuffle(statements));
    setIndex(0);
    setAnswers([]);
    setRevealed(false);
    setPicked(null);
  }

  return (
    <div className="min-h-screen bg-[#faf9f7] pb-10">
      <ActivityHeader
        title={activity.title}
        onBack={onBack}
        progress={progress}
        counter={`${index + 1} z ${statements.length}`}
      />
      <main className="mx-auto max-w-2xl px-4 pt-6">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-center shadow-sm">
          <div className="mb-1 flex items-center justify-center gap-2">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-600">Prawda czy fałsz?</p>
            {supported && settings.readInstructions && (
              <SpeakerButton
                segments={statementSegments(statement.text, subject, vocab)}
                label="Odsłuchaj zdanie"
                size="sm"
              />
            )}
          </div>
          <p className="text-xl font-extrabold leading-snug text-stone-800 sm:text-2xl">{statement.text}</p>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3" role="group" aria-label="Prawda czy fałsz">
          {[true, false].map((value) => {
            const state = !revealed ? 'idle' : picked === value ? (value === statement.is_true ? 'correct' : 'wrong') : 'dim';
            return (
              <button
                key={String(value)}
                onClick={() => pick(value)}
                disabled={revealed}
                className={`flex min-h-[72px] items-center justify-center gap-2 rounded-2xl border-2 text-lg font-extrabold transition active:scale-[0.98] ${
                  state === 'idle'
                    ? 'border-stone-200 bg-white text-stone-800 shadow-sm hover:border-brand-400 hover:bg-brand-50'
                    : state === 'correct'
                      ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                      : state === 'wrong'
                        ? 'border-red-300 bg-red-50 text-red-700'
                        : 'border-stone-200 bg-white text-stone-400'
                }`}
              >
                {state === 'correct' && <Check className="h-6 w-6" />}
                {state === 'wrong' && <X className="h-6 w-6" />}
                {value ? 'Prawda' : 'Fałsz'}
              </button>
            );
          })}
        </div>
        {revealed && (
          <>
            <div
              className={`mt-5 rounded-2xl border-2 p-4 text-center ${
                picked === statement.is_true
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-sky2-200 bg-sky2-50 text-sky2-800'
              }`}
            >
              <p className="font-bold">
                {picked === statement.is_true
                  ? 'Brawo, poprawna odpowiedź!'
                  : `To ${statement.is_true ? 'prawda' : 'fałsz'}.`}
              </p>
              {statement.explanation && <p className="mt-2 text-sm leading-relaxed">{statement.explanation}</p>}
            </div>
            {isLast ? (
              <button
                onClick={() => undefined}
                className="hidden"
                aria-hidden="true"
                tabIndex={-1}
              />
            ) : null}
            <button
              onClick={isLast ? () => setIndex(index) : next}
              className={`mx-auto mt-6 flex min-h-[52px] w-full max-w-xs items-center justify-center gap-2 rounded-2xl bg-stone-800 px-8 text-base font-bold text-white shadow-sm transition hover:bg-stone-900 active:scale-[0.98] ${isLast ? 'hidden' : ''}`}
            >
              Następne <ArrowRight className="h-5 w-5" />
            </button>
          </>
        )}
        {isLast && revealed && (
          <div className="mt-6">
            <ScoreScreen score={computeScore(answers)} topicTitle={activity.title} onRestart={restart} />
          </div>
        )}
      </main>
    </div>
  );
}

// ─── Sorting into baskets ───────────────────────────────────────────────────

const DRAG_START_PX = 6;

function basketAt(x: number, y: number): number | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const basket = el.closest<HTMLElement>('[data-basket]');
    if (basket) return Number(basket.dataset.basket);
  }
  return null;
}

export function SortingView({
  activity,
  material,
  onBack,
}: {
  activity: LearningActivity;
  material: TopicMaterial | null;
  onBack: () => void;
}) {
  const { groups, items } = useMemo(() => activitySorting(activity), [activity]);
  const [queue, setQueue] = useState(items);
  const [index, setIndex] = useState(0);
  /** Baskets already tried and wrong for the current card. */
  const [tried, setTried] = useState<number[]>([]);
  const [solved, setSolved] = useState(false);
  /** For every finished card: was the first choice right? */
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [drag, setDrag] = useState<{ x: number; y: number; over: number | null } | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const { supported, settings, speak, stop } = useTts();
  const subject: Subject | undefined = material?.topic.subject;
  const vocab = useMemo(() => topicVocab(material?.pairs ?? [], subject), [material, subject]);
  const autoReadRef = useRef(false);

  function restart() {
    setQueue(shuffle(items));
    setIndex(0);
    setTried([]);
    setSolved(false);
    setAnswers([]);
  }

  useEffect(() => {
    setQueue(shuffle(items));
    setIndex(0);
    setTried([]);
    setSolved(false);
    setAnswers([]);
    autoReadRef.current = false;
  }, [items]);

  // Stop speech when the card changes; auto-read it if enabled.
  useEffect(() => {
    stop();
    const card = queue[index];
    if (supported && settings.autoRead && autoReadRef.current && card) {
      speak(quizOptionSegments(card.text, vocab, subject));
    }
    autoReadRef.current = true;
  }, [index, queue, supported, settings.autoRead, speak, stop, vocab, subject]);

  useEffect(() => () => stop(), [stop]);

  if (validateActivity(activity).length > 0) return <ActivityEmpty onBack={onBack} />;

  const finished = index >= queue.length;
  const card = finished ? null : queue[index];
  const lastTried = tried[tried.length - 1];

  function choose(group: number) {
    if (!card || solved || tried.includes(group)) return;
    if (group === card.group) {
      setSolved(true);
      setAnswers((a) => [...a, tried.length === 0]);
    } else {
      setTried((t) => [...t, group]);
    }
  }

  function next() {
    setIndex((i) => i + 1);
    setTried([]);
    setSolved(false);
  }

  function endDrag(e: React.PointerEvent, drop: boolean) {
    const wasDragging = drag !== null;
    dragStart.current = null;
    setDrag(null);
    if (!drop || !wasDragging) return;
    const group = basketAt(e.clientX, e.clientY);
    if (group !== null) choose(group);
  }

  const inBasket = (group: number) =>
    queue.slice(0, solved ? index + 1 : index).filter((item) => item.group === group);

  const baskets = (
    <div
      role="group"
      aria-label="Koszyki"
      className={`mt-6 grid gap-3 ${groups.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}
    >
      {groups.map((name, g) => {
        const isRight = solved && card?.group === g;
        const isWrong = tried.includes(g);
        const content = inBasket(g);
        return (
          <button
            key={name}
            type="button"
            data-basket={g}
            aria-label={`Koszyk: ${name}`}
            onClick={() => choose(g)}
            disabled={finished || solved || isWrong}
            className={`flex min-h-[132px] flex-col items-center gap-2 rounded-b-[2rem] rounded-t-xl border-2 border-t-8 px-1.5 py-3 text-center transition ${
              isRight
                ? 'border-emerald-400 bg-emerald-50'
                : isWrong
                  ? 'border-red-300 bg-red-50 opacity-60'
                  : drag?.over === g
                    ? 'scale-105 border-violet-500 bg-violet-100'
                    : 'border-violet-300 bg-white enabled:hover:border-violet-500 enabled:active:scale-[0.98]'
            }`}
          >
            <span className="flex max-w-full items-center gap-1 text-base font-extrabold text-stone-800 [overflow-wrap:anywhere]">
              {isRight && <Check className="h-4 w-4 shrink-0 text-emerald-600" />}
              {isWrong && <X className="h-4 w-4 shrink-0 text-red-500" />}
              {name}
            </span>
            <span className="flex flex-wrap justify-center gap-1">
              {content.map((item) => (
                <span key={item.text} className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-800">
                  {item.text}
                </span>
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#faf9f7] pb-10">
      <ActivityHeader
        title={activity.title}
        onBack={onBack}
        progress={Math.round((index / queue.length) * 100)}
        counter={finished ? undefined : `${index + 1} z ${queue.length}`}
      />
      <main className="mx-auto max-w-2xl px-4 pt-6">
        {card ? (
          <>
            <p className="mb-4 text-center text-sm font-semibold text-stone-500">
              Do którego koszyka pasuje? Stuknij koszyk albo przeciągnij do niego kartę.
            </p>
            <div
              data-testid="sorting-card"
              onPointerDown={(e) => {
                if (!solved) dragStart.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerMove={(e) => {
                const start = dragStart.current;
                if (!start) return;
                const x = e.clientX - start.x;
                const y = e.clientY - start.y;
                if (!drag && Math.hypot(x, y) < DRAG_START_PX) return;
                if (!drag) e.currentTarget.setPointerCapture(e.pointerId);
                setDrag({ x, y, over: basketAt(e.clientX, e.clientY) });
              }}
              onPointerUp={(e) => endDrag(e, true)}
              onPointerCancel={(e) => endDrag(e, false)}
              style={drag ? { transform: `translate(${drag.x}px, ${drag.y}px) scale(0.6)` } : undefined}
              className={`relative mx-auto flex max-w-sm touch-none select-none items-center justify-center gap-3 rounded-3xl border-2 bg-white p-7 ${
                solved ? 'border-emerald-300' : 'cursor-grab border-stone-200'
              } ${drag ? 'z-10 cursor-grabbing opacity-80 shadow-xl' : 'shadow-sm'}`}
            >
              <p className="text-3xl font-extrabold leading-snug text-stone-800">{card.text}</p>
              {supported && (
                <SpeakerButton segments={quizOptionSegments(card.text, vocab, subject)} label="Odsłuchaj" size="sm" />
              )}
            </div>
            {baskets}
            <div aria-live="polite">
              {(solved || lastTried !== undefined) && (
                <div
                  className={`mt-5 rounded-2xl border-2 p-4 text-center ${
                    solved
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-sky2-200 bg-sky2-50 text-sky2-800'
                  }`}
                >
                  <p className="font-bold">
                    {solved ? `Brawo! Właściwy koszyk: ${groups[card.group]}.` : `To nie ten koszyk: ${groups[lastTried]}. Spróbuj jeszcze raz!`}
                  </p>
                  {card.hint && (
                    <div className="mt-2 flex items-center justify-center gap-2">
                      <p className="text-sm leading-relaxed">
                        {!solved && <span className="font-bold">Podpowiedź: </span>}
                        {card.hint}
                      </p>
                      {supported && (
                        <SpeakerButton segments={quizOptionSegments(card.hint, vocab, subject)} label="Odsłuchaj podpowiedź" size="sm" />
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            {solved && (
              <button
                onClick={next}
                className="mx-auto mt-6 flex min-h-[52px] w-full max-w-xs items-center justify-center gap-2 rounded-2xl bg-stone-800 px-8 text-base font-bold text-white shadow-sm transition hover:bg-stone-900 active:scale-[0.98]"
              >
                {index + 1 >= queue.length ? 'Zobacz wynik' : 'Następne'} <ArrowRight className="h-5 w-5" />
              </button>
            )}
          </>
        ) : (
          <>
            <ScoreScreen score={computeScore(answers)} topicTitle={activity.title} onRestart={restart} />
            <p className="mt-2 text-center text-sm font-semibold text-stone-500">Tak wyglądają pełne koszyki:</p>
            {baskets}
          </>
        )}
      </main>
    </div>
  );
}

function ActivityEmpty({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#faf9f7] px-4">
      <div className="max-w-md space-y-4 text-center">
        <div className="mb-2 flex justify-center">
          <div className="rounded-2xl bg-amber-50 p-4">
            <Shuffle className="h-10 w-10 text-amber-500" />
          </div>
        </div>
        <h1 className="text-xl font-bold text-stone-800">To ćwiczenie jest niedostępne</h1>
        <p className="text-stone-600">Wróć do tematu i wybierz inną aktywność.</p>
        <button
          onClick={onBack}
          className="mx-auto flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-brand-700"
        >
          <ArrowLeft className="h-4 w-4" /> Wróć do tematu
        </button>
      </div>
    </div>
  );
}

// ─── Activity entry point ───────────────────────────────────────────────────

export default function ActivityPage({
  subjectSlug,
  topicSlug,
  activityType,
  navigate,
}: {
  subjectSlug: string;
  topicSlug: string;
  activityType: string;
  navigate: (to: string) => void;
}) {
  const [phase, setPhase] = useState<'loading' | 'ready'>('loading');
  const [material, setMaterial] = useState<TopicMaterial | null>(null);
  const [activity, setActivity] = useState<LearningActivity | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    loadTopicMaterial(topicSlug).then((res) => {
      if (cancelled) return;
      setMaterial(res.material ?? null);
      const found = (res.material?.activities ?? []).find((a) => a.activity_type === activityType);
      setActivity(found ?? null);
      setPhase('ready');
    });
    return () => {
      cancelled = true;
    };
  }, [topicSlug, activityType]);

  const back = () => navigate(`/subjects/${subjectSlug}/topics/${topicSlug}`);

  if (phase === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#faf9f7]">
        <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
      </div>
    );
  }

  if (!activity) {
    return <ActivityEmpty onBack={back} />;
  }

  switch (activity.activity_type) {
    case 'flashcards':
      return <FlashcardsView activity={activity} material={material} onBack={back} />;
    case 'quiz':
      return <QuizView material={material} onBack={back} />;
    case 'matching':
      return <MatchingView activity={activity} material={material} onBack={back} />;
    case 'sorting':
      return <SortingView activity={activity} material={material} onBack={back} />;
    case 'true_false':
      return <TrueFalseView activity={activity} material={material} onBack={back} />;
    default:
      return <ActivityEmpty onBack={back} />;
  }
}

export { loadTopicMaterial };
