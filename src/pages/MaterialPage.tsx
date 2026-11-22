import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, Loader2, Volume2 } from 'lucide-react';
import { getSubjectByDbValue } from '@/lib/subjects';
import { buildMaterialSections, loadTopicMaterial, type TopicMaterial } from '@/lib/topicData';
import { SpeakerButton, useTts } from '@/lib/tts';
import { englishVocabSet, paragraphSegments, vocabPairSegments } from '@/lib/ttsSegments';
import type { Subject } from '@/lib/types';

type Phase = 'loading' | 'notfound' | 'error' | 'ready';

export default function MaterialPage({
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
  const { supported, speak, stop } = useTts();
  const subjectDb: Subject | undefined = material?.topic.subject;
  const vocab = useMemo(
    () => englishVocabSet(material?.pairs ?? [], subjectDb),
    [material, subjectDb],
  );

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

  useEffect(() => () => stop(), [stop]);

  if (phase === 'loading') {
    return (
      <Centered>
        <div className="flex items-center gap-3 text-stone-500">
          <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
          <span className="text-sm">Ładowanie materiału…</span>
        </div>
      </Centered>
    );
  }

  if (phase === 'error' || phase === 'notfound' || !material) {
    return (
      <Centered>
        <p className="text-stone-700">Nie udało się załadować materiału. Wróć do tematu i spróbuj ponownie.</p>
        <BackButton subjectSlug={subjectSlug} topicSlug={topicSlug} navigate={navigate} />
      </Centered>
    );
  }

  const subject = getSubjectByDbValue(material.topic.subject);
  const sections = buildMaterialSections(material);

  return (
    <div className="min-h-screen bg-[#faf9f7] pb-16">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto max-w-2xl px-4 py-3">
          <button
            onClick={() => navigate(`/subjects/${subjectSlug}/topics/${topicSlug}`)}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-stone-600 transition hover:bg-stone-100"
          >
            <ArrowLeft className="h-4 w-4" /> Wróć do tematu
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 w-fit rounded-2xl bg-brand-100 p-4">
            <BookOpen className="h-8 w-8 text-brand-600" />
          </div>
          <p className="text-xs font-bold uppercase tracking-widest text-brand-600">{subject ? subject.label : ''}</p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-stone-800">{material.topic.title}</h1>
          <p className="mt-1 text-sm font-semibold text-stone-500">Materiał</p>
        </div>

        {supported && (
          <div className="mb-4 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                const segs = sections.flatMap((s) =>
                  s.kind === 'pairs'
                    ? (s.pairs ?? []).flatMap((p) => vocabPairSegments(p.front, p.back, subjectDb))
                    : (s.lines ?? []).flatMap((l) => paragraphSegments(l, subjectDb, vocab)),
                );
                if (segs.length > 0) speak(segs);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-brand-300 bg-white px-4 text-sm font-bold text-brand-700 transition hover:bg-brand-50"
            >
              <Volume2 className="h-4 w-4" /> Przeczytaj na głos
            </button>
            <button
              type="button"
              onClick={stop}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-stone-200 bg-white px-4 text-sm font-semibold text-stone-600 transition hover:bg-stone-50"
            >
              Zatrzymaj
            </button>
          </div>
        )}

        {sections.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-stone-200 bg-white p-8 text-center">
            <p className="font-semibold text-stone-700">Materiał jest jeszcze przygotowywany.</p>
            <p className="mt-1 text-sm text-stone-500">Wróć tutaj wkrótce!</p>
          </div>
        ) : (
          <div className="space-y-6">
            {sections.map((s) =>
              s.kind === 'pairs' ? (
                <section key={s.title} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                  <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-stone-500">{s.title}</h2>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {(s.pairs ?? []).map((p, i) => (
                      <li
                        key={i}
                        className="flex items-center justify-between gap-3 rounded-xl bg-stone-50 px-4 py-3"
                      >
                        <span className="flex items-center gap-2">
                          <span className="font-bold text-stone-800">{p.front}</span>
                          {supported && (
                            <SpeakerButton
                              segments={vocabPairSegments(p.front, p.back, subjectDb)}
                              label="Wymów słówko i znaczenie"
                              size="sm"
                            />
                          )}
                        </span>
                        <span className="text-right text-stone-600">{p.back}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : (
                <section key={s.title} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-stone-500">
                    {s.title}
                  </h2>
                  <div className="space-y-3 text-base leading-relaxed text-stone-700">
                    {(s.lines ?? []).map((line, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <p className="flex-1">{line}</p>
                        {supported && (
                          <SpeakerButton
                            segments={paragraphSegments(line, subjectDb, vocab)}
                            label="Odsłuchaj akapit"
                            size="sm"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function BackButton({
  subjectSlug,
  topicSlug,
  navigate,
}: {
  subjectSlug: string;
  topicSlug: string;
  navigate: (to: string) => void;
}) {
  return (
    <button
      onClick={() => navigate(`/subjects/${subjectSlug}/topics/${topicSlug}`)}
      className="mx-auto flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-brand-700"
    >
      <ArrowLeft className="h-4 w-4" /> Wróć do tematu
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
