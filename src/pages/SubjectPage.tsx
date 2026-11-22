import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, FolderOpen, Loader2, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getSubjectBySlug } from '@/lib/subjects';
import type { Topic } from '@/lib/types';

export default function SubjectPage({
  subjectSlug,
  navigate,
}: {
  subjectSlug: string;
  navigate: (to: string) => void;
}) {
  const subject = getSubjectBySlug(subjectSlug);
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!subject) return;
    let cancelled = false;
    supabase
      .from('topics')
      .select('*')
      .eq('subject', subject.dbValue)
      .eq('is_published', true)
      .order('grade')
      .order('title')
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) setError(true);
        else setTopics((data ?? []) as Topic[]);
      });
    return () => {
      cancelled = true;
    };
  }, [subject]);

  if (!subject) {
    return (
      <Shell>
        <p className="text-stone-700">Nie znaleziono takiego przedmiotu.</p>
        <BackHome />
      </Shell>
    );
  }

  const grouped = groupByUnit(topics ?? []);

  return (
    <div className="min-h-screen bg-[#faf9f7]">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4">
          <button
            onClick={() => navigate('/')}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-stone-600 transition hover:bg-stone-100"
          >
            <ArrowLeft className="h-4 w-4" /> Strona główna
          </button>
          <span className="font-display text-lg font-bold text-stone-800">{subject.label}</span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-2xl font-extrabold text-stone-800 sm:text-3xl">
          Tematy do ćwiczeń
        </h1>

        {error && (
          <p className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">
            Nie udało się pobrać tematów. Odśwież stronę.
          </p>
        )}
        {topics === null && !error && (
          <div className="mt-8 flex items-center gap-3 text-stone-500">
            <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
            <span className="text-sm">Ładowanie tematów…</span>
          </div>
        )}
        {topics !== null && topics.length === 0 && (
          <div className="mt-8 rounded-2xl border-2 border-dashed border-stone-200 bg-white p-10 text-center">
            <Sparkles className="mx-auto mb-3 h-10 w-10 text-amber-400" />
            <p className="font-bold text-stone-700">Tu jeszcze nic nie ma</p>
            <p className="mt-1 text-sm text-stone-500">
              Nowe tematy pojawią się wkrótce. Wróć później!
            </p>
          </div>
        )}

        <div className="mt-6 space-y-8">
          {grouped.map((group) => (
            <section key={group.unit}>
              {group.unit && (
                <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-stone-500">
                  <FolderOpen className="h-4 w-4 text-brand-600" /> {group.unit}
                </h2>
              )}
              <ul className="grid gap-3 sm:grid-cols-2">
                {group.topics.map((t) => (
                  <li key={t.id}>
                    <button
                      onClick={() => navigate(`/subjects/${subjectSlug}/topics/${t.slug}`)}
                      className="flex min-h-[72px] w-full items-center gap-4 rounded-2xl border border-stone-200 bg-white p-5 text-left shadow-sm transition hover:border-brand-300 hover:shadow"
                    >
                      <BookOpen className="h-6 w-6 shrink-0 text-brand-600" />
                      <span>
                        <span className="block font-bold text-stone-800">{t.title}</span>
                        <span className="text-xs text-stone-500">Klasa {t.grade}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}

// Topics whose title contains a unit marker ("Unit 1", "rozdział 2"…) are
// grouped under it; everything else lands in one shared group.
function groupByUnit(topics: Topic[]): { unit: string | null; topics: Topic[] }[] {
  const groups = new Map<string, Topic[]>();
  const general: Topic[] = [];
  for (const t of topics) {
    const match = t.title.match(/\b(unit\s*\d+|rozdzia[łl]\s*\d+|dzia[łl]\s*\d+)\b/i);
    if (match) {
      const key = match[0].replace(/\s+/, ' ').replace(/^./, (c) => c.toUpperCase());
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(t);
    } else {
      general.push(t);
    }
  }
  const out: { unit: string | null; topics: Topic[] }[] = [];
  for (const [unit, list] of groups) out.push({ unit, topics: list });
  if (general.length > 0) out.push({ unit: null, topics: general });
  return out;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#faf9f7] px-4">
      <div className="max-w-md space-y-4 text-center">{children}</div>
    </div>
  );
}

function BackHome() {
  return (
    <a href="/" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-brand-700">
      <ArrowLeft className="h-4 w-4" /> Strona główna
    </a>
  );
}
