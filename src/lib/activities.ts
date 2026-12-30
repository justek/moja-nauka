// Learning activity types, validation and content generation.
// Pure logic — no Supabase, no React — so it can be unit-tested.

export const ACTIVITY_TYPES = ['flashcards', 'sorting', 'quiz', 'matching', 'true_false', 'word_building'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export type ActivityStatus = 'draft' | 'review' | 'published';

export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  flashcards: 'Fiszki',
  sorting: 'Koszyki',
  quiz: 'Quiz (pytania zamknięte)',
  matching: 'Dopasowanie par',
  true_false: 'Prawda / fałsz',
  word_building: 'Układanie wyrazów',
};

export const ACTIVITY_DESCRIPTIONS: Record<ActivityType, string> = {
  flashcards: 'Talia fiszek: odkrywaj karty i sprawdzaj, czy pamiętasz odpowiedź.',
  sorting: 'Włóż każdą kartę do właściwego koszyka.',
  quiz: 'Pytania z czterema odpowiedziami do wyboru – jedna poprawna.',
  matching: 'Dwie kolumny – połącz pasujące elementy, np. słówko z tłumaczeniem.',
  true_false: 'Przeczytaj zdanie i zdecyduj, czy jest prawdziwe.',
  word_building: 'Układanie wyrazów z rozsypanych liter (w przygotowaniu).',
};

export interface LearningActivity {
  id: string;
  topic_id: string;
  activity_type: ActivityType;
  title: string;
  content: Record<string, unknown>;
  is_enabled: boolean;
  status: ActivityStatus;
  source_version: string;
  created_at: string;
  updated_at: string;
}

export interface ActivityCard {
  type: ActivityType;
  title: string;
  description: string;
  count: number;
  activity: LearningActivity;
}

// ─── Content validators ──────────────────────────────────────────────────────

export function isValidActivityContent(a: LearningActivity): boolean {
  switch (a.activity_type) {
    case 'flashcards':
    case 'matching':
      return countValidPairs(a) >= 3;
    case 'quiz':
      return true; // renders from the questions table; existence checked separately
    case 'true_false':
      return countStatements(a) >= 2;
    case 'sorting':
      return validateActivity(a).length === 0;
    case 'word_building':
      return false; // future extension — never displayable yet
    default:
      return false;
  }
}

export function countValidPairs(a: LearningActivity): number {
  const pairs = activityPairs(a);
  return pairs.length;
}

export function activityPairs(a: LearningActivity): { front: string; back: string }[] {
  const raw = a.content.pairs;
  if (!Array.isArray(raw)) return [];
  const out: { front: string; back: string }[] = [];
  for (const p of raw) {
    if (!p || typeof p !== 'object') continue;
    const obj = p as Record<string, unknown>;
    if (typeof obj.front === 'string' && obj.front.trim() && typeof obj.back === 'string' && obj.back.trim()) {
      out.push({ front: obj.front.trim(), back: obj.back.trim() });
    }
  }
  return out;
}

/**
 * Older generated activities store `item_ids` referencing knowledge_items
 * instead of inline `pairs`. Resolve those references against the topic's
 * knowledge items; activities with inline pairs pass through untouched.
 */
export function activityWithResolvedItems(
  a: LearningActivity,
  items: { id: string; front: string; back: string }[]
): LearningActivity {
  if (activityPairs(a).length > 0) return a;
  const raw = a.content.item_ids;
  if (!Array.isArray(raw)) return a;
  const byId = new Map(items.map((i) => [i.id, i]));
  const pairs: { front: string; back: string }[] = [];
  for (const id of raw) {
    if (typeof id !== 'string') continue;
    const item = byId.get(id);
    if (item && item.front.trim() && item.back.trim()) {
      pairs.push({ front: item.front.trim(), back: item.back.trim() });
    }
  }
  return pairs.length > 0 ? { ...a, content: { ...a.content, pairs } } : a;
}

/**
 * Flashcards approved in the admin panel live in the `questions` table; the
 * activity row is only a marker ({mode: 'questions'}), exactly like the quiz.
 * Fill the marker with those cards; older activities with own pairs win.
 */
export function flashcardsWithQuestions(
  a: LearningActivity,
  questions: { type: string; status?: string; prompt: string; correct_answer: string }[]
): LearningActivity {
  if (a.activity_type !== 'flashcards' || a.content.mode !== 'questions') return a;
  const pairs = questions
    .filter((q) => q.type === 'flashcard' && (q.status ?? 'approved') === 'approved')
    .map((q) => ({ front: q.prompt, back: q.correct_answer }));
  return { ...a, content: { ...a.content, pairs } };
}

export function countStatements(a: LearningActivity): number {
  const raw = a.content.statements;
  if (!Array.isArray(raw)) return 0;
  return raw.filter((s) => {
    if (!s || typeof s !== 'object') return false;
    const o = s as Record<string, unknown>;
    return typeof o.text === 'string' && o.text.trim().length > 0 && typeof o.is_true === 'boolean';
  }).length;
}

export interface ActivityStatement {
  text: string;
  is_true: boolean;
  explanation?: string;
}

export function activityStatements(a: LearningActivity): ActivityStatement[] {
  const raw = a.content.statements;
  if (!Array.isArray(raw)) return [];
  const out: ActivityStatement[] = [];
  for (const s of raw) {
    if (!s || typeof s !== 'object') continue;
    const o = s as Record<string, unknown>;
    if (typeof o.text === 'string' && o.text.trim() && typeof o.is_true === 'boolean') {
      const explanation = typeof o.explanation === 'string' ? o.explanation.trim() : '';
      out.push({ text: o.text.trim(), is_true: o.is_true, ...(explanation ? { explanation } : {}) });
    }
  }
  return out;
}

export interface SortingItem {
  text: string;
  /** Index of the right basket in `groups`. */
  group: number;
  /** Shown after a wrong choice, so it should not name the basket. */
  hint?: string;
}

export interface SortingContent {
  groups: string[];
  items: SortingItem[];
}

export function activitySorting(a: LearningActivity): SortingContent {
  const { groups, items } = a.content;
  return {
    groups: Array.isArray(groups) ? groups.filter((g): g is string => typeof g === 'string').map((g) => g.trim()) : [],
    items: (Array.isArray(items) ? (items as Partial<SortingItem>[]) : []).flatMap((i) =>
      i && typeof i.text === 'string' && i.text.trim() && typeof i.group === 'number'
        ? [{ text: i.text.trim(), group: i.group, hint: typeof i.hint === 'string' ? i.hint.trim() : '' }]
        : []
    ),
  };
}

// ─── Admin states & validation ─────────────────────────────────────────────

/** Admin-facing lifecycle state of one activity type for a topic. */
export type ActivityAdminState = 'not_created' | 'needs_review' | 'approved' | 'published';

export function activityAdminState(a: LearningActivity | undefined): ActivityAdminState {
  if (!a) return 'not_created';
  if (a.status === 'published') return 'published';
  if (a.status === 'review') return 'needs_review';
  return 'approved';
}

export const ACTIVITY_STATE_LABELS: Record<ActivityAdminState, string> = {
  not_created: 'Nieutworzone',
  needs_review: 'Do sprawdzenia',
  approved: 'Zatwierdzone',
  published: 'Opublikowane',
};

/** Polish validation issues; empty array means the activity is publishable. */
export function validateActivity(a: LearningActivity): string[] {
  switch (a.activity_type) {
    case 'flashcards': {
      const pairs = activityPairs(a);
      if (pairs.length < 3) return ['Potrzebne co najmniej 3 fiszki.'];
      return [];
    }
    case 'matching': {
      const pairs = activityPairs(a);
      if (pairs.length < 3) return ['Potrzebne co najmniej 3 pary.'];
      const lefts = new Set(pairs.map((p) => p.front.toLowerCase()));
      if (lefts.size !== pairs.length) return ['Lewa kolumna zawiera powtórzenia — każde słówko musi być inne.'];
      const backs = new Set(pairs.map((p) => p.back.toLowerCase()));
      if (backs.size !== pairs.length) return ['Prawa kolumna zawiera powtórzenia — dopasowanie byłoby niejednoznaczne.'];
      return [];
    }
    case 'true_false': {
      const st = activityStatements(a);
      if (st.length < 2) return ['Potrzebne co najmniej 2 zdania.'];
      if (!st.every((s) => s.text.length > 0 && typeof s.is_true === 'boolean')) return ['Każde zdanie musi mieć treść i oznaczenie prawda/fałsz.'];
      return [];
    }
    case 'sorting': {
      const { groups, items } = activitySorting(a);
      const distinct = (list: string[]) => new Set(list.map((s) => s.toLowerCase())).size === list.length;
      if (groups.length < 2 || groups.length > 4 || groups.some((g) => !g)) return ['Potrzebne od 2 do 4 koszyków z nazwami.'];
      if (!distinct(groups)) return ['Nazwy koszyków nie mogą się powtarzać.'];
      if (items.length < 4) return ['Potrzebne co najmniej 4 karty.'];
      if (!distinct(items.map((i) => i.text))) return ['Karty nie mogą się powtarzać.'];
      if (items.some((i) => !groups[i.group])) return ['Wybierz koszyk dla każdej karty.'];
      if (groups.some((_, g) => !items.some((i) => i.group === g))) return ['Każdy koszyk musi mieć co najmniej jedną kartę.'];
      return [];
    }
    case 'quiz':
      return []; // item count checked against the questions table in the editor
    default:
      return ['Ten typ ćwiczenia nie jest jeszcze dostępny.'];
  }
}

/** True when the activity was generated from an older version of the material. */
export function isActivityStale(a: LearningActivity, currentSourceVersion: string): boolean {
  if (!a.source_version) return false; // hand-authored — never marked stale
  return a.source_version !== currentSourceVersion;
}

export interface MaterialShape {
  pairs: number;
  noteLines: number;
  /** Different right sides of the pairs ("żaba – płaz" → "płaz"). */
  groups?: number;
}

export function materialShape(parsed: { items: { front: string; back: string }[]; notes: string }): MaterialShape {
  return {
    pairs: parsed.items.length,
    noteLines: parsed.notes.split(/\r?\n/).filter((l) => l.trim()).length,
    groups: new Set(parsed.items.map((p) => p.back.toLowerCase())).size,
  };
}

/** Which activity types make sense for this material structure. */
export function suggestActivities(shape: MaterialShape): ActivityType[] {
  const out: ActivityType[] = [];
  if (canGenerate('sorting', shape)) out.push('sorting');
  if (shape.pairs >= 3) out.push('flashcards', 'matching', 'quiz');
  if (shape.pairs >= 2) out.push('true_false');
  return out;
}

/** Build activity content for a type from parsed material. */
export function buildActivityContent(
  type: ActivityType,
  pairs: { front: string; back: string }[]
): Record<string, unknown> | null {
  switch (type) {
    case 'flashcards':
    case 'matching':
      return { pairs: pairs.map((p) => ({ front: p.front, back: p.back })) };
    case 'sorting': {
      const names = [...new Map(pairs.map((p) => [p.back.toLowerCase(), p.back])).values()];
      return {
        groups: names.map((n) => n.charAt(0).toUpperCase() + n.slice(1)),
        items: pairs.map((p) => ({
          text: p.front,
          group: names.findIndex((n) => n.toLowerCase() === p.back.toLowerCase()),
        })),
      };
    }
    case 'quiz':
      return { mode: 'questions' };
    case 'true_false': {
      // Only verifiable statements: true ones come straight from pairs,
      // false ones swap a definition between two different fronts.
      const statements: { text: string; is_true: boolean }[] = [];
      for (const p of pairs) {
        statements.push({ text: `${p.front} – ${p.back}`, is_true: true });
      }
      for (let i = 0; i < pairs.length - 1; i += 2) {
        const wrongBack = pairs[i + 1].back;
        if (wrongBack !== pairs[i].back) {
          statements.push({ text: `${pairs[i].front} – ${wrongBack}`, is_true: false });
        }
      }
      return statements.length >= 2 ? { statements } : null;
    }
    default:
      return null;
  }
}

export function canGenerate(type: ActivityType, shape: MaterialShape): boolean {
  switch (type) {
    case 'flashcards':
    case 'matching':
      return shape.pairs >= 3;
    case 'quiz':
      return shape.pairs >= 3;
    case 'sorting': {
      // Only when the pairs clearly fall into a few groups.
      const groups = shape.groups ?? 0;
      return groups >= 2 && groups <= 4 && shape.pairs >= Math.max(4, groups * 2);
    }
    case 'true_false':
      return shape.pairs >= 2;
    case 'word_building':
      return false;
    default:
      return false;
  }
}
