import type { Subject } from './types';

export interface SubjectConfig {
  slug: string;
  dbValue: Subject;
  label: string;
  icon: 'languages' | 'book' | 'calculator' | 'leaf';
  enabled: boolean;
}

// Data-driven registry: flip `enabled` to true to expose a subject on the
// homepage without any redesign. Route slugs are stable.
export const SUBJECT_CONFIGS: SubjectConfig[] = [
  { slug: 'english', dbValue: 'jezyk_angielski', label: 'Angielski', icon: 'languages', enabled: true },
  { slug: 'polish', dbValue: 'jezyk_polski', label: 'Język polski', icon: 'book', enabled: true },
  { slug: 'math', dbValue: 'matematyka', label: 'Matematyka', icon: 'calculator', enabled: false },
  { slug: 'nature', dbValue: 'przyroda', label: 'Przyroda', icon: 'leaf', enabled: false },
];

export function getEnabledSubjects(): SubjectConfig[] {
  return SUBJECT_CONFIGS.filter((s) => s.enabled);
}

export function getSubjectBySlug(slug: string): SubjectConfig | undefined {
  return SUBJECT_CONFIGS.find((s) => s.slug === slug);
}

export function getSubjectByDbValue(value: Subject): SubjectConfig | undefined {
  return SUBJECT_CONFIGS.find((s) => s.dbValue === value);
}

// Editor dropdown: enabled subjects, plus the current value of a topic being
// edited even if that subject is now disabled, so existing data stays intact.
export function getEditorSubjectOptions(current?: Subject): SubjectConfig[] {
  return SUBJECT_CONFIGS.filter((s) => s.enabled || s.dbValue === current);
}
