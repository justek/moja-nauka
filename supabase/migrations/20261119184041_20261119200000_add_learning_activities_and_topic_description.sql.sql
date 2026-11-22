/*
# Learning activities + topic descriptions

1. Short description
Adds a topic detail layer to the app: each topic gets a short description,
and learning activities (flashcards, quiz, matching, true/false, word
building) become separate, admin-managed rows in a new `learning_activities`
table. Existing topics, questions and knowledge items are untouched.

2. Modified tables
- `topics`: add `description text NOT NULL DEFAULT ''` (short topic
  description shown on the topic detail page).

3. New tables
- `learning_activities`:
  - `id` uuid primary key (auto uuid)
  - `topic_id` uuid NOT NULL, references `topics(id)` ON DELETE CASCADE
  - `activity_type` text NOT NULL, one of: 'flashcards', 'quiz', 'matching',
    'true_false', 'word_building'
  - `title` text NOT NULL (label shown to students)
  - `content` jsonb NOT NULL DEFAULT '{}' (structured activity data)
  - `is_enabled` boolean NOT NULL DEFAULT false
  - `status` text NOT NULL DEFAULT 'draft', one of: 'draft', 'review', 'published'
  - `created_at` / `updated_at` timestamptz (auto)

4. Backfill
- For every topic that has approved questions, one `quiz` activity is created
  (status 'published', enabled) titled "Quiz – sprawdź się" with content
  {mode:"questions"} meaning the activity renders from the `questions` table,
  so existing published quiz links keep working unchanged.
- For every topic with knowledge items (vocabulary pairs), two activities are
  created: 'flashcards' ("Fiszki – słówka") and 'matching' ("Dopasuj pary"),
  both status 'published' and enabled, content storing the item ids so the
  student view validates against current items.

5. Security
- Enable RLS on `learning_activities`.
- Grant SELECT to anon + authenticated (public topics readable via the
  topics policy join), full CRUD to authenticated admins via is_admin().
- Policies: public can SELECT only activities whose topic is published AND
  activity status='published' AND is_enabled; admins manage everything.

6. Notes
- Existing `/learn/:slug` route keeps working: it renders the quiz activity
  created by the backfill (or questions directly if none exist).
- The CHECK constraint on activity_type/status keeps data valid.
*/

ALTER TABLE topics ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS learning_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  activity_type text NOT NULL CHECK (activity_type IN ('flashcards','quiz','matching','true_false','word_building')),
  title text NOT NULL,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','review','published')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_learning_activities_topic ON learning_activities(topic_id);

ALTER TABLE learning_activities ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON learning_activities TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON learning_activities TO authenticated;

DROP POLICY IF EXISTS "public_read_published_activities" ON learning_activities;
CREATE POLICY "public_read_published_activities" ON learning_activities
FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM topics t
    WHERE t.id = learning_activities.topic_id AND t.is_published
  )
  AND status = 'published'
  AND is_enabled
);

DROP POLICY IF EXISTS "admins_insert_activities" ON learning_activities;
CREATE POLICY "admins_insert_activities" ON learning_activities
FOR INSERT TO authenticated WITH CHECK (is_admin());

DROP POLICY IF EXISTS "admins_update_activities" ON learning_activities;
CREATE POLICY "admins_update_activities" ON learning_activities
FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "admins_delete_activities" ON learning_activities;
CREATE POLICY "admins_delete_activities" ON learning_activities
FOR DELETE TO authenticated USING (is_admin());

-- Backfill: quiz activity for topics with approved questions
INSERT INTO learning_activities (topic_id, activity_type, title, content, is_enabled, status)
SELECT DISTINCT t.id, 'quiz', 'Quiz – sprawdź się',
  jsonb_build_object('mode', 'questions'), true, 'published'
FROM topics t
WHERE EXISTS (
  SELECT 1 FROM questions q WHERE q.topic_id = t.id AND q.status = 'approved'
)
AND NOT EXISTS (
  SELECT 1 FROM learning_activities a WHERE a.topic_id = t.id AND a.activity_type = 'quiz'
);

-- Backfill: flashcards + matching from vocabulary items
INSERT INTO learning_activities (topic_id, activity_type, title, content, is_enabled, status)
SELECT t.id, a.act, a.title,
  jsonb_build_object('item_ids', COALESCE(
    (SELECT jsonb_agg(i.id ORDER BY i.position) FROM knowledge_items i WHERE i.topic_id = t.id),
    '[]'::jsonb)),
  true, 'published'
FROM topics t
CROSS JOIN (VALUES ('flashcards','Fiszki – słówka'),('matching','Dopasuj pary')) AS a(act, title)
WHERE EXISTS (
  SELECT 1 FROM knowledge_items i WHERE i.topic_id = t.id
)
AND NOT EXISTS (
  SELECT 1 FROM learning_activities x WHERE x.topic_id = t.id AND x.activity_type = a.act
);
