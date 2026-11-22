export const SUBJECTS = ['jezyk_polski', 'matematyka', 'jezyk_angielski', 'przyroda'] as const;
export type Subject = (typeof SUBJECTS)[number];

export const SUBJECT_LABELS: Record<Subject, string> = {
  jezyk_polski: 'Język polski',
  matematyka: 'Matematyka',
  jezyk_angielski: 'Język angielski',
  przyroda: 'Przyroda',
};

export type QuestionType = 'flashcard' | 'mcq';
export type QuestionStatus = 'pending' | 'approved' | 'rejected';

export interface Topic {
  id: string;
  slug: string;
  subject: Subject;
  grade: number;
  title: string;
  description: string;
  source_content: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeItem {
  id: string;
  topic_id: string;
  front: string;
  back: string;
  position: number;
}

export interface Question {
  id: string;
  topic_id: string;
  type: QuestionType;
  prompt: string;
  options: string[] | null;
  correct_answer: string;
  source_ref: string | null;
  status: QuestionStatus;
  explanation: string;
  position: number;
}

export interface DraftQuestion {
  type: QuestionType;
  prompt: string;
  options: string[];
  correct_answer: string;
  source_ref: string | null;
  status: QuestionStatus;
  explanation?: string;
}

export function isSubject(value: unknown): value is Subject {
  return typeof value === 'string' && (SUBJECTS as readonly string[]).includes(value);
}
