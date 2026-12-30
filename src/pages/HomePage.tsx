import { BookOpen, Languages, Leaf } from 'lucide-react';
import { getEnabledSubjects } from '@/lib/subjects';

const ICONS = {
  languages: Languages,
  book: BookOpen,
  calculator: BookOpen,
  leaf: Leaf,
} as const;

function UkFlagIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 60" className={className} role="img" aria-label="Flaga UK">
      <clipPath id="ukClip">
        <circle cx="30" cy="30" r="28" />
      </clipPath>
      <g clipPath="url(#ukClip)">
        <rect width="60" height="60" fill="#012169" />
        <path d="M0 0 L60 60 M60 0 L0 60" stroke="#fff" strokeWidth="10" />
        <path d="M0 0 L60 60 M60 0 L0 60" stroke="#C8102E" strokeWidth="5" />
        <path d="M30 0 V60 M0 30 H60" stroke="#fff" strokeWidth="10" />
        <path d="M30 0 V60 M0 30 H60" stroke="#C8102E" strokeWidth="5" />
      </g>
      <circle cx="30" cy="30" r="28" fill="none" stroke="#e7e5e4" strokeWidth="1.5" />
    </svg>
  );
}

export default function HomePage({ navigate }: { navigate: (to: string) => void }) {
  const subjects = getEnabledSubjects();

  return (
    <div className="min-h-screen bg-[#faf9f7]">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100">
            <BookOpen className="h-5 w-5 text-brand-600" />
          </span>
          <span className="font-display text-xl font-bold text-stone-800">Strefa Nauki</span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
        <h1 className="text-center font-display text-3xl font-extrabold leading-tight text-stone-800 sm:text-4xl">
          Czego się dziś uczymy?
        </h1>
        <p className="mt-3 text-center text-stone-600">
          Wybierz przedmiot i zaczynaj ćwiczyć – bez logowania.
        </p>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {subjects.map((subject) => {
            const Icon = ICONS[subject.icon];
            const isEnglish = subject.slug === 'english';
            return (
              <button
                key={subject.slug}
                onClick={() => navigate(`/subjects/${subject.slug}`)}
                className="group flex min-h-[160px] flex-col items-center justify-center gap-3 rounded-3xl border-2 border-stone-200 bg-white p-8 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-400 hover:shadow-md active:scale-[0.98]"
                aria-label={subject.label}
              >
                <span
                  className={`flex h-16 w-16 items-center justify-center rounded-2xl transition group-hover:scale-105 ${
                    isEnglish ? 'bg-sky2-100' : 'bg-brand-100 text-brand-600'
                  }`}
                >
                  {isEnglish ? (
                    <UkFlagIcon className="h-12 w-12 rounded-full" />
                  ) : (
                    <Icon className="h-8 w-8" />
                  )}
                </span>
                <span className="font-display text-xl font-bold text-stone-800">{subject.label}</span>
              </button>
            );
          })}
        </div>
      </main>

      <footer className="pb-8 text-center text-xs text-stone-400">
        <p>Nie zbieramy żadnych danych osobowych ani wyników uczniów.</p>
      </footer>
    </div>
  );
}
