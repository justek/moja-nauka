import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  CircleAlert,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  isActivityStale,
  validateActivity,
  type LearningActivity,
} from '@/lib/activities';
import type { Question, Subject } from '@/lib/types';
import { PronunciationTester, detectLang } from '@/lib/tts';

const inputCls =
  'min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-sm text-stone-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200';

export interface EditorProps {
  activity: LearningActivity;
  questions: Question[];
  sourceVersion: string;
  subject?: Subject;
  /** Resolves true when the content was saved. */
  onChange: (content: Record<string, unknown>) => Promise<boolean>;
  onPublishToggle: (publish: boolean) => Promise<void>;
}

function IconBtn({
  onClick,
  label,
  disabled,
  danger,
  children,
}: {
  onClick: () => void;
  label: string;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex h-11 w-11 items-center justify-center rounded-lg transition ${
        danger ? 'text-red-500 hover:bg-red-50' : 'text-stone-500 hover:bg-stone-100'
      } disabled:opacity-30`}
    >
      {children}
    </button>
  );
}

function AddRow({ label, onAdd, disabled }: { label: string; onAdd: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onAdd}
      disabled={disabled}
      className="flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-dashed border-stone-300 px-4 text-sm font-semibold text-stone-600 transition hover:border-brand-400 hover:text-brand-700 disabled:opacity-40"
    >
      <Plus className="h-4 w-4" /> {label}
    </button>
  );
}

type Pair = { front: string; back: string; image?: string; audio?: string };

type Statement = { text: string; is_true: boolean; explanation?: string };

const isComplete = (row: Pair | Statement) =>
  'text' in row ? Boolean(row.text.trim()) : Boolean(row.front.trim() && row.back.trim());

/**
 * Local copy of the activity's rows. Nothing is written until `save`, so a new
 * empty row stays on screen and typing does not withdraw a published exercise.
 */
function useRows<T extends Pair | Statement>(props: EditorProps, key: 'pairs' | 'statements') {
  const saved = JSON.stringify(props.activity.content[key] ?? []);
  const [rows, setRows] = useState<T[]>(() => JSON.parse(saved) as T[]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setRows(JSON.parse(saved) as T[]);
    setDirty(false);
  }, [saved, props.activity.id]);

  function mutate(next: T[]) {
    setRows(next);
    setDirty(true);
  }

  async function save() {
    setSaving(true);
    const ok = await props.onChange({ [key]: rows });
    setSaving(false);
    if (ok) setDirty(false);
  }

  const frame = { dirty, saving, onSave: save, incomplete: !rows.every(isComplete) };
  return { rows, mutate, frame };
}

// ─── Flashcards editor ───────────────────────────────────────────────────────

export function FlashcardsEditor(props: EditorProps) {
  const { rows: pairs, mutate, frame } = useRows<Pair>(props, 'pairs');
  const [revealed, setRevealed] = useState(false);

  function edit(i: number, patch: Partial<Pair>) {
    mutate(pairs.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  }
  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= pairs.length) return;
    const next = [...pairs];
    [next[i], next[j]] = [next[j], next[i]];
    mutate(next);
  }

  return (
    <EditorFrame {...props} edit={frame} previewLabel="Uczeń odkrywa tył fiszki dotknięciem karty">
      {pairs.map((p, i) => (
        <div key={i} className="rounded-xl border border-stone-200 bg-white p-3">
          <div className="flex items-start gap-2">
            <div className="flex-1 space-y-2">
              <input value={p.front} onChange={(e) => edit(i, { front: e.target.value })} placeholder="Przód fiszki (np. ball)" className={inputCls} aria-label={`Przód fiszki ${i + 1}`} />
              <PronunciationTester text={p.front} defaultLang={detectLang(p.front, props.subject)} label="Testuj wymowę" />
              <input value={p.back} onChange={(e) => edit(i, { back: e.target.value })} placeholder="Tył fiszki (np. piłka)" className={inputCls} aria-label={`Tył fiszki ${i + 1}`} />
              <PronunciationTester text={p.back} defaultLang={detectLang(p.back, props.subject)} label="Testuj wymowę" />
              <input
                value={p.image ?? ''}
                onChange={(e) => edit(i, { image: e.target.value })}
                placeholder="Adres obrazka (opcjonalnie)"
                className={`${inputCls} text-xs`}
                aria-label={`Obrazek fiszki ${i + 1}`}
              />
              <input
                value={p.audio ?? ''}
                onChange={(e) => edit(i, { audio: e.target.value })}
                placeholder="Adres nagrania audio (opcjonalnie)"
                className={`${inputCls} text-xs`}
                aria-label={`Audio fiszki ${i + 1}`}
              />
            </div>
            <div className="flex flex-col">
              <IconBtn label="Przenieś w górę" onClick={() => move(i, -1)} disabled={i === 0}>
                <ChevronUp className="h-4 w-4" />
              </IconBtn>
              <IconBtn label="Przenieś w dół" onClick={() => move(i, 1)} disabled={i === pairs.length - 1}>
                <ChevronDown className="h-4 w-4" />
              </IconBtn>
            </div>
            <div className="flex flex-col">
              <IconBtn label="Powiel fiszkę" onClick={() => mutate([...pairs.slice(0, i + 1), { ...p }, ...pairs.slice(i + 1)])}>
                <Plus className="h-4 w-4" />
              </IconBtn>
              <IconBtn label="Usuń fiszkę" danger onClick={() => mutate(pairs.filter((_, idx) => idx !== i))}>
                <Trash2 className="h-4 w-4" />
              </IconBtn>
            </div>
          </div>
        </div>
      ))}
      <AddRow label="Dodaj fiszkę" onAdd={() => mutate([...pairs, { front: '', back: '' }])} disabled={pairs.some((p) => !p.front.trim() || !p.back.trim())} />
      {pairs.length > 0 && (
        <div className="rounded-xl bg-stone-50 p-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-stone-500">Podgląd fiszki</p>
          <button
            type="button"
            onClick={() => setRevealed(!revealed)}
            className="flex min-h-[72px] w-full items-center justify-center rounded-xl border-2 border-blue-200 bg-white p-4 text-center font-semibold text-stone-800 transition hover:border-blue-400"
          >
            {revealed ? `${pairs[0].front} → ${pairs[0].back}` : pairs[0].front}
          </button>
        </div>
      )}
    </EditorFrame>
  );
}

// ─── Matching editor ─────────────────────────────────────────────────────────

export function MatchingEditor(props: EditorProps) {
  const { rows: pairs, mutate, frame } = useRows<Pair>(props, 'pairs');

  function edit(i: number, patch: Partial<Pair>) {
    mutate(pairs.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  }

  return (
    <EditorFrame {...props} edit={frame} previewLabel="Uczniowie widzą kolumny w losowej kolejności i łączą pary dotknięciem">
      {pairs.map((p, i) => (
        <div key={i} className="rounded-xl border border-stone-200 bg-white p-3">
          <div className="flex items-start gap-2">
            <div className="flex-1 space-y-2">
              <input value={p.front} onChange={(e) => edit(i, { front: e.target.value })} placeholder="Lewa strona (np. ball)" className={inputCls} aria-label={`Lewa strona pary ${i + 1}`} />
              <PronunciationTester text={p.front} defaultLang={detectLang(p.front, props.subject)} label="Testuj wymowę" />
              <input value={p.back} onChange={(e) => edit(i, { back: e.target.value })} placeholder="Prawa strona (np. piłka)" className={inputCls} aria-label={`Prawa strona pary ${i + 1}`} />
              <PronunciationTester text={p.back} defaultLang={detectLang(p.back, props.subject)} label="Testuj wymowę" />
              <input
                value={p.image ?? ''}
                onChange={(e) => edit(i, { image: e.target.value })}
                placeholder="Adres obrazka (opcjonalnie)"
                className={`${inputCls} text-xs`}
                aria-label={`Obrazek pary ${i + 1}`}
              />
            </div>
            <div className="flex flex-col">
              <IconBtn label="Powiel parę" onClick={() => mutate([...pairs.slice(0, i + 1), { ...p }, ...pairs.slice(i + 1)])}>
                <Plus className="h-4 w-4" />
              </IconBtn>
              <IconBtn label="Usuń parę" danger onClick={() => mutate(pairs.filter((_, idx) => idx !== i))}>
                <Trash2 className="h-4 w-4" />
              </IconBtn>
            </div>
          </div>
        </div>
      ))}
      <AddRow label="Dodaj parę" onAdd={() => mutate([...pairs, { front: '', back: '' }])} disabled={pairs.some((p) => !p.front.trim() || !p.back.trim())} />
    </EditorFrame>
  );
}

// ─── True/False editor ───────────────────────────────────────────────────────

export function TrueFalseEditor(props: EditorProps) {
  const { rows: statements, mutate, frame } = useRows<Statement>(props, 'statements');

  function edit(i: number, patch: Partial<Statement>) {
    mutate(statements.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  }

  return (
    <EditorFrame {...props} edit={frame} previewLabel="Uczeń wybiera Prawda lub Fałsz i od razu widzi wyjaśnienie">
      {statements.map((s, i) => (
        <div key={i} className="rounded-xl border border-stone-200 bg-white p-3">
          <div className="flex items-start gap-2">
            <div className="flex-1 space-y-2">
              <input value={s.text} onChange={(e) => edit(i, { text: e.target.value })} placeholder="Treść zdania" className={inputCls} aria-label={`Zdanie ${i + 1}`} />
              <PronunciationTester text={s.text} defaultLang="pl-PL" label="Testuj wymowę" />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => edit(i, { is_true: true })}
                  className={`min-h-[44px] flex-1 rounded-lg border px-3 text-sm font-semibold transition ${
                    s.is_true ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-stone-200 bg-white text-stone-500'
                  }`}
                >
                  Prawda
                </button>
                <button
                  type="button"
                  onClick={() => edit(i, { is_true: false })}
                  className={`min-h-[44px] flex-1 rounded-lg border px-3 text-sm font-semibold transition ${
                    !s.is_true ? 'border-red-400 bg-red-50 text-red-600' : 'border-stone-200 bg-white text-stone-500'
                  }`}
                >
                  Fałsz
                </button>
              </div>
              <input value={s.explanation ?? ''} onChange={(e) => edit(i, { explanation: e.target.value })} placeholder="Wyjaśnienie poprawnej odpowiedzi" className={`${inputCls} text-xs`} aria-label={`Wyjaśnienie zdania ${i + 1}`} />
            </div>
            <div className="flex flex-col">
              <IconBtn label="Powiel zdanie" onClick={() => mutate([...statements.slice(0, i + 1), { ...s }, ...statements.slice(i + 1)])}>
                <Plus className="h-4 w-4" />
              </IconBtn>
              <IconBtn label="Usuń zdanie" danger onClick={() => mutate(statements.filter((_, idx) => idx !== i))}>
                <Trash2 className="h-4 w-4" />
              </IconBtn>
            </div>
          </div>
        </div>
      ))}
      <AddRow label="Dodaj zdanie" onAdd={() => mutate([...statements, { text: '', is_true: true }])} disabled={statements.some((s) => !s.text.trim())} />
    </EditorFrame>
  );
}

// ─── Quiz editor ─────────────────────────────────────────────────────────────

export function QuizEditor(props: EditorProps) {
  const mcq = props.questions.filter((q) => q.type === 'mcq');
  const [idx, setIdx] = useState(0);
  const current = mcq[Math.min(idx, Math.max(mcq.length - 1, 0))];

  return (
    <EditorFrame {...props} previewLabel="Uczeń widzi jedno pytanie z czterema odpowiedziami">
      {mcq.length === 0 ? (
        <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-500">
          Ten temat nie ma jeszcze pytań zamkniętych. Wygeneruj je przyciskiem „Generuj pytania (AI)” powyżej.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {mcq.map((q, i) => (
              <button
                key={q.id}
                type="button"
                onClick={() => setIdx(i)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition ${
                  current?.id === q.id ? 'bg-emerald-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                }`}
              >
                Pytanie {i + 1}
              </button>
            ))}
          </div>
          {current && (
            <div className="rounded-xl border border-stone-200 bg-white p-3">
              <p className="text-sm font-semibold text-stone-800">{current.prompt}</p>
              <p className="mt-1 text-xs text-stone-500">
                Poprawna odpowiedź: <span className="font-semibold text-emerald-700">{current.correct_answer}</span>
                {current.explanation ? ` — ${current.explanation}` : ''}
              </p>
              {current.options && <p className="mt-1 text-xs text-stone-500">Opcje: {current.options.join(' · ')}</p>}
              <p className="mt-2 text-xs text-stone-400">Pytania edytujesz ikoną ołówka na liście „Pytania quizu” powyżej.</p>
            </div>
          )}
        </>
      )}
    </EditorFrame>
  );
}

// ─── Editor frame: staleness, validation, approve/publish ────────────────────

function EditorFrame({
  activity,
  sourceVersion,
  onPublishToggle,
  children,
  previewLabel,
  edit,
}: Omit<EditorProps, 'onChange' | 'subject'> & {
  children: React.ReactNode;
  previewLabel: string;
  edit?: { dirty: boolean; saving: boolean; incomplete: boolean; onSave: () => Promise<void> };
}) {
  const issues = validateActivity(activity);
  const stale = isActivityStale(activity, sourceVersion);

  return (
    <div className="mt-3 space-y-3 rounded-xl border-2 border-brand-200 bg-brand-50/40 p-4">
      {stale && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          Materiał zmienił się od wygenerowania tego ćwiczenia. Zapisz treść poniżej, aby oznaczyć ją jako sprawdzoną, albo wygeneruj ponownie — ręczne zmiany nie zostaną nadpisane bez Twojej zgody.
        </p>
      )}
      {children}
      {issues.length > 0 && (
        <ul className="space-y-1 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {issues.map((msg) => (
            <li key={msg} className="flex items-start gap-2">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {msg}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-stone-500">{previewLabel}</p>
      {edit?.dirty && (
        <p className="text-xs font-semibold text-amber-700">
          {edit.incomplete ? 'Uzupełnij lub usuń puste pozycje, aby zapisać.' : 'Masz niezapisane zmiany.'}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-brand-100 pt-3">
        {edit && (
          <button
            type="button"
            onClick={() => void edit.onSave()}
            disabled={(!edit.dirty && !stale) || edit.incomplete || edit.saving}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-stone-800 px-4 text-sm font-semibold text-white transition hover:bg-stone-900 disabled:opacity-40"
          >
            {edit.saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Zapisz zmiany
          </button>
        )}
        {activity.status === 'published' ? (
          <button
            type="button"
            onClick={() => void onPublishToggle(false)}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"
          >
            Cofnij publikację
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void onPublishToggle(true)}
            disabled={issues.length > 0 || edit?.dirty}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
          >
            <CircleCheck className="h-4 w-4" /> Zatwierdź i opublikuj
          </button>
        )}
      </div>
    </div>
  );
}
