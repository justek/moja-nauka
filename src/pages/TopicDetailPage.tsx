import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  X,
  Layers,
  ListChecks,
  Loader2,
  Puzzle,
  ShoppingBasket,
  Sparkles,
  GraduationCap,
} from 'lucide-react';
import {
  ACTIVITY_DESCRIPTIONS,
  ACTIVITY_LABELS,
  type ActivityType,
  type LearningActivity,
} from '@/lib/activities';
import { getSubjectByDbValue } from '@/lib/subjects';
import { activityCardCount, buildMaterialSections, loadTopicMaterial, type TopicMaterial } from '@/lib/topicData';
import { AudioSettingsPanel, FallbackWarningBanner } from '@/lib/tts';

type Phase = 'loading' | 'notfound' | 'error' | 'ready';

export default function TopicDetailPage({
  subjectSlug,
  topicSlug,
  navigate,
}: {
  subjectSlug: string;
  topicSlug: string;
  navigate: (to: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [material, setMaterial] = useState<TopicMaterial | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    loadTopicMaterial(topicSlug).then((res) => {
      if (cancelled) return;
      if (res.error === 'notfound') setPhase('notfound');
      else if (res.error) setPhase('error');
      else {
        setMaterial(res.material ?? null);
        setPhase('ready');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [topicSlug]);

  if (phase === 'loading') {
    return (
      <Centered>
        <div className="flex items-center gap-3 text-stone-500">
          <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
          <span className="text-sm">Ładowanie tematu…</span>
        </div>
      </Centered>
    );
  }

  if (phase === 'error') {
    return (
      <Centered>
        <p className="text-stone-700">Wystąpił błąd podczas ładowania tematu. Odśwież stronę.</p>
        <BackToSubject subjectSlug={subjectSlug} navigate={navigate} />
      </Centered>
    );
  }

  if (phase === 'notfound' || !material) {
    return (
      <Centered>
        <div className="mb-4 flex justify-center">
          <div className="rounded-2xl bg-amber-50 p-4">
            <GraduationCap className="h-10 w-10 text-amber-500" />
          </div>
        </div>
        <h1 className="mb-2 text-xl font-bold text-stone-800">Nie znaleziono tematu</h1>
        <p className="text-stone-600">Ten temat nie istnieje lub nie został jeszcze opublikowany.</p>
        <BackToSubject subjectSlug={subjectSlug} navigate={navigate} />
      </Centered>
    );
  }

  const subject = getSubjectByDbValue(material.topic.subject);
  const sections = buildMaterialSections(material);
  const hasActivities = material.activities.length > 0;

  return (
    <div className="min-h-screen bg-[#faf9f7] pb-16">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4">
          <button
            onClick={() => navigate(subject ? `/subjects/${subject.slug}` : '/')}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-stone-600 transition hover:bg-stone-100"
          >
            <ArrowLeft className="h-4 w-4" /> {subject ? subject.label : 'Strona główna'}
          </button>
          <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-bold text-stone-500">
            Klasa {material.topic.grade}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-brand-600">{subject ? subject.label : ''}</p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-stone-800 sm:text-3xl">{material.topic.title}</h1>
          {material.topic.description.trim() && (
            <p className="mt-2 leading-relaxed text-stone-600">{material.topic.description}</p>
          )}
        </div>

        {/* Przejrzyj materiał */}
        <button
          onClick={() => navigate(`/subjects/${subjectSlug}/topics/${topicSlug}/material`)}
          className="group flex w-full items-center gap-4 rounded-3xl border-2 border-brand-200 bg-white p-6 text-left shadow-sm transition hover:border-brand-400 hover:shadow"
        >
          <span className="rounded-2xl bg-brand-100 p-4 transition group-hover:bg-brand-200">
            <BookOpen className="h-8 w-8 text-brand-600" />
          </span>
          <span className="flex-1">
            <span className="block text-lg font-extrabold text-stone-800">Przejrzyj materiał</span>
            <span className="mt-0.5 block text-sm text-stone-500">
              {sections.length > 0
                ? sections.map((s) => s.title).join(' · ')
                : 'Notatki z lekcji'}
            </span>
          </span>
          <ArrowLeft className="h-5 w-5 rotate-180 text-brand-400 transition group-hover:translate-x-1" />
        </button>

        {/* A teraz poćwicz! */}
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-stone-800">
            <Sparkles className="h-5 w-5 text-amber-500" /> Wybierz ćwiczenie
          </h2>
          <div className="mb-4">
            <AudioSettingsPanel />
          </div>
          <div className="mb-4">
            <FallbackWarningBanner />
          </div>
          {!hasActivities ? (
            <div className="rounded-2xl border-2 border-dashed border-stone-200 bg-white p-6 text-center">
              <p className="font-semibold text-stone-700">Do tego tematu nie ma jeszcze ćwiczeń.</p>
              <p className="mt-1 text-sm text-stone-500">
                Przejrzyj materiał powyżej – ćwiczenia pojawią się wkrótce.
              </p>
            </div>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {material.activities.map((a) => (
                <ActivityCardItem key={a.id} activity={a} subjectSlug={subjectSlug} topicSlug={topicSlug} navigate={navigate} />
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}

interface ActivityTheme {
  card: string;
  iconBg: string;
  icon: string;
  badge: string;
  countText: string;
  arrow: string;
}

const THEMES: Record<ActivityType, ActivityTheme> = {
  flashcards: {
    card: 'border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 hover:border-blue-400',
    iconBg: 'bg-blue-100 group-hover:bg-blue-200',
    icon: 'text-blue-600',
    badge: 'bg-blue-600',
    countText: 'text-blue-700',
    arrow: 'text-blue-400',
  },
  sorting: {
    card: 'border-violet-200 bg-gradient-to-br from-violet-50 to-purple-50 hover:border-violet-400',
    iconBg: 'bg-violet-100 group-hover:bg-violet-200',
    icon: 'text-violet-600',
    badge: 'bg-violet-600',
    countText: 'text-violet-700',
    arrow: 'text-violet-400',
  },
  quiz: {
    card: 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-green-50 hover:border-emerald-400',
    iconBg: 'bg-emerald-100 group-hover:bg-emerald-200',
    icon: 'text-emerald-600',
    badge: 'bg-emerald-600',
    countText: 'text-emerald-700',
    arrow: 'text-emerald-400',
  },
  matching: {
    card: 'border-orange-200 bg-gradient-to-br from-orange-50 to-amber-50 hover:border-orange-400',
    iconBg: 'bg-orange-100 group-hover:bg-orange-200',
    icon: 'text-orange-600',
    badge: 'bg-orange-500',
    countText: 'text-orange-700',
    arrow: 'text-orange-400',
  },
  true_false: {
    card: 'border-pink-200 bg-gradient-to-br from-pink-50 to-purple-50 hover:border-pink-400',
    iconBg: 'bg-pink-100 group-hover:bg-pink-200',
    icon: 'text-pink-600',
    badge: 'bg-pink-600',
    countText: 'text-pink-700',
    arrow: 'text-pink-400',
  },
  word_building: {
    card: 'border-stone-200 bg-stone-50 hover:border-stone-300',
    iconBg: 'bg-stone-100',
    icon: 'text-stone-400',
    badge: 'bg-stone-400',
    countText: 'text-stone-500',
    arrow: 'text-stone-300',
  },
};

function ActivityCardItem({
  activity,
  subjectSlug,
  topicSlug,
  navigate,
}: {
  activity: LearningActivity;
  subjectSlug: string;
  topicSlug: string;
  navigate: (to: string) => void;
}) {
  const to = `/subjects/${subjectSlug}/topics/${topicSlug}/activities/${activity.activity_type}`;
  const theme = THEMES[activity.activity_type];
  const icons: Record<ActivityType, React.ReactNode> = {
    flashcards: <Layers className={`h-8 w-8 ${theme.icon}`} />,
    sorting: <ShoppingBasket className={`h-8 w-8 ${theme.icon}`} />,
    quiz: <ListChecks className={`h-8 w-8 ${theme.icon}`} />,
    matching: <Puzzle className={`h-8 w-8 ${theme.icon}`} />,
    true_false: (
      <span className="flex items-center gap-0.5">
        <Check className={`h-8 w-8 ${theme.icon}`} strokeWidth={3} />
        <X className={`h-8 w-8 ${theme.icon}`} strokeWidth={3} />
      </span>
    ),
    word_building: <Puzzle className={`h-8 w-8 ${theme.icon}`} />,
  };
  const count = activityCardCount(activity);
  const label = ACTIVITY_LABELS[activity.activity_type].toUpperCase();
  return (
    <li>
      <button
        onClick={() => navigate(to)}
        aria-label={`${label} – ${activity.title}. ${count > 0 ? `Liczba elementów: ${count}.` : ''}`}
        className={`group flex min-h-[140px] w-full items-start gap-4 rounded-3xl border-2 p-6 text-left shadow-sm transition hover:shadow-md active:scale-[0.99] ${theme.card}`}
      >
        <span className={`shrink-0 rounded-2xl p-3.5 transition ${theme.iconBg}`}>{icons[activity.activity_type]}</span>
        <span className="flex-1">
          <span className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-white ${theme.badge}`}>
            {label}
          </span>
          <span className="mt-1.5 block text-lg font-extrabold text-stone-800">{activity.title}</span>
          <span className="mt-0.5 block text-sm leading-snug text-stone-600">
            {ACTIVITY_DESCRIPTIONS[activity.activity_type]}
          </span>
          {count > 0 && (
            <span className={`mt-2 block text-xs font-bold ${theme.countText}`}>
              {count} {count === 1 ? 'element' : count < 5 ? 'elementy' : 'elementów'}
            </span>
          )}
        </span>
        <ArrowLeft className={`mt-1 h-5 w-5 shrink-0 rotate-180 transition group-hover:translate-x-1 ${theme.arrow}`} />
      </button>
    </li>
  );
}

function BackToSubject({ subjectSlug, navigate }: { subjectSlug: string; navigate: (to: string) => void }) {
  return (
    <button
      onClick={() => navigate(`/subjects/${subjectSlug}`)}
      className="mx-auto flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-brand-700"
    >
      <ArrowLeft className="h-4 w-4" /> Wróć do listy tematów
    </button>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#faf9f7] px-4">
      <div className="max-w-md space-y-4 text-center">{children}</div>
    </div>
  );
}
