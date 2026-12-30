// Admin form for one flashcard or quiz question. Edits stay local until saved,
// so students never see a half-finished exercise.

import { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { validateQuestion } from '@/lib/quiz';
import type { Question, QuestionType } from '@/lib/types';

const inputCls =
  'min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200';

export type QuestionFields = Pick<Question, 'type' | 'prompt' | 'options' | 'correct_answer' | 'explanation'>;

export function QuestionForm({
  type,
  question,
  onSave,
  onCancel,
}: {
  type: QuestionType;
  question?: Question;
  /** Resolves true when saved; the form stays open otherwise. */
  onSave: (fields: QuestionFields) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [prompt, setPrompt] = useState(question?.prompt ?? '');
  const [back, setBack] = useState(question?.correct_answer ?? '');
  const [options, setOptions] = useState<string[]>(() =>
    Array.from({ length: 4 }, (_, i) => question?.options?.[i] ?? '')
  );
  const [correctIdx, setCorrectIdx] = useState(() =>
    question?.correct_answer ? (question.options ?? []).indexOf(question.correct_answer) : -1
  );
  const [explanation, setExplanation] = useState(question?.explanation ?? '');
  const [issue, setIssue] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    const isQuiz = type === 'mcq';
    const fields: QuestionFields = {
      type,
      prompt: prompt.trim(),
      options: isQuiz ? options.map((o) => o.trim()) : null,
      correct_answer: (isQuiz ? options[correctIdx] ?? '' : back).trim(),
      explanation: explanation.trim(),
    };
    const issues = validateQuestion(fields);
    setIssue(issues[0] ?? null);
    if (issues.length > 0) return;
    setSaving(true);
    const saved = await onSave(fields);
    if (!saved) setSaving(false);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="w-full space-y-3 rounded-xl border-2 border-brand-200 bg-brand-50/40 p-4"
    >
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-stone-600">
          {type === 'mcq' ? 'Treść pytania' : 'Przód fiszki'}
        </span>
        <input value={prompt} onChange={(e) => setPrompt(e.target.value)} className={inputCls} autoFocus />
      </label>
      {type === 'mcq' ? (
        <>
          <fieldset>
            <legend className="mb-1 text-xs font-semibold text-stone-600">Odpowiedzi – zaznacz poprawną</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {options.map((option, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`correct-${question?.id ?? 'new'}`}
                    checked={correctIdx === i}
                    onChange={() => setCorrectIdx(i)}
                    aria-label={`Odpowiedź ${i + 1} jest poprawna`}
                    className="h-5 w-5 shrink-0 accent-emerald-600"
                  />
                  <input
                    value={option}
                    onChange={(e) => setOptions((list) => list.map((o, j) => (j === i ? e.target.value : o)))}
                    placeholder={`Odpowiedź ${i + 1}`}
                    aria-label={`Odpowiedź ${i + 1}`}
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-stone-600">
              Wyjaśnienie dla ucznia (opcjonalnie)
            </span>
            <textarea
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              rows={2}
              className={`${inputCls} py-2`}
            />
          </label>
        </>
      ) : (
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-stone-600">Tył fiszki</span>
          <input value={back} onChange={(e) => setBack(e.target.value)} className={inputCls} />
        </label>
      )}
      {issue && (
        <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-sm text-red-700">
          {issue}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[44px] items-center gap-2 rounded-xl bg-stone-800 px-4 text-sm font-semibold text-white transition hover:bg-stone-900 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Zapisz
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] rounded-xl px-4 text-sm font-semibold text-stone-600 transition hover:bg-stone-100"
        >
          Anuluj
        </button>
      </div>
    </form>
  );
}
