import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  FileText,
  GraduationCap,
  Layers,
  ListChecks,
  Puzzle,
  ShoppingBasket,
  Link2,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
  CircleCheck,
  CircleAlert,
  Globe,
  EyeOff,
  Volume2,
} from 'lucide-react';
import { supabase, PUBLIC_ORIGIN } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { generateQuestions, isAiNotConfiguredError, generateLocalQuestions } from '@/lib/ai';
import {
  ACTIVITY_DESCRIPTIONS,
  ACTIVITY_LABELS,
  ACTIVITY_STATE_LABELS,
  activityAdminState,
  activityPairs,
  activitySorting,
  activityWithResolvedItems,
  buildActivityContent,
  canGenerate,
  flashcardsWithQuestions,
  isActivityStale,
  materialShape,
  suggestActivities,
  validateActivity,
  type ActivityType,
  type LearningActivity,
} from '@/lib/activities';
import { MatchingEditor, QuizEditor, SortingEditor, TrueFalseEditor } from '@/lib/adminActivityEditors';
import { VoiceDiagnosticsPanel } from '@/lib/tts';
import { StudentPreviewModal, type PlayableType, type PreviewRequest } from '@/lib/studentPreview';
import { type TopicMaterial } from '@/lib/topicData';
import { Eye } from 'lucide-react';
import { parseDelimited, parseMaterial, planItemSync } from '@/lib/parse';
import { questionKey, validateQuestion } from '@/lib/quiz';
import { QuestionForm, type QuestionFields } from '@/lib/questionForm';
import { slugify } from '@/lib/slug';
import { getEditorSubjectOptions, getSubjectByDbValue } from '@/lib/subjects';
import {
  SUBJECT_LABELS,
  type DraftQuestion,
  type KnowledgeItem,
  type Question,
  type Subject,
  type Topic,
} from '@/lib/types';

type Draft = {
  id: string | null;
  slug: string;
  subject: Subject;
  grade: number;
  title: string;
  description: string;
  source_content: string;
  is_published: boolean;
};

const QUIZ_PLACEHOLDER_ACTIVITY = {
  id: 'preview-quiz',
  topic_id: 'preview',
  activity_type: 'quiz' as const,
  title: 'Quiz ABC',
  content: { mode: 'questions' },
  is_enabled: true,
  status: 'review' as const,
  source_version: '',
  created_at: '',
  updated_at: '',
};

const EMPTY_DRAFT: Draft = {
  id: null,
  slug: '',
  subject: 'jezyk_angielski',
  grade: 1,
  title: '',
  description: '',
  source_content: '',
  is_published: false,
};

/** Stable hash of the source text, stored on activities to detect staleness. */
function sourceHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return String(h);
}

/** Maps a DraftQuestion/Question type to the activity method it belongs to. */
function methodQuestionType(qType: 'flashcard' | 'mcq'): ActivityType {
  return qType === 'flashcard' ? 'flashcards' : 'quiz';
}

/** Flashcard questions from the questions table (not learning_activities). */
function flashcardQuestions(qs: Question[]): Question[] {
  return qs.filter((q) => q.type === 'flashcard');
}

/** Quiz questions from the questions table. */
function quizQuestions(qs: Question[]): Question[] {
  return qs.filter((q) => q.type === 'mcq');
}

const METHOD_CARD_STYLES: Record<ActivityType, { card: string; icon: string; badge: string }> = {
  flashcards: { card: 'border-blue-200 hover:border-blue-400 bg-blue-50/40', icon: 'bg-blue-100 text-blue-600', badge: 'bg-blue-600' },
  sorting: { card: 'border-violet-200 hover:border-violet-400 bg-violet-50/40', icon: 'bg-violet-100 text-violet-600', badge: 'bg-violet-600' },
  quiz: { card: 'border-emerald-200 hover:border-emerald-400 bg-emerald-50/40', icon: 'bg-emerald-100 text-emerald-600', badge: 'bg-emerald-600' },
  matching: { card: 'border-orange-200 hover:border-orange-400 bg-orange-50/40', icon: 'bg-orange-100 text-orange-600', badge: 'bg-orange-500' },
  true_false: { card: 'border-pink-200 hover:border-pink-400 bg-pink-50/40', icon: 'bg-pink-100 text-pink-600', badge: 'bg-pink-600' },
  word_building: { card: 'border-stone-200 bg-stone-50', icon: 'bg-stone-100 text-stone-400', badge: 'bg-stone-400' },
};

const METHOD_ICONS: Record<ActivityType, React.ReactNode> = {
  flashcards: <Layers className="h-6 w-6" />,
  sorting: <ShoppingBasket className="h-6 w-6" />,
  quiz: <ListChecks className="h-6 w-6" />,
  matching: <Puzzle className="h-6 w-6" />,
  true_false: <CircleCheck className="h-6 w-6" />,
  word_building: <Puzzle className="h-6 w-6" />,
};

const METHOD_ICONS_SM: Record<ActivityType, React.ReactNode> = {
  flashcards: <Layers className="h-4 w-4" />,
  sorting: <ShoppingBasket className="h-4 w-4" />,
  quiz: <ListChecks className="h-4 w-4" />,
  matching: <Puzzle className="h-4 w-4" />,
  true_false: <CircleCheck className="h-4 w-4" />,
  word_building: <Puzzle className="h-4 w-4" />,
};

/** Methods that have a real editor and exercises in this app. */
const EDITABLE_METHODS: ActivityType[] = ['flashcards', 'sorting', 'quiz', 'matching', 'true_false'];

/** Methods edited in place; quiz and flashcards use the question list instead. */
const isInlineMethod = (type: ActivityType) => type === 'sorting' || type === 'matching' || type === 'true_false';

/** Number of exercises kept in the activity itself (not in the questions table). */
function contentCount(a: LearningActivity): number {
  if (a.activity_type === 'sorting') return activitySorting(a).items.length;
  if (a.activity_type === 'true_false') return (a.content.statements as unknown[] | undefined)?.length ?? 0;
  return activityPairs(a).length;
}

export default function AdminPage() {
  const { session, isAdmin, checkingAdmin, signIn, signUp, signOut } = useAuth();
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loadingTopics, setLoadingTopics] = useState(true);
  const [topicsError, setTopicsError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [editing, setEditing] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [activities, setActivities] = useState<LearningActivity[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [review, setReview] = useState<DraftQuestion[] | null>(null);
  const [openEditor, setOpenEditor] = useState<ActivityType | null>(null);
  const [preview, setPreview] = useState<PreviewRequest | null>(null);
  const [activeMethod, setActiveMethod] = useState<ActivityType>('flashcards');
  const [generatingFor, setGeneratingFor] = useState<ActivityType | null>(null);
  const [diagOpen, setDiagOpen] = useState(false);
  /** Question being edited: its id, or 'new' for one not saved yet. */
  const [editingQuestion, setEditingQuestion] = useState<string | null>(null);

  const editorRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  // Sign-in form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  useEffect(() => {
    if (session && isAdmin) void loadTopics();
  }, [session, isAdmin]);

  async function loadTopics() {
    setLoadingTopics(true);
    setTopicsError(null);
    const { data, error } = await supabase
      .from('topics')
      .select('*')
      .order('updated_at', { ascending: false });
    if (error) {
      setTopicsError('Nie udało się pobrać listy tematów. Odśwież stronę.');
    } else {
      setTopics((data ?? []) as Topic[]);
    }
    setLoadingTopics(false);
  }

  async function loadDraftDetail(topic: Topic) {
    setEditing(true);
    setDraft({
      id: topic.id,
      slug: topic.slug,
      subject: topic.subject,
      grade: topic.grade,
      title: topic.title,
      description: topic.description ?? '',
      source_content: topic.source_content,
      is_published: topic.is_published,
    });
    setQuestions([]);
    setItems([]);
    setActivities([]);
    setReview(null);
    setEditingQuestion(null);
    setNotice(null);
    const [qRes, iRes, aRes] = await Promise.all([
      supabase.from('questions').select('*').eq('topic_id', topic.id).order('position'),
      supabase.from('knowledge_items').select('*').eq('topic_id', topic.id).order('position'),
      supabase.from('learning_activities').select('*').eq('topic_id', topic.id).order('created_at'),
    ]);
    if (qRes.data) setQuestions(qRes.data as Question[]);
    if (iRes.data) setItems(iRes.data as KnowledgeItem[]);
    if (aRes.data) {
      const resolved = ((aRes.data ?? []) as LearningActivity[]).map((a) => activityWithResolvedItems(a, (iRes.data ?? []) as KnowledgeItem[]));
      setActivities(resolved);
      const mcqCount = (qRes.data as Question[] ?? []).filter((q) => q.type === 'mcq').length;
      const firstWithContent = EDITABLE_METHODS.find((t) => {
        if (t === 'quiz') return mcqCount > 0;
        if (t === 'flashcards') return (qRes.data ?? []).length > mcqCount || resolved.some((a) => a.activity_type === t);
        return resolved.some((a) => a.activity_type === t);
      });
      setActiveMethod(firstWithContent ?? 'flashcards');
    }
  }

  function updateDraft(patch: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...patch }));
  }

  async function saveDraft(): Promise<Topic | null> {
    const title = draft.title.trim();
    const content = draft.source_content.trim();
    if (!title) {
      setNotice({ kind: 'err', text: 'Podaj tytuł tematu.' });
      return null;
    }
    if (!content) {
      setNotice({ kind: 'err', text: 'Wklej lub zaimportuj treść materiału.' });
      return null;
    }
    setSaving(true);
    setNotice(null);
    const payload = {
      slug: draft.id ? draft.slug : slugify(title),
      subject: draft.subject,
      grade: draft.grade,
      title,
      description: draft.description.trim(),
      source_content: content,
    };
    const result = draft.id
      ? await supabase.from('topics').update(payload).eq('id', draft.id).select().maybeSingle()
      : await supabase.from('topics').insert(payload).select().maybeSingle();
    setSaving(false);
    if (result.error || !result.data) {
      const duplicate = result.error?.message.includes('duplicate');
      setNotice({
        kind: 'err',
        text: duplicate
          ? 'Istnieje już temat o podobnym tytule. Zmień tytuł.'
          : 'Nie udało się zapisać. Spróbuj ponownie.',
      });
      return null;
    }
    const saved = result.data as Topic;

    // Parse pairs from the source content and sync them into knowledge_items so
    // they appear in the "Pary słówek" list and power matching/flashcards.
    const parsed = parseMaterial(content);
    let itemsSynced = true;
    if (parsed.items.length > 0) {
      const stored = await supabase.from('knowledge_items').select('*').eq('topic_id', saved.id).order('position');
      if (stored.error) {
        itemsSynced = false;
      } else {
        const plan = planItemSync((stored.data ?? []) as KnowledgeItem[], parsed.items);
        const withTopic = <T,>(rows: T[]) => rows.map((r) => ({ ...r, topic_id: saved.id }));
        const results = await Promise.all([
          plan.removeIds.length > 0 && supabase.from('knowledge_items').delete().in('id', plan.removeIds),
          plan.update.length > 0 && supabase.from('knowledge_items').upsert(withTopic(plan.update)),
          plan.insert.length > 0 && supabase.from('knowledge_items').insert(withTopic(plan.insert)),
        ]);
        itemsSynced = results.every((r) => !r || !r.error);
      }
    }

    setDraft({
      id: saved.id,
      slug: saved.slug,
      subject: saved.subject,
      grade: saved.grade,
      title: saved.title,
      description: saved.description ?? '',
      source_content: saved.source_content,
      is_published: saved.is_published,
    });
    setEditing(true);

    // Refresh items so the "Pary słówek" list reflects the saved pairs.
    const { data: refreshedItems } = await supabase
      .from('knowledge_items')
      .select('*')
      .eq('topic_id', saved.id)
      .order('position');
    if (refreshedItems) setItems(refreshedItems as KnowledgeItem[]);

    const addedCount = parsed.items.length;
    if (!itemsSynced) {
      setNotice({ kind: 'err', text: 'Temat zapisany, ale nie udało się zaktualizować listy słówek. Zapisz ponownie.' });
    } else {
      setNotice({
        kind: 'ok',
        text:
          addedCount > 0
            ? `Szkic zapisany. Zaktualizowano pary słówek (${addedCount}).`
            : 'Szkic zapisany.',
      });
    }
    await loadTopics();
    return saved;
  }

  async function handleFile(file: File) {
    if (!file.name.match(/\.(csv|tsv|txt)$/i)) {
      setNotice({ kind: 'err', text: 'Obsługiwane pliki: .txt, .csv, .tsv' });
      return;
    }
    const text = await file.text();
    const isTable = /\.csv$/i.test(file.name) || /\.tsv$/i.test(file.name);
    if (isTable) {
      const { items: parsed, errors } = parseDelimited(text);
      if (parsed.length === 0) {
        setNotice({
          kind: 'err',
          text: errors.length ? errors.slice(0, 3).join(' ') : 'Nie znaleziono par słówek w pliku.',
        });
        return;
      }
      const formatted = parsed.map((p) => `${p.front} - ${p.back}`).join('\n');
      updateDraft({ source_content: draft.source_content ? `${draft.source_content}\n${formatted}` : formatted });
      if (errors.length) {
        setNotice({ kind: 'ok', text: `Zaimportowano ${parsed.length} par. Pominięto: ${errors.slice(0, 2).join(' ')}` });
      } else {
        setNotice({ kind: 'ok', text: `Zaimportowano ${parsed.length} par słówek.` });
      }
    } else {
      updateDraft({ source_content: draft.source_content ? `${draft.source_content}\n${text}` : text });
      setNotice({ kind: 'ok', text: 'Zaimportowano plik tekstowy.' });
    }
  }

  async function runGeneration(forMethod?: ActivityType) {
    // Auto-save unsaved drafts so "Generuj" never dead-ends.
    let topicId = draft.id;
    if (!topicId) {
      const saved = await saveDraft();
      if (!saved) return;
      topicId = saved.id;
    }
    if (!draft.source_content.trim()) {
      setNotice({ kind: 'err', text: 'Brak treści materiału do wygenerowania ćwiczeń.' });
      return;
    }
    setGenerating(true);
    setNotice(null);
    try {
      const parsed = parseMaterial(draft.source_content);
      const subjectLabel = SUBJECT_LABELS[draft.subject];
      let generated: DraftQuestion[];
      try {
        generated = await generateQuestions(draft.source_content, subjectLabel, draft.grade, session?.access_token ?? '');
      } catch (err) {
        if (!isAiNotConfiguredError(err)) throw err;
        if (parsed.items.length === 0) {
          setNotice({
            kind: 'err',
            text: 'Serwer AI nie jest skonfigurowany, a materiał nie zawiera par słówek (format: „ball - piłka”), z których można zbudować ćwiczenia. Dodaj pary słówek lub skonfiguruj klucz AI.',
          });
          return;
        }
        generated = generateLocalQuestions(parsed.items);
        setNotice({ kind: 'ok', text: 'Serwer AI jest wyłączony – ćwiczenia zostały zbudowane z par słówek w materiale.' });
        setReview(forMethod ? generated.filter((q) => methodQuestionType(q.type) === forMethod) : generated);
        return;
      }
      if (generated.length === 0) {
        setNotice({ kind: 'err', text: 'AI nie utworzyło żadnych ćwiczeń z tej treści. Dodaj więcej materiału.' });
        return;
      }
      const sourceLower = draft.source_content.toLowerCase();
      const validated = generated.filter((q) => {
        const refOk =
          q.source_ref === null ||
          sourceLower.includes(q.source_ref.toLowerCase().slice(0, 40));
        const correctOk =
          q.type !== 'mcq' ||
          (q.options.includes(q.correct_answer) &&
            new Set(q.options.map((o) => o.toLowerCase())).size === 4);
        return refOk && correctOk;
      });
      if (validated.length === 0) {
        setNotice({
          kind: 'err',
          text: 'Wygenerowane ćwiczenia nie pasują do materiału źródłowego i zostały odrzucone. Spróbuj ponownie.',
        });
        return;
      }
      setReview(forMethod ? validated.filter((q) => methodQuestionType(q.type) === forMethod) : validated);
      const dropped = generated.length - validated.length;
      const shownCount = forMethod ? validated.filter((q) => methodQuestionType(q.type) === forMethod).length : validated.length;
      setNotice({
        kind: 'ok',
        text: dropped
          ? `Wygenerowano ${shownCount} ćwiczeń do sprawdzenia (${dropped} odrzucono jako niespójne).`
          : `Wygenerowano ${shownCount} ćwiczeń do sprawdzenia.`,
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Nieznany błąd generowania.' });
    } finally {
      setGenerating(false);
    }
  }

  /**
   * Quiz and flashcards keep their content in the questions table; the activity
   * row only says whether students see them. Create that row when missing.
   */
  async function ensureQuestionActivity(type: 'quiz' | 'flashcards', publish = false): Promise<boolean> {
    if (!draft.id) return false;
    if (activities.some((a) => a.activity_type === type)) return true;
    const { data, error } = await supabase
      .from('learning_activities')
      .insert({
        topic_id: draft.id,
        activity_type: type,
        title: ACTIVITY_LABELS[type],
        content: { mode: 'questions' },
        is_enabled: publish,
        status: publish ? 'published' : 'review',
        source_version: '',
      })
      .select()
      .maybeSingle();
    if (error || !data) return false;
    setActivities((list) => [...list, data as LearningActivity]);
    return true;
  }

  async function publishFlashcards() {
    const ok = await ensureQuestionActivity('flashcards', true);
    setNotice(
      ok
        ? { kind: 'ok', text: 'Fiszki są teraz widoczne na stronie tematu.' }
        : { kind: 'err', text: 'Nie udało się udostępnić fiszek. Spróbuj ponownie.' }
    );
  }

  async function generateActivity(type: ActivityType) {
    if (!draft.id) return;
    // For quiz and flashcards, AI generation goes through runGeneration (questions table).
    // For sorting/matching/true_false, local generation goes through learning_activities.
    if (type === 'quiz' || type === 'flashcards') {
      // Ensure the marker activity exists so the method can be published.
      await ensureQuestionActivity(type);
      setGeneratingFor(type);
      await runGeneration(type);
      setGeneratingFor(null);
      return;
    }
    const parsed = parseMaterial(draft.source_content);
    if (!canGenerate(type, materialShape(parsed))) {
      setNotice({ kind: 'err', text: `Materiał nie zawiera wystarczającej treści dla metody „${ACTIVITY_LABELS[type]}”.` });
      return;
    }
    const content = buildActivityContent(type, parsed.items);
    if (!content) return;
    const existing = activities.find((a) => a.activity_type === type);
    if (existing) {
      // Explicit replacement: only after the admin confirms, manual edits are lost.
      const confirmed = window.confirm(
        `Zastąpić treść „${ACTIVITY_LABELS[type]}” nowo wygenerowaną? Ręcznie wprowadzone zmiany zostaną utracone.`
      );
      if (!confirmed) return;
      setSaving(true);
      const { data, error } = await supabase
        .from('learning_activities')
        .update({
          content,
          status: 'review',
          is_enabled: existing.is_enabled,
          source_version: sourceHash(draft.source_content.trim()),
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id)
        .select()
        .maybeSingle();
      setSaving(false);
      if (error || !data) {
        setNotice({ kind: 'err', text: 'Nie udało się wygenerować ponownie ćwiczenia.' });
        return;
      }
      setActivities((list) => list.map((item) => (item.id === existing.id ? (data as LearningActivity) : item)));
      setNotice({ kind: 'ok', text: `Wygenerowano ponownie „${ACTIVITY_LABELS[type]}” – sprawdź treść przed publikacją.` });
      return;
    }
    setSaving(true);
    const { data, error } = await supabase
      .from('learning_activities')
      .insert({
        topic_id: draft.id,
        activity_type: type,
        title: ACTIVITY_LABELS[type],
        content,
        is_enabled: false,
        status: 'review',
        source_version: sourceHash(draft.source_content.trim()),
      })
      .select()
      .maybeSingle();
    setSaving(false);
    if (error || !data) {
      setNotice({ kind: 'err', text: 'Nie udało się utworzyć ćwiczenia.' });
      return;
    }
    setActivities((list) => [...list, data as LearningActivity]);
    setOpenEditor(type);
    setNotice({ kind: 'ok', text: `Utworzono „${ACTIVITY_LABELS[type]}” – sprawdź treść, włącz i opublikuj.` });
  }

  async function updateActivityContent(a: LearningActivity, content: Record<string, unknown>): Promise<boolean> {
    const { data, error } = await supabase
      .from('learning_activities')
      .update({
        content,
        status: 'review',
        // Saving confirms the content against the current material.
        ...(a.source_version ? { source_version: sourceHash(draft.source_content.trim()) } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', a.id)
      .select()
      .maybeSingle();
    if (error || !data) {
      setNotice({ kind: 'err', text: 'Nie udało się zapisać zmian ćwiczenia.' });
      return false;
    }
    setActivities((list) => list.map((item) => (item.id === a.id ? (data as LearningActivity) : item)));
    setNotice({ kind: 'ok', text: 'Zapisano zmiany – ćwiczenie czeka na zatwierdzenie.' });
    return true;
  }

  async function publishActivity(a: LearningActivity, publish: boolean) {
    const issues = validateActivity(a);
    if (publish && issues.length > 0) {
      setNotice({ kind: 'err', text: issues[0] });
      return;
    }
    const patch: Partial<LearningActivity> = publish
      ? { status: 'published', is_enabled: true }
      : { status: 'review', is_enabled: false };
    const { data, error } = await supabase
      .from('learning_activities')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', a.id)
      .select()
      .maybeSingle();
    if (error || !data) {
      setNotice({ kind: 'err', text: 'Nie udało się zmienić statusu ćwiczenia.' });
      return;
    }
    setActivities((list) => list.map((item) => (item.id === a.id ? (data as LearningActivity) : item)));
    setNotice({ kind: 'ok', text: publish ? `Opublikowano „${a.title}”.` : `Wycofano „${a.title}” z publikacji.` });
  }

  async function toggleActivityEnabled(a: LearningActivity) {
    const { data, error } = await supabase
      .from('learning_activities')
      .update({ is_enabled: !a.is_enabled, updated_at: new Date().toISOString() })
      .eq('id', a.id)
      .select()
      .maybeSingle();
    if (error || !data) {
      setNotice({ kind: 'err', text: 'Nie udało się zapisać zmian ćwiczenia.' });
      return;
    }
    setActivities((list) => list.map((item) => (item.id === a.id ? (data as LearningActivity) : item)));
  }

  const resolvedActivities = activities.map((a) => flashcardsWithQuestions(a, questions));

  // Live preview material built from the textarea content — includes unsaved changes.
  function previewMaterial(): TopicMaterial {
    const parsed = parseMaterial(draft.source_content);
    return {
      topic: {
        id: draft.id ?? '',
        slug: draft.slug,
        subject: draft.subject,
        grade: draft.grade,
        title: draft.title || 'Bez tytułu',
        description: draft.description,
        source_content: draft.source_content,
        is_published: draft.is_published,
        created_at: '',
        updated_at: '',
      } as Topic,
      pairs: parsed.items.map((p) => ({ front: p.front, back: p.back })),
      paragraphs: draft.source_content.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0),
      quizCount: questions.filter((q) => q.type === 'mcq' && q.status === 'approved').length,
      activities: [],
    };
  }

  function previewActivity(type: PlayableType) {
    if (type === 'quiz') {
      const mcq = questions.filter((q) => q.type === 'mcq' && q.status === 'approved');
      if (mcq.length === 0) {
        setNotice({ kind: 'err', text: 'Quiz nie ma jeszcze żadnych pytań — wygeneruj je lub zatwierdź, aby zobaczyć podgląd.' });
        return;
      }
      setPreview({ kind: 'activity', type: 'quiz', activity: QUIZ_PLACEHOLDER_ACTIVITY, material: previewMaterial() });
      return;
    }
    const existing = resolvedActivities.find((a) => a.activity_type === type);
    if (!existing) {
      setNotice({ kind: 'err', text: 'To ćwiczenie nie jest jeszcze utworzone — najpierw utwórz lub wygeneruj treść.' });
      return;
    }
    if (validateActivity(existing).length > 0) {
      setNotice({ kind: 'err', text: 'Ćwiczenie nie ma jeszcze wystarczającej treści do podglądu — uzupełnij elementy w edytorze.' });
      return;
    }
    setPreview({ kind: 'activity', type, activity: existing, material: previewMaterial() });
  }

  async function deleteActivity(a: LearningActivity) {
    setActivities((list) => list.filter((item) => item.id !== a.id));
    if (openEditor === a.activity_type) setOpenEditor(null);
    await supabase.from('learning_activities').delete().eq('id', a.id);
  }

  /** Create an empty activity of the given type so the admin can edit manually. */
  async function ensureActivity(type: ActivityType) {
    if (!draft.id) return;
    const existing = activities.find((a) => a.activity_type === type);
    if (existing) {
      setOpenEditor(type);
      return;
    }
    const emptyContent =
      type === 'true_false' ? { statements: [] } : type === 'sorting' ? { groups: ['', ''], items: [] } : { pairs: [] };
    setSaving(true);
    const { data, error } = await supabase
      .from('learning_activities')
      .insert({
        topic_id: draft.id,
        activity_type: type,
        title: ACTIVITY_LABELS[type],
        content: emptyContent,
        is_enabled: false,
        status: 'review',
        source_version: '',
      })
      .select()
      .maybeSingle();
    setSaving(false);
    if (error || !data) {
      setNotice({ kind: 'err', text: 'Nie udało się utworzyć ćwiczenia.' });
      return;
    }
    setActivities((list) => [...list, data as LearningActivity]);
    setOpenEditor(type);
    setNotice({ kind: 'ok', text: `Utworzono puste ćwiczenie „${ACTIVITY_LABELS[type]}” – dodaj elementy poniżej.` });
  }

  /**
   * Insert questions with ids chosen here, then check they can be read back:
   * without the 20261230081210 migration the database hides questions of unpublished
   * topics even from administrators.
   */
  async function insertQuestions(
    rows: Omit<Question, 'id' | 'topic_id' | 'position'>[],
    okText = `Zatwierdzono ćwiczenia (${rows.length}).`
  ): Promise<boolean> {
    if (!draft.id) return false;
    const start = Math.max(-1, ...questions.map((q) => q.position)) + 1;
    const full: Question[] = rows.map((r, i) => ({
      ...r,
      id: crypto.randomUUID(),
      topic_id: draft.id as string,
      position: start + i,
    }));
    const { error } = await supabase.from('questions').insert(full);
    if (error) {
      setNotice({ kind: 'err', text: 'Nie udało się zapisać ćwiczeń.' });
      return false;
    }
    setQuestions((list) => [...list, ...full]);
    const { data } = await supabase.from('questions').select('id').in('id', full.map((q) => q.id));
    if ((data ?? []).length < full.length) {
      setNotice({
        kind: 'err',
        text: 'Ćwiczenia zapisano, ale po ponownym otwarciu nie będzie ich widać na liście, dopóki temat nie zostanie opublikowany. Naprawia to aktualizacja reguł bazy danych.',
      });
    } else {
      setNotice({ kind: 'ok', text: okText });
    }
    return true;
  }

  async function saveQuestion(existing: Question | null, fields: QuestionFields): Promise<boolean> {
    const repeated = questions.some((q) => q.id !== existing?.id && questionKey(q) === questionKey(fields));
    if (repeated) {
      setNotice({ kind: 'err', text: 'Takie ćwiczenie już istnieje w tym temacie.' });
      return false;
    }
    if (!existing) {
      const ok = await insertQuestions(
        [{ ...fields, source_ref: null, status: 'pending' }],
        'Dodano. Zatwierdź pozycję na liście, aby zobaczyli ją uczniowie.'
      );
      if (ok) {
        await ensureQuestionActivity(fields.type === 'mcq' ? 'quiz' : 'flashcards');
        setEditingQuestion(null);
      }
      return ok;
    }
    const { data, error } = await supabase.from('questions').update(fields).eq('id', existing.id).select().maybeSingle();
    if (error || !data) {
      setNotice({ kind: 'err', text: 'Nie udało się zapisać zmian. Spróbuj ponownie.' });
      return false;
    }
    setQuestions((list) => list.map((q) => (q.id === existing.id ? (data as Question) : q)));
    setNotice({ kind: 'ok', text: 'Zapisano zmiany.' });
    setEditingQuestion(null);
    return true;
  }

  /** When reviews are filtered by method, indices are local to the filtered list. */
  function removeMethodReview(method: ActivityType, localIndex: number) {
    setReview((list) => {
      if (!list) return list;
      const indices = list
        .map((q, i) => ({ q, i }))
        .filter((x) => methodQuestionType(x.q.type) === method)
        .map((x) => x.i);
      const globalIdx = indices[localIndex];
      if (globalIdx === undefined) return list;
      return list.filter((_, i) => i !== globalIdx);
    });
  }

  function updateMethodReview(method: ActivityType, localIndex: number, patch: Partial<DraftQuestion>) {
    setReview((list) => {
      if (!list) return list;
      const indices = list
        .map((q, i) => ({ q, i }))
        .filter((x) => methodQuestionType(x.q.type) === method)
        .map((x) => x.i);
      const globalIdx = indices[localIndex];
      if (globalIdx === undefined) return list;
      return list.map((q, i) => (i === globalIdx ? { ...q, ...patch } : q));
    });
  }

  async function approveReview(approveAll: boolean, method?: ActivityType) {
    if (!review || !draft.id) return;
    const scope = method ? review.filter((q) => methodQuestionType(q.type) === method) : review;
    const kept = approveAll ? scope : scope.filter((q) => q.status === 'approved');
    if (kept.length === 0) {
      setNotice({ kind: 'err', text: 'Zaznacz przynajmniej jedno ćwiczenie do zatwierdzenia.' });
      return;
    }
    const invalid = kept.find((q) => validateQuestion(q).length > 0);
    if (invalid) {
      setNotice({ kind: 'err', text: `„${invalid.prompt || 'Bez treści'}”: ${validateQuestion(invalid)[0]}` });
      return;
    }
    const known = new Set(questions.filter((q) => q.status !== 'rejected').map(questionKey));
    const fresh = kept.filter((q) => {
      const key = questionKey(q);
      if (known.has(key)) return false;
      known.add(key);
      return true;
    });
    if (fresh.length > 0) {
      setSaving(true);
      const ok = await insertQuestions(
        fresh.map((q) => ({
          type: q.type,
          prompt: q.prompt.trim(),
          options: q.type === 'mcq' ? q.options.map((o) => o.trim()) : null,
          correct_answer: q.correct_answer.trim(),
          source_ref: q.source_ref,
          explanation: q.explanation ?? '',
          status: 'approved' as const,
        }))
      );
      setSaving(false);
      if (!ok) return;
    }
    const remaining = review.filter((q) => !kept.includes(q));
    setReview(remaining.length > 0 ? remaining : null);
    const skipped = kept.length - fresh.length;
    if (skipped > 0) {
      setNotice({ kind: 'ok', text: `Zapisano ćwiczenia: ${fresh.length}. Pominięto powtórki: ${skipped}.` });
    }
  }

  async function setQuestionStatus(q: Question, status: Question['status']) {
    const issues = validateQuestion(q);
    if (status === 'approved' && issues.length > 0) {
      setNotice({ kind: 'err', text: issues[0] });
      return;
    }
    const { data, error } = await supabase.from('questions').update({ status }).eq('id', q.id).select('id');
    if (error || (data ?? []).length === 0) {
      setNotice({ kind: 'err', text: 'Nie udało się zmienić statusu ćwiczenia.' });
      return;
    }
    setQuestions((list) => list.map((item) => (item.id === q.id ? { ...item, status } : item)));
  }

  async function deleteQuestion(q: Question) {
    const { data, error } = await supabase.from('questions').delete().eq('id', q.id).select('id');
    if (error || (data ?? []).length === 0) {
      setNotice({ kind: 'err', text: 'Nie udało się usunąć ćwiczenia.' });
      return;
    }
    setQuestions((list) => list.filter((item) => item.id !== q.id));
  }

  async function deleteItem(item: KnowledgeItem) {
    setItems((list) => list.filter((i) => i.id !== item.id));
    await supabase.from('knowledge_items').delete().eq('id', item.id);
  }

  async function togglePublish() {
    if (!draft.id) return;
    const publish = !draft.is_published;
    const { error } = await supabase.from('topics').update({ is_published: publish }).eq('id', draft.id);
    if (error) {
      setNotice({ kind: 'err', text: 'Nie udało się zmienić statusu publikacji.' });
      return;
    }
    updateDraft({ is_published: publish });
    setNotice({
      kind: 'ok',
      text: publish
        ? 'Temat opublikowany. Materiał jest widoczny od razu; uczniowie widzą też włączone i zatwierdzone ćwiczenia.'
        : 'Temat wycofany z publikacji.',
    });
    await loadTopics();
  }

  async function deleteTopic(topic: Topic) {
    const confirmed = window.confirm(`Usunąć temat „${topic.title}” wraz z ćwiczeniami?`);
    if (!confirmed) return;
    const { error } = await supabase.from('topics').delete().eq('id', topic.id);
    if (error) {
      setNotice({ kind: 'err', text: 'Nie udało się usunąć tematu.' });
      return;
    }
    if (draft.id === topic.id) {
      setDraft(EMPTY_DRAFT);
      setEditing(false);
      setQuestions([]);
      setItems([]);
      setActivities([]);
      setReview(null);
    }
    await loadTopics();
  }

  function startNewDraft() {
    // The form sits below the topic list, so bring it into view.
    editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    titleRef.current?.focus({ preventScroll: true });
    // A new topic is already open: keep what has been typed so far.
    if (!editing && !draft.id) return;
    setDraft(EMPTY_DRAFT);
    setEditing(false);
    setQuestions([]);
    setItems([]);
    setActivities([]);
    setReview(null);
    setNotice(null);
  }

  if (!session) {
    return (
      <AuthScreen
        email={email}
        setEmail={setEmail}
        password={password}
        setPassword={setPassword}
        isSignUp={isSignUp}
        setIsSignUp={setIsSignUp}
        busy={authBusy}
        error={authError}
        info={authInfo}
        onSubmit={async () => {
          setAuthBusy(true);
          setAuthError(null);
          setAuthInfo(null);
          if (isSignUp) {
            const err = await signUp(email.trim(), password);
            if (!err) setAuthInfo('Konto utworzone. Sprawdź skrzynkę – jeśli potwierdzenie jest wymagane, potwierdź je i się zaloguj.');
            else setAuthError(err);
          } else {
            const err = await signIn(email.trim(), password);
            if (err) setAuthError(err);
          }
          setAuthBusy(false);
        }}
      />
    );
  }

  if (checkingAdmin) {
    return <CenteredLoader label="Sprawdzanie uprawnień…" />;
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#faf9f7] px-4">
        <div className="max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
          <CircleAlert className="mx-auto mb-3 h-10 w-10 text-amber-500" />
          <h1 className="mb-2 text-xl font-bold text-stone-800">Brak uprawnień</h1>
          <p className="mb-6 text-sm leading-relaxed text-stone-600">
            To konto nie ma uprawnień administratora. Zaloguj się na konto z dostępem do edytora materiałów.
          </p>
          <button
            onClick={() => void signOut()}
            className="min-h-[44px] rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            Wyloguj się
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#faf9f7] pb-16">
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-6 w-6 text-brand-600" />
            <span className="font-display text-lg font-bold text-stone-800">Strefa Nauki</span>
            <span className="hidden rounded-full bg-stone-100 px-2 py-0.5 text-xs font-semibold text-stone-500 sm:inline">
              Edytor materiałów
            </span>
          </div>
          <button
            onClick={() => void signOut()}
            className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm font-semibold text-stone-600 transition hover:bg-stone-100"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Wyloguj</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-6">
        {notice && (
          <div
            className={`sticky top-20 z-10 flex items-start gap-3 rounded-2xl border p-4 text-sm shadow-md ${
              notice.kind === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
            role="status"
          >
            {notice.kind === 'ok' ? (
              <CircleCheck className="mt-0.5 h-5 w-5 shrink-0" />
            ) : (
              <CircleAlert className="mt-0.5 h-5 w-5 shrink-0" />
            )}
            <span className="flex-1">{notice.text}</span>
            <button onClick={() => setNotice(null)} aria-label="Zamknij" className="shrink-0 rounded p-1 hover:bg-black/5">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Topic list */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold text-stone-800">
              <BookOpen className="h-5 w-5 text-brand-600" />
              Tematy
            </h2>
            <button
              onClick={startNewDraft}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              <Plus className="h-4 w-4" /> Nowy temat
            </button>
          </div>
          {loadingTopics ? (
            <CenteredLoader label="Ładowanie tematów…" />
          ) : topicsError ? (
            <p className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{topicsError}</p>
          ) : topics.length === 0 ? (
            <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-500">
              Brak tematów. Utwórz pierwszy, korzystając z przycisku „Nowy temat”.
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {topics.map((t) => (
                <li
                  key={t.id}
                  className={`rounded-xl border p-4 transition ${
                    draft.id === t.id ? 'border-brand-400 bg-brand-50/50' : 'border-stone-200 hover:border-brand-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      onClick={() => void loadDraftDetail(t)}
                      className="flex-1 text-left"
                      aria-label={`Edytuj temat ${t.title}`}
                    >
                      <span className="block font-semibold text-stone-800">{t.title}</span>
                      <span className="mt-1 block text-xs text-stone-500">
                        {SUBJECT_LABELS[t.subject]} · klasa {t.grade}
                      </span>
                    </button>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        t.is_published ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-100 text-stone-500'
                      }`}
                    >
                      {t.is_published ? 'Opublikowany' : 'Szkic'}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center gap-1">
                    <button
                      onClick={() => void loadDraftDetail(t)}
                      className="flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edytuj
                    </button>
                    {t.is_published && (
                      <a
                        href={`/subjects/${getSubjectByDbValue(t.subject)?.slug ?? ''}/topics/${t.slug}`}
                        className="flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-sky2-700 transition hover:bg-sky2-50"
                      >
                        <Link2 className="h-3.5 w-3.5" /> Otwórz
                      </a>
                    )}
                    <button
                      onClick={() => void deleteTopic(t)}
                      className="ml-auto flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Editor */}
        <section ref={editorRef} className="scroll-mt-24 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-stone-800">
            <FileText className="h-5 w-5 text-brand-600" />
            {editing ? 'Edycja tematu' : 'Nowy temat'}
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-stone-700">Przedmiot</span>
              <select
                value={draft.subject}
                onChange={(e) => updateDraft({ subject: e.target.value as Subject })}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
              >
                {getEditorSubjectOptions(draft.id ? draft.subject : undefined).map((s) => (
                  <option key={s.dbValue} value={s.dbValue}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-stone-700">Klasa</span>
              <select
                value={draft.grade}
                onChange={(e) => updateDraft({ grade: Number(e.target.value) })}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
              >
                {[1, 2, 3].map((g) => (
                  <option key={g} value={g}>
                    Klasa {g}
                  </option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-1">
              <span className="mb-1 block text-sm font-semibold text-stone-700">Tytuł tematu</span>
              <input
                ref={titleRef}
                value={draft.title}
                onChange={(e) => updateDraft({ title: e.target.value })}
                placeholder="np. Zwierzęta w zoo"
                className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-800 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
              />
            </label>
          </div>

          <label className="mt-4 block">
            <span className="mb-1 block text-sm font-semibold text-stone-700">Krótki opis tematu</span>
            <input
              value={draft.description}
              onChange={(e) => updateDraft({ description: e.target.value })}
              placeholder="np. Poznaj słówka związane z zabawkami i poćwicz je w grach."
              className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-800 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            />
          </label>

          <label className="mt-4 block">
            <span className="mb-1 flex items-center justify-between text-sm font-semibold text-stone-700">
              Treść materiału
              <label className="flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50">
                <Upload className="h-3.5 w-3.5" /> Importuj .txt / .csv / .tsv
                <input
                  type="file"
                  accept=".txt,.csv,.tsv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </span>
            <textarea
              value={draft.source_content}
              onChange={(e) => updateDraft({ source_content: e.target.value })}
              rows={8}
              placeholder={'Wklej notatkę lub listę słówek, np.\nball - piłka\ndoll - lalka\nalbo treść lekcji do czytania.'}
              className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm leading-relaxed text-stone-800 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            />
          </label>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              onClick={() => void saveDraft()}
              disabled={saving}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-stone-800 px-4 text-sm font-semibold text-white transition hover:bg-stone-900 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Zapisz szkic
            </button>
            {editing && (
              <button
                onClick={() => setPreview({ kind: 'material', material: previewMaterial() })}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-brand-300 bg-brand-50 px-4 text-sm font-semibold text-brand-700 transition hover:bg-brand-100"
              >
                <Eye className="h-4 w-4" /> Tak zobaczy to dziecko
              </button>
            )}
            {editing && draft.is_published && (
              <a
                href={`/subjects/${getSubjectByDbValue(draft.subject)?.slug ?? ''}/topics/${draft.slug}`}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-sky2-200 bg-sky2-50 px-4 text-sm font-semibold text-sky2-700 transition hover:bg-sky2-100"
              >
                <Link2 className="h-4 w-4" /> Podgląd dla ucznia
              </a>
            )}
          </div>
          {editing && (
            <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-500">
              Zapisz temat, a poniżej pojawią się metody nauki z możliwością generowania i edycji ćwiczeń.
            </p>
          )}
        </section>

        {/* Metody nauki — tabbed interface */}
        {editing && (() => {
          const parsed = parseMaterial(draft.source_content);
          const shape = materialShape(parsed);
          const suggested = suggestActivities(shape);
          const currentVersion = sourceHash(draft.source_content.trim());
          const visibleToStudents = activities.filter((a) => a.status === 'published' && a.is_enabled);
          const methodReview = review?.filter((q) => methodQuestionType(q.type) === activeMethod) ?? [];
          const methodQuestions = activeMethod === 'flashcards' ? flashcardQuestions(questions) : activeMethod === 'quiz' ? quizQuestions(questions) : [];
          const existing = resolvedActivities.find((a) => a.activity_type === activeMethod);
          const approvedFlashcards = flashcardQuestions(questions).filter((q) => q.status === 'approved').length;
          const seenKeys = new Set<string>();
          const repeatedIds = new Set(
            methodQuestions
              .filter((q) => {
                if (q.status !== 'approved') return false;
                const key = questionKey(q);
                if (seenKeys.has(key)) return true;
                seenKeys.add(key);
                return false;
              })
              .map((q) => q.id)
          );
          const state = activityAdminState(existing);
          const style = METHOD_CARD_STYLES[activeMethod];
          const stale = existing ? isActivityStale(existing, currentVersion) : false;
          const issues = existing ? validateActivity(existing) : [];
          const itemCount =
            activeMethod === 'quiz'
              ? quizQuestions(questions).filter((q) => q.status === 'approved').length
              : existing
                ? contentCount(existing)
                : 0;
          return (
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="mb-1 flex items-center gap-2 text-lg font-bold text-stone-800">
                <Layers className="h-5 w-5 text-brand-600" /> Metody nauki
              </h2>
              <p className="mb-4 text-sm text-stone-600">
                Każda metoda jest niezależna: generuj, edytuj, włączaj i publikuj ją osobno. Uczniowie widzą tylko włączone i opublikowane ćwiczenia.
              </p>
              {visibleToStudents.length > 0 && (
                <p className="mb-4 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                  Aktualnie widoczne dla uczniów: {visibleToStudents.map((a) => ACTIVITY_LABELS[a.activity_type]).join(', ')}
                </p>
              )}
              {/* Tab bar */}
              <div className="mb-5 flex flex-wrap gap-2 border-b border-stone-200 pb-3" role="tablist">
                {EDITABLE_METHODS.map((type) => {
                  const tabExisting = resolvedActivities.find((a) => a.activity_type === type);
                  const tabState = activityAdminState(tabExisting);
                  const tabCount = type === 'quiz'
                    ? quizQuestions(questions).filter((q) => q.status === 'approved').length
                    : tabExisting
                      ? contentCount(tabExisting)
                      : 0;
                  const tabStyle = METHOD_CARD_STYLES[type];
                  const isActive = activeMethod === type;
                  return (
                    <button
                      key={type}
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => { setActiveMethod(type); setOpenEditor(null); setEditingQuestion(null); }}
                      className={`flex min-h-[48px] items-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition ${
                        isActive
                          ? `${tabStyle.card} border-current`
                          : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300'
                      }`}
                    >
                      <span className={isActive ? tabStyle.icon : 'text-stone-400'}>{METHOD_ICONS_SM[type]}</span>
                      <span>{ACTIVITY_LABELS[type]}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white ${tabStyle.badge}`}>
                        {ACTIVITY_STATE_LABELS[tabState]}
                      </span>
                      {tabCount > 0 && (
                        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                          {tabCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Active method content */}
              <div role="tabpanel">
                {/* Method header */}
                <div className={`mb-4 rounded-xl border-2 p-4 ${style.card}`}>
                  <div className="flex items-start gap-3">
                    <span className={`rounded-xl p-2.5 ${style.icon}`}>{METHOD_ICONS[activeMethod]}</span>
                    <div className="flex-1">
                      <p className="font-bold text-stone-800">{ACTIVITY_LABELS[activeMethod]}</p>
                      <p className="mt-0.5 text-xs leading-snug text-stone-600">{ACTIVITY_DESCRIPTIONS[activeMethod]}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white ${style.badge}`}>
                          {ACTIVITY_STATE_LABELS[state]}
                        </span>
                        <span className="rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-semibold text-stone-600">
                          {itemCount} {itemCount === 1 ? 'element' : itemCount >= 2 && itemCount <= 4 ? 'elementy' : 'elementów'}
                        </span>
                        {stale && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                            Materiał się zmienił
                          </span>
                        )}
                        {suggested.includes(activeMethod) && state === 'not_created' && (
                          <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                            Polecane
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* Action buttons */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => previewActivity(activeMethod as PlayableType)}
                      className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-brand-300 bg-white px-3 text-sm font-semibold text-brand-700 transition hover:bg-brand-50"
                    >
                      <Eye className="h-4 w-4" /> Podgląd ucznia
                    </button>
                    {existing && (
                      <button
                        onClick={() => void toggleActivityEnabled(existing)}
                        className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-white transition ${
                          existing.is_enabled ? 'bg-stone-600 hover:bg-stone-700' : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        {existing.is_enabled ? 'Wyłącz' : 'Włącz'}
                      </button>
                    )}
                    {isInlineMethod(activeMethod) && (
                      <button
                        onClick={() => (openEditor === activeMethod ? setOpenEditor(null) : void ensureActivity(activeMethod))}
                        className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"
                      >
                        {openEditor === activeMethod ? 'Zamknij edytor' : existing ? 'Edytuj' : 'Dodaj ręcznie'}
                      </button>
                    )}
                    <button
                      onClick={() => void generateActivity(activeMethod)}
                      disabled={saving || generating || !canGenerate(activeMethod, shape)}
                      className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand-600 px-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {(generating && generatingFor === activeMethod) || (generating && !generatingFor) ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                      {existing || (activeMethod === 'quiz' && quizQuestions(questions).length > 0) ? 'Generuj ponownie' : 'Generuj (AI)'}
                    </button>
                    {existing && isInlineMethod(activeMethod) && (
                      <button
                        onClick={() => void deleteActivity(existing)}
                        aria-label={`Usuń ${ACTIVITY_LABELS[activeMethod]}`}
                        className="ml-auto flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-red-500 transition hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {state === 'not_created' && !canGenerate(activeMethod, shape) && (
                    <p className="mt-2 text-xs text-stone-400">
                      Materiał nie zawiera odpowiedniej treści — dodaj pary słówek lub utwórz ćwiczenie ręcznie.
                    </p>
                  )}
                </div>

                {/* AI review for this method */}
                {methodReview.length > 0 && (
                  <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                    <p className="mb-3 flex items-center gap-2 text-sm font-bold text-stone-800">
                      <Sparkles className="h-4 w-4 text-amber-500" /> Sprawdź wygenerowane ćwiczenia ({methodReview.length})
                    </p>
                    <ul className="space-y-3">
                      {methodReview.map((q, li) => (
                        <li key={li} className="rounded-xl border border-stone-200 bg-white p-4">
                          <div className="flex items-start gap-3">
                            <label className="mt-1 flex min-h-[44px] items-center gap-2 text-sm font-semibold text-emerald-700">
                              <input
                                type="checkbox"
                                checked={q.status === 'approved'}
                                onChange={(e) => updateMethodReview(activeMethod, li, { status: e.target.checked ? 'approved' : 'rejected' })}
                                className="h-5 w-5 accent-emerald-600"
                              />
                              Zatwierdź
                            </label>
                            <div className="flex-1">
                              {q.type === 'flashcard' ? (
                                <input
                                  value={q.prompt}
                                  onChange={(e) => updateMethodReview(activeMethod, li, { prompt: e.target.value })}
                                  className="mt-2 min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-sm font-semibold text-stone-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
                                />
                              ) : (
                                <textarea
                                  value={q.prompt}
                                  onChange={(e) => updateMethodReview(activeMethod, li, { prompt: e.target.value })}
                                  rows={2}
                                  className="mt-2 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
                                />
                              )}
                              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                <input
                                  value={q.correct_answer}
                                  onChange={(e) => updateMethodReview(activeMethod, li, { correct_answer: e.target.value })}
                                  placeholder="Poprawna odpowiedź"
                                  className="min-h-[44px] w-full rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 text-sm text-stone-800 focus:border-emerald-400 focus:outline-none"
                                />
                                {q.type === 'mcq' &&
                                  q.options.map((opt, oi) => (
                                    <input
                                      key={oi}
                                      value={opt}
                                      onChange={(e) =>
                                        updateMethodReview(activeMethod, li, {
                                          options: q.options.map((o, i2) => (i2 === oi ? e.target.value : o)),
                                          // Keep the marked answer in step with its option.
                                          ...(opt === q.correct_answer ? { correct_answer: e.target.value } : {}),
                                        })
                                      }
                                      placeholder={`Odpowiedź ${oi + 1}`}
                                      className="min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-sm text-stone-800 focus:border-brand-500 focus:outline-none"
                                    />
                                  ))}
                              </div>
                              {q.type === 'mcq' && (
                                <input
                                  value={q.explanation ?? ''}
                                  onChange={(e) => updateMethodReview(activeMethod, li, { explanation: e.target.value })}
                                  placeholder="Wyjaśnienie dla ucznia (opcjonalnie)"
                                  aria-label="Wyjaśnienie dla ucznia"
                                  className="mt-2 min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-sm text-stone-800 focus:border-brand-500 focus:outline-none"
                                />
                              )}
                              {q.source_ref && <p className="mt-2 text-xs text-stone-400">Źródło: {q.source_ref}</p>}
                            </div>
                            <button
                              onClick={() => removeMethodReview(activeMethod, li)}
                              aria-label="Usuń ćwiczenie"
                              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-red-500 transition hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex flex-wrap gap-3">
                      <button
                        onClick={() => void approveReview(true, activeMethod)}
                        disabled={saving}
                        className="flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CircleCheck className="h-4 w-4" /> Zatwierdź wszystkie
                      </button>
                      <button
                        onClick={() => void approveReview(false, activeMethod)}
                        disabled={saving}
                        className="flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-50"
                      >
                        Zatwierdź zaznaczone
                      </button>
                      <button
                        onClick={() => {
                          const remaining = review?.filter((q) => methodQuestionType(q.type) !== activeMethod) ?? [];
                          setReview(remaining.length > 0 ? remaining : null);
                        }}
                        className="ml-auto min-h-[44px] rounded-xl px-4 text-sm font-semibold text-stone-500 transition hover:bg-stone-100"
                      >
                        Odrzuć wszystkie
                      </button>
                    </div>
                  </div>
                )}

                {/* Method exercises list */}
                {(activeMethod === 'flashcards' || activeMethod === 'quiz') && (
                  <div className="mb-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-stone-700">
                        {activeMethod === 'flashcards' ? 'Fiszki' : 'Pytania quizu'} ({methodQuestions.length})
                      </h3>
                      <button
                        onClick={() => setEditingQuestion('new')}
                        disabled={!draft.id}
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-dashed border-stone-300 px-3 text-xs font-semibold text-stone-600 transition hover:border-brand-400 hover:text-brand-700 disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" /> Dodaj {activeMethod === 'quiz' ? 'pytanie' : 'fiszkę'}
                      </button>
                    </div>
                    {activeMethod === 'flashcards' && !existing && approvedFlashcards >= 3 && (
                      <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                        <span className="flex-1">
                          Zatwierdzone fiszki ({approvedFlashcards}) nie są jeszcze widoczne na stronie tematu.
                        </span>
                        <button
                          onClick={() => void publishFlashcards()}
                          className="min-h-[44px] rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700"
                        >
                          Udostępnij uczniom
                        </button>
                      </div>
                    )}
                    {activeMethod === 'flashcards' && existing && existing.status !== 'published' && (
                      <button
                        onClick={() => void publishActivity(existing, true)}
                        disabled={issues.length > 0}
                        title={issues[0]}
                        className="mb-3 flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CircleCheck className="h-4 w-4" /> Opublikuj fiszki
                      </button>
                    )}
                    {editingQuestion === 'new' && (
                      <div className="mb-3">
                        <QuestionForm
                          key={activeMethod}
                          type={activeMethod === 'quiz' ? 'mcq' : 'flashcard'}
                          onSave={(fields) => saveQuestion(null, fields)}
                          onCancel={() => setEditingQuestion(null)}
                        />
                      </div>
                    )}
                    {methodQuestions.length === 0 ? (
                      <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-500">
                        Brak {activeMethod === 'quiz' ? 'pytań' : 'fiszek'}. Wygeneruj je powyżej lub dodaj ręcznie.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {methodQuestions.map((q) => editingQuestion === q.id ? (
                          <li key={q.id}>
                            <QuestionForm
                              type={q.type}
                              question={q}
                              onSave={(fields) => saveQuestion(q, fields)}
                              onCancel={() => setEditingQuestion(null)}
                            />
                          </li>
                        ) : (
                          <li key={q.id} className="flex items-start gap-3 rounded-xl border border-stone-200 p-3">
                            <div className="flex-1">
                              <span
                                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                                  q.status === 'approved'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : q.status === 'rejected'
                                      ? 'bg-red-100 text-red-600'
                                      : 'bg-amber-100 text-amber-700'
                                }`}
                              >
                                {q.status === 'approved' ? 'Zatwierdzone' : q.status === 'rejected' ? 'Odrzucone' : 'Oczekuje'}
                              </span>
                              {repeatedIds.has(q.id) && (
                                <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
                                  Powtórka – uczeń jej nie zobaczy
                                </span>
                              )}
                              <p className="mt-1.5 text-sm font-semibold text-stone-800">
                                {q.prompt} {q.type === 'flashcard' ? `→ ${q.correct_answer}` : ''}
                              </p>
                              {q.type === 'mcq' && q.options && (
                                <p className="mt-1 text-xs text-stone-500">
                                  Opcje: {q.options.join(' · ')} — poprawna:{' '}
                                  <span className="font-semibold text-emerald-700">{q.correct_answer}</span>
                                </p>
                              )}
                              {q.explanation && <p className="mt-1 text-xs text-stone-500">Wyjaśnienie: {q.explanation}</p>}
                              {q.source_ref && <p className="mt-1 text-xs text-stone-400">Źródło: {q.source_ref}</p>}
                            </div>
                            <div className="flex gap-1">
                              <button
                                onClick={() => setEditingQuestion(q.id)}
                                aria-label="Edytuj"
                                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-stone-600 transition hover:bg-stone-100"
                              >
                                <Pencil className="h-5 w-5" />
                              </button>
                              {q.status !== 'approved' && (
                                <button
                                  onClick={() => void setQuestionStatus(q, 'approved')}
                                  aria-label="Zatwierdź"
                                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-emerald-600 transition hover:bg-emerald-50"
                                >
                                  <CircleCheck className="h-5 w-5" />
                                </button>
                              )}
                              {q.status !== 'rejected' && (
                                <button
                                  onClick={() => void setQuestionStatus(q, 'rejected')}
                                  aria-label="Odrzuć"
                                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-amber-600 transition hover:bg-amber-50"
                                >
                                  <EyeOff className="h-5 w-5" />
                                </button>
                              )}
                              <button
                                onClick={() => void deleteQuestion(q)}
                                aria-label="Usuń"
                                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-red-500 transition hover:bg-red-50"
                              >
                                <Trash2 className="h-5 w-5" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* Inline editor for sorting/matching/true_false */}
                {openEditor === activeMethod && existing && isInlineMethod(activeMethod) && (
                  <div className="mb-4">
                    {issues.length > 0 && (
                      <p className="mb-2 rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{issues.join(' ')}</p>
                    )}
                    {activeMethod === 'matching' && (
                      <MatchingEditor
                        activity={existing}
                        questions={questions}
                        sourceVersion={currentVersion}
                        subject={draft.subject}
                        onChange={(content) => updateActivityContent(existing, content)}
                        onPublishToggle={(p) => publishActivity(existing, p)}
                      />
                    )}
                    {activeMethod === 'sorting' && (
                      <SortingEditor
                        activity={existing}
                        questions={questions}
                        sourceVersion={currentVersion}
                        subject={draft.subject}
                        onChange={(content) => updateActivityContent(existing, content)}
                        onPublishToggle={(p) => publishActivity(existing, p)}
                      />
                    )}
                    {activeMethod === 'true_false' && (
                      <TrueFalseEditor
                        activity={existing}
                        questions={questions}
                        sourceVersion={currentVersion}
                        subject={draft.subject}
                        onChange={(content) => updateActivityContent(existing, content)}
                        onPublishToggle={(p) => publishActivity(existing, p)}
                      />
                    )}
                  </div>
                )}

                {/* Quiz preview editor */}
                {activeMethod === 'quiz' && existing && (
                  <QuizEditor
                    activity={existing}
                    questions={questions}
                    sourceVersion={currentVersion}
                    subject={draft.subject}
                    onChange={(content) => updateActivityContent(existing, content)}
                    onPublishToggle={(p) => publishActivity(existing, p)}
                  />
                )}
              </div>
            </section>
          );
        })()}

        {/* Pary słówek + Publikacja */}
        {editing && (
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            {items.length > 0 && (
              <div className="mb-6">
                <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-stone-500">
                  Pary słówek ({items.length})
                </h3>
                <ul className="flex flex-wrap gap-2">
                  {items.map((i) => (
                    <li
                      key={i.id}
                      className="flex items-center gap-2 rounded-full border border-stone-200 bg-stone-50 py-1.5 pl-3 pr-1.5 text-sm text-stone-700"
                    >
                      <span className="font-semibold">{i.front}</span>
                      <span className="text-stone-400">—</span>
                      <span>{i.back}</span>
                      <button
                        onClick={() => void deleteItem(i)}
                        aria-label={`Usuń ${i.front}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-stone-400 transition hover:bg-red-50 hover:text-red-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 border-t border-stone-100 pt-5">
              <button
                onClick={() => void togglePublish()}
                className={`flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white transition ${
                  draft.is_published ? 'bg-stone-600 hover:bg-stone-700' : 'bg-sky2-600 hover:bg-sky2-700'
                }`}
              >
                <Globe className="h-4 w-4" />
                {draft.is_published ? 'Wycofaj z publikacji' : 'Publikuj temat'}
              </button>
              {!draft.is_published && (
                <span className="text-xs text-stone-500">
                  Publikacja wymaga przynajmniej jednego zatwierdzonego ćwiczenia.
                </span>
              )}
              {draft.is_published && (
                <span className="text-xs text-stone-500">
                  Publiczny adres: <span className="font-mono">{PUBLIC_ORIGIN}/learn/{draft.slug}</span>
                  <button
                    onClick={() => {
                      void navigator.clipboard?.writeText(`${PUBLIC_ORIGIN}/learn/${draft.slug}`);
                      setNotice({ kind: 'ok', text: 'Adres skopiowany do schowka.' });
                    }}
                    className="ml-2 min-h-[44px] rounded px-1 font-semibold text-brand-700 hover:underline"
                  >
                    Kopiuj
                  </button>
                </span>
              )}
            </div>
          </section>
        )}

        {/* Voice diagnostics — collapsed by default, at the bottom */}
        <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
          <button
            type="button"
            onClick={() => setDiagOpen((o) => !o)}
            aria-expanded={diagOpen}
            className="flex w-full items-center justify-between gap-2 p-5 text-left"
          >
            <span className="flex items-center gap-2 text-base font-bold text-stone-800">
              <Volume2 className="h-5 w-5 text-brand-600" /> Diagnostyka wymowy
            </span>
            <ChevronDown className={`h-5 w-5 text-stone-500 transition ${diagOpen ? 'rotate-180' : ''}`} />
          </button>
          {diagOpen && (
            <div className="border-t border-stone-100 p-5">
              <VoiceDiagnosticsPanel />
            </div>
          )}
        </section>
      </main>
      {preview && <StudentPreviewModal request={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

function CenteredLoader({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-3 p-8 text-stone-500">
      <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

function AuthScreen(props: {
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  isSignUp: boolean;
  setIsSignUp: (v: boolean) => void;
  busy: boolean;
  error: string | null;
  info: string | null;
  onSubmit: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#faf9f7] px-4">
      <div className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
        <div className="mb-6 text-center">
          <GraduationCap className="mx-auto mb-2 h-10 w-10 text-brand-600" />
          <h1 className="font-display text-2xl font-bold text-stone-800">Strefa Nauki</h1>
          <p className="mt-1 text-sm text-stone-500">Panel administratora</p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            props.onSubmit();
          }}
          className="space-y-4"
        >
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-stone-700">E-mail</span>
            <input
              type="email"
              required
              value={props.email}
              onChange={(e) => props.setEmail(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-stone-700">Hasło</span>
            <input
              type="password"
              required
              minLength={6}
              value={props.password}
              onChange={(e) => props.setPassword(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            />
          </label>
          {props.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{props.error}</p>}
          {props.info && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{props.info}</p>}
          <button
            type="submit"
            disabled={props.busy}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-50"
          >
            {props.busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {props.isSignUp ? 'Utwórz konto' : 'Zaloguj się'}
          </button>
        </form>
        <button
          onClick={() => props.setIsSignUp(!props.isSignUp)}
          className="mt-4 w-full text-center text-sm text-stone-500 transition hover:text-brand-700"
        >
          {props.isSignUp ? 'Mam już konto – zaloguj się' : 'Nie mam konta – zarejestruj się'}
        </button>
        <p className="mt-4 text-center text-xs leading-relaxed text-stone-400">
          Pierwsze zarejestrowane konto automatycznie otrzymuje uprawnienia administratora.
        </p>
      </div>
    </div>
  );
}
