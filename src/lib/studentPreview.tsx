// Admin-only student preview ("Tak zobaczy to dziecko"): renders the real
// student activity views from current editor state. Read-only — never writes
// to the database, never changes publication status, never stores progress.

import { useEffect, useState } from 'react';
import { Eye, Monitor, RotateCcw, Smartphone, Tablet, X } from 'lucide-react';
import { FlashcardsView, MatchingView, QuizView, SortingView, TrueFalseView } from '@/pages/ActivityPage';
import { buildMaterialSections, type TopicMaterial } from '@/lib/topicData';
import { getSubjectByDbValue } from '@/lib/subjects';
import type { ActivityType, LearningActivity } from '@/lib/activities';
import { SpeakerButton, useTts } from '@/lib/tts';
import { englishVocabSet, paragraphSegments, vocabPairSegments } from '@/lib/ttsSegments';
import type { Subject } from '@/lib/types';

/** Exercise types a student can open. */
export type PlayableType = Exclude<ActivityType, 'word_building'>;

export type PreviewRequest =
  | { kind: 'material'; material: TopicMaterial }
  | {
      kind: 'activity';
      type: PlayableType;
      activity: LearningActivity;
      material: TopicMaterial;
    };

type Device = 'phone' | 'tablet' | 'desktop';

const DEVICE_LABELS: Record<Device, string> = {
  phone: 'Telefon',
  tablet: 'Tablet',
  desktop: 'Komputer',
};

const DEVICE_WIDTHS: Record<Device, string> = {
  phone: '390px',
  tablet: '768px',
  desktop: '100%',
};

export function StudentPreviewModal({
  request,
  onClose,
}: {
  request: PreviewRequest;
  onClose: () => void;
}) {
  const [device, setDevice] = useState<Device>('tablet');
  const [runId, setRunId] = useState(0);
  const { stop } = useTts();

  // Stop speech whenever the preview closes or restarts.
  const handleClose = () => {
    stop();
    onClose();
  };
  const handleRestart = () => {
    stop();
    setRunId((r) => r + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let content: React.ReactNode = null;
  if (request.kind === 'material') {
    content = <MaterialPreview material={request.material} />;
  } else {
    switch (request.type) {
      case 'flashcards':
        content = <FlashcardsView activity={request.activity} material={request.material} onBack={() => {}} />;
        break;
      case 'quiz':
        content = <QuizView material={request.material} onBack={() => {}} />;
        break;
      case 'matching':
        content = <MatchingView activity={request.activity} material={null} onBack={() => {}} />;
        break;
      case 'sorting':
        content = <SortingView activity={request.activity} material={request.material} onBack={() => {}} />;
        break;
      case 'true_false':
        content = <TrueFalseView activity={request.activity} material={null} onBack={() => {}} />;
        break;
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-stone-900/70 p-2 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Podgląd dla ucznia"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-2 rounded-t-2xl bg-white px-4 py-3 shadow-lg">
        <p className="flex items-center gap-2 text-sm font-bold text-stone-800">
          <Eye className="h-4 w-4 text-brand-600" /> Tak zobaczy to dziecko
        </p>
        <p className="text-xs text-stone-500">Tryb podglądu – wyniki nie są zapisywane</p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-stone-200 p-1" role="group" aria-label="Widok urządzenia">
            {(['phone', 'tablet', 'desktop'] as Device[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDevice(d)}
                aria-pressed={device === d}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition ${
                  device === d ? 'bg-brand-600 text-white' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                {d === 'phone' && <Smartphone className="h-3.5 w-3.5" />}
                {d === 'tablet' && <Tablet className="h-3.5 w-3.5" />}
                {d === 'desktop' && <Monitor className="h-3.5 w-3.5" />}
                {DEVICE_LABELS[d]}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleRestart}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"
          >
            <RotateCcw className="h-4 w-4" /> Uruchom ponownie
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-stone-800 px-3 text-sm font-semibold text-white transition hover:bg-stone-900"
          >
            <X className="h-4 w-4" /> Zamknij podgląd
          </button>
        </div>
      </div>
      <div className="mx-auto w-full max-w-4xl flex-1 overflow-hidden rounded-b-2xl bg-stone-100 shadow-lg">
        <div className="h-full overflow-y-auto">
          <div className="mx-auto min-h-full bg-[#faf9f7]" style={{ width: DEVICE_WIDTHS[device], maxWidth: '100%' }}>
            <div key={runId}>{content}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Same layout as the student material page, fed with the draft material.
function MaterialPreview({ material }: { material: TopicMaterial }) {
  const subject = getSubjectByDbValue(material.topic.subject);
  const sections = buildMaterialSections(material);
  const { supported } = useTts();
  const subjectDb: Subject | undefined = material.topic.subject;
  const vocab = englishVocabSet(material.pairs, subjectDb);
  return (
    <main className="px-4 py-8">
      <div className="mb-6 text-center">
        <p className="text-xs font-bold uppercase tracking-widest text-brand-600">{subject ? subject.label : ''}</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-stone-800">{material.topic.title}</h1>
        <p className="mt-1 text-sm font-semibold text-stone-500">Materiał</p>
      </div>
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
                    <li key={i} className="flex items-center justify-between gap-3 rounded-xl bg-stone-50 px-4 py-3">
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
                <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-stone-500">{s.title}</h2>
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
  );
}
