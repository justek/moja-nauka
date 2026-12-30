// Shared student-side data loading for a topic: topic + material parts +
// visible activities. Used by the topic detail page and the activity views.

import { supabase } from '@/lib/supabase';
import {
  ACTIVITY_TYPES,
  activitySorting,
  activityStatements,
  activityWithResolvedItems,
  countValidPairs,
  flashcardsWithQuestions,
  isValidActivityContent,
  type ActivityType,
  type LearningActivity,
} from '@/lib/activities';
import { uniqueQuestions } from '@/lib/quiz';
import type { Question, Topic } from '@/lib/types';

export interface TopicMaterial {
  topic: Topic;
  pairs: { front: string; back: string }[];
  paragraphs: string[];
  quizCount: number;
  activities: LearningActivity[];
}

export interface LoadResult {
  material?: TopicMaterial;
  error?: 'notfound' | 'error';
}

export async function loadTopicMaterial(topicSlug: string): Promise<LoadResult> {
  const { data: topicData, error: topicError } = await supabase
    .from('topics')
    .select('*')
    .eq('slug', topicSlug)
    .eq('is_published', true)
    .maybeSingle();
  if (topicError) return { error: 'error' };
  if (!topicData) return { error: 'notfound' };
  const topic = topicData as Topic;

  const [pairRes, actRes, qRes] = await Promise.all([
    supabase.from('knowledge_items').select('*').eq('topic_id', topic.id).order('position'),
    supabase
      .from('learning_activities')
      .select('*')
      .eq('topic_id', topic.id)
      .eq('status', 'published')
      .eq('is_enabled', true),
    supabase
      .from('questions')
      .select('type, prompt, correct_answer')
      .eq('topic_id', topic.id)
      .eq('status', 'approved')
      .order('position'),
  ]);
  if (pairRes.error || actRes.error || qRes.error) return { error: 'error' };

  const pairs = ((pairRes.data ?? []) as { id: string; front: string; back: string }[]).map((p) => ({
    id: p.id,
    front: p.front,
    back: p.back,
  }));

  const questions = uniqueQuestions(
    (qRes.data ?? []) as Pick<Question, 'type' | 'prompt' | 'correct_answer'>[]
  );
  const quizCount = questions.filter((q) => q.type === 'mcq').length;

  const paragraphs = topic.source_content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // Older generated activities reference knowledge_items by id — resolve them.
  const activities = ((actRes.data ?? []) as LearningActivity[])
    .map((a) => flashcardsWithQuestions(activityWithResolvedItems(a, pairs), questions))
    .filter((a) => {
      if (!isDisplayableType(a.activity_type)) return false;
      if (a.activity_type === 'quiz') return quizCount > 0;
      return isValidActivityContent(a);
    })
    .sort((a, b) => ACTIVITY_TYPES.indexOf(a.activity_type) - ACTIVITY_TYPES.indexOf(b.activity_type));

  return {
    material: {
      topic,
      pairs,
      paragraphs,
      quizCount,
      activities,
    },
  };
}

/** Material lines grouped for the readable material view. */
export interface MaterialSection {
  kind: 'pairs' | 'text';
  title: string;
  pairs?: { front: string; back: string }[];
  lines?: string[];
}

export function buildMaterialSections(m: TopicMaterial): MaterialSection[] {
  const sections: MaterialSection[] = [];
  if (m.pairs.length >= 3) {
    sections.push({ kind: 'pairs', title: m.topic.subject === 'jezyk_angielski' ? 'Słówka i znaczenia' : 'Zapamiętaj', pairs: m.pairs });
  }
  if (m.paragraphs.length > 0) {
    sections.push({ kind: 'text', title: 'Notatki', lines: m.paragraphs });
  }
  return sections;
}

export function activityCardCount(a: LearningActivity): number {
  if (a.activity_type === 'quiz') return 0;
  if (a.activity_type === 'sorting') return activitySorting(a).items.length;
  if (a.activity_type === 'true_false') return activityStatements(a).length;
  return countValidPairs(a);
}

export function isDisplayableType(type: ActivityType): boolean {
  return type !== 'word_building';
}
