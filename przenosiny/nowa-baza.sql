-- Nowa baza dla Strefy Nauki. Wklej całość do SQL Editor w NOWYM, pustym projekcie.
BEGIN;

DO $$ BEGIN
  IF to_regclass('public.topics') IS NOT NULL THEN
    RAISE EXCEPTION 'Ta baza zawiera już tabele aplikacji. Skrypt jest tylko dla nowego, pustego projektu.';
  END IF;
END $$;

-- ===== 20261119180440_create_strefa_nauki_schema.sql
/*
# Strefa Nauki: topics, knowledge_items, questions

1. New Tables
- `admin_users`: registered users allowed to manage content (user_id uuid PK).
- `topics`: educational topics. Columns: id (uuid PK), slug (unique text),
  subject (one of jezyk_polski, matematyka, jezyk_angielski, przyroda),
  grade (1-3), title, source_content (pasted/imported material),
  is_published (boolean), created_at, updated_at.
- `knowledge_items`: structured items parsed from the source content
  (vocabulary pairs or notes), linked to a topic.
- `questions`: exercises for a topic. type ('flashcard' | 'mcq'), prompt,
  options (jsonb array, for mcq), correct_answer, source_ref (reference into
  source content), status ('pending' | 'approved' | 'rejected'), position.

2. Security
- RLS enabled on all four tables.
- Public (anon + authenticated) can SELECT only published topics, and only
  approved questions of published topics. Knowledge items follow the topic.
- All writes (INSERT/UPDATE/DELETE) restricted to administrators
  (members of `admin_users`) via helper function `is_admin()`.
- Bootstrap: the FIRST registered user may claim the admin role (insert into
  admin_users is allowed only while the table is empty).
- Grants limited to the verbs actually used; no anon writes anywhere.
- Seed data: 4 demo topics; the English "Bugs Team 1 – Toys" topic is
  published with approved sample questions so the student screen works
  out of the box; the other three stay drafts.
*/

CREATE TABLE IF NOT EXISTS admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  subject text NOT NULL CHECK (subject IN ('jezyk_polski','matematyka','jezyk_angielski','przyroda')),
  grade smallint NOT NULL CHECK (grade BETWEEN 1 AND 3),
  title text NOT NULL,
  source_content text NOT NULL DEFAULT '',
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS knowledge_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  front text NOT NULL,
  back text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('flashcard','mcq')),
  prompt text NOT NULL,
  options jsonb,
  correct_answer text NOT NULL,
  source_ref text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS questions_topic_id_idx ON questions(topic_id);
CREATE INDEX IF NOT EXISTS knowledge_items_topic_id_idx ON knowledge_items(topic_id);
CREATE INDEX IF NOT EXISTS topics_published_idx ON topics(is_published);

ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE questions ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (SELECT 1 FROM admin_users WHERE admin_users.user_id = auth.uid());
$$;

REVOKE EXECUTE ON FUNCTION is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_admin() TO authenticated;

-- Bootstrap: first registered user may claim the admin role.
DROP POLICY IF EXISTS "first_user_can_claim_admin" ON admin_users;
CREATE POLICY "first_user_can_claim_admin" ON admin_users
FOR INSERT TO authenticated
WITH CHECK (NOT EXISTS (SELECT 1 FROM admin_users));

DROP POLICY IF EXISTS "admins_read_admin_users" ON admin_users;
CREATE POLICY "admins_read_admin_users" ON admin_users
FOR SELECT TO authenticated
USING (is_admin());

-- Topics: public read of published only; writes for admins only.
DROP POLICY IF EXISTS "public_read_published_topics" ON topics;
CREATE POLICY "public_read_published_topics" ON topics
FOR SELECT TO anon, authenticated
USING (is_published OR is_admin());

DROP POLICY IF EXISTS "admins_insert_topics" ON topics;
CREATE POLICY "admins_insert_topics" ON topics
FOR INSERT TO authenticated
WITH CHECK (is_admin());

DROP POLICY IF EXISTS "admins_update_topics" ON topics;
CREATE POLICY "admins_update_topics" ON topics
FOR UPDATE TO authenticated
USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "admins_delete_topics" ON topics;
CREATE POLICY "admins_delete_topics" ON topics
FOR DELETE TO authenticated
USING (is_admin());

-- Knowledge items: readable when the parent topic is published; admin writes.
DROP POLICY IF EXISTS "public_read_knowledge_items" ON knowledge_items;
CREATE POLICY "public_read_knowledge_items" ON knowledge_items
FOR SELECT TO anon, authenticated
USING (EXISTS (SELECT 1 FROM topics t WHERE t.id = topic_id AND (t.is_published OR is_admin())));

DROP POLICY IF EXISTS "admins_insert_knowledge_items" ON knowledge_items;
CREATE POLICY "admins_insert_knowledge_items" ON knowledge_items
FOR INSERT TO authenticated WITH CHECK (is_admin());

DROP POLICY IF EXISTS "admins_update_knowledge_items" ON knowledge_items;
CREATE POLICY "admins_update_knowledge_items" ON knowledge_items
FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "admins_delete_knowledge_items" ON knowledge_items;
CREATE POLICY "admins_delete_knowledge_items" ON knowledge_items
FOR DELETE TO authenticated USING (is_admin());

-- Questions: public reads approved questions of published topics; admin writes.
DROP POLICY IF EXISTS "public_read_approved_questions" ON questions;
CREATE POLICY "public_read_approved_questions" ON questions
FOR SELECT TO anon, authenticated
USING (
  EXISTS (SELECT 1 FROM topics t WHERE t.id = topic_id AND t.is_published)
  AND (status = 'approved' OR is_admin())
);

DROP POLICY IF EXISTS "admins_insert_questions" ON questions;
CREATE POLICY "admins_insert_questions" ON questions
FOR INSERT TO authenticated WITH CHECK (is_admin());

DROP POLICY IF EXISTS "admins_update_questions" ON questions;
CREATE POLICY "admins_update_questions" ON questions
FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "admins_delete_questions" ON questions;
CREATE POLICY "admins_delete_questions" ON questions
FOR DELETE TO authenticated USING (is_admin());

GRANT SELECT ON topics TO anon, authenticated;
GRANT SELECT ON knowledge_items TO anon, authenticated;
GRANT SELECT ON questions TO anon, authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON topics TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON knowledge_items TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON questions TO authenticated;
GRANT INSERT, SELECT ON admin_users TO authenticated;

-- Keep updated_at fresh on topics and questions.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS topics_set_updated_at ON topics;
CREATE TRIGGER topics_set_updated_at BEFORE UPDATE ON topics
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS questions_set_updated_at ON questions;
CREATE TRIGGER questions_set_updated_at BEFORE UPDATE ON questions
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ===== 20261119180828_tighten_anon_privileges.sql
/*
# Tighten anon privileges (defense in depth)

1. Changes
- Revoke INSERT/UPDATE/DELETE on topics, knowledge_items, questions and
  admin_users from the `anon` role. Anonymous visitors must be read-only.
- RLS policies already block these writes; this removes the underlying
  grants as well so the read-only contract is enforced at both layers.
2. Security
- No policy changes. Public read access to published topics, approved
  questions and admin-managed content stays exactly as before.
*/

REVOKE INSERT, UPDATE, DELETE ON topics FROM anon;
REVOKE INSERT, UPDATE, DELETE ON knowledge_items FROM anon;
REVOKE INSERT, UPDATE, DELETE ON questions FROM anon;
REVOKE INSERT, UPDATE, DELETE ON admin_users FROM anon;

-- ===== 20261119181115_grant_is_admin_to_anon.sql
/*
# Grant execute on is_admin to anon

1. Changes
- GRANT EXECUTE ON FUNCTION is_admin() TO anon (already granted to authenticated).

2. Why
- Topic and knowledge-item SELECT policies call is_admin() for every reader,
  including anonymous visitors. Without EXECUTE, Postgres rejects the whole
  query with 42501 "permission denied for function is_admin", so the public
  home page and student quiz failed to load published topics.
- The function only returns a boolean and reads admin_users, which is itself
  protected by RLS, so granting EXECUTE leaks nothing.
*/

GRANT EXECUTE ON FUNCTION is_admin() TO anon;

-- ===== 20261119181800_create_try_claim_admin_function.sql
/*
# Auto-claim admin role on registration

1. Changes
- New SECURITY DEFINER function `try_claim_admin()`: inserts a row into
  admin_users for the calling user, but ONLY while the table is empty.
  Returns true when the claim succeeded.
- Grants EXECUTE to authenticated; revokes from public/anon.
- This makes the "first registered user becomes admin" rule actually run
  at sign-up time. Previously only a database-level INSERT policy existed
  and nothing called it, so the first user had to be promoted by hand.

2. Security
- The function is idempotent-safe: if any admin already exists, it does
  nothing and returns false. Nobody can claim admin once one exists.
- admin_users remains RLS-protected; the definer function bypasses RLS
  only for this single guarded insert.
*/

CREATE OR REPLACE FUNCTION try_claim_admin() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  claimed boolean;
BEGIN
  INSERT INTO admin_users (user_id)
  SELECT auth.uid()
  WHERE NOT EXISTS (SELECT 1 FROM admin_users)
  ON CONFLICT (user_id) DO NOTHING;
  SELECT EXISTS (SELECT 1 FROM admin_users WHERE admin_users.user_id = auth.uid()) INTO claimed;
  RETURN claimed;
END;
$$;

REVOKE EXECUTE ON FUNCTION try_claim_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION try_claim_admin() TO authenticated;

-- ===== 20261119184041_20261119200000_add_learning_activities_and_topic_description.sql.sql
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

-- ===== 20261120133815_add_explanations_and_source_versioning.sql
/*
# Add question explanations and source versioning

1. Changes to existing tables
- `questions`: add `explanation` (text, default '' — optional explanation shown
  to students after answering a quiz question).
- `learning_activities`: add `source_version` (text, default '' — records which
  version of the topic's source material the activity content was generated
  from, used to mark activities as potentially outdated).

2. Security
- No changes: existing RLS policies and grants continue to apply. New columns
  inherit the table privileges. anon/authenticated SELECT already covers them.

3. Notes
- Additive-only migration: no data is modified or removed.
- `source_version` is filled by the admin app when generating an activity;
  empty value means "never generated" (fully hand-authored).
*/

ALTER TABLE questions ADD COLUMN IF NOT EXISTS explanation text NOT NULL DEFAULT '';
ALTER TABLE learning_activities ADD COLUMN IF NOT EXISTS source_version text NOT NULL DEFAULT '';

-- ===== 20261121112433_allow_admin_read_all_learning_activities.sql
/*
# Let admins read all learning activities, including drafts

1. Changes to existing tables
- `learning_activities`: the public SELECT policy only exposed activities that
  are published, enabled and belong to a published topic. After the admin panel
  inserts a new activity with status 'review', the RETURNING read filtered by
  that same policy returned zero rows, so the panel falsely reported a save
  failure ("Nie udało się utworzyć ćwiczenia") even though the insert succeeded.

2. Security
- Recreate the SELECT policy so admins (is_admin()) can read all activities in
  addition to the existing public rule (published + enabled + published topic).
  Non-admin read access is unchanged: students still see only published,
  enabled activities of published topics.
- No other commands or policies are modified.
*/

DROP POLICY IF EXISTS "public_read_published_activities" ON learning_activities;

CREATE POLICY "public_read_published_activities" ON learning_activities
FOR SELECT TO anon, authenticated
USING (
  is_admin()
  OR (
    EXISTS (
      SELECT 1 FROM topics t
      WHERE t.id = learning_activities.topic_id AND t.is_published
    )
    AND status = 'published'
    AND is_enabled
  )
);

-- ===== 20261230081210_tts_cache_bucket_and_usage_limiter.sql
/*
# Tighten questions policy, add TTS cache bucket and usage limiter

1. Policies
- Replaced the SELECT policy on `public.questions` with `public_read_approved_questions`:
  admins read everything; everyone else only reads approved questions of published topics.
2. Storage
- Created private bucket `tts-cache` (no data change if it already existed).
3. New Tables
- `public.tts_usage`: one row per day (`day` primary key) with a `count` of used TTS slots.
4. Security
- RLS enabled on `tts_usage`; all privileges revoked from anon and authenticated.
- New SECURITY DEFINER function `public.claim_tts_slot(integer)` that increments the daily
  counter up to the given limit; EXECUTE revoked from PUBLIC/anon/authenticated and granted
  to service_role only.
*/

DROP POLICY IF EXISTS "public_read_approved_questions" ON public.questions;
CREATE POLICY "public_read_approved_questions" ON public.questions
FOR SELECT TO anon, authenticated
USING (
  public.is_admin()
  OR (
    status = 'approved'
    AND EXISTS (SELECT 1 FROM public.topics t WHERE t.id = topic_id AND t.is_published)
  )
);
INSERT INTO storage.buckets (id, name, public)
VALUES ('tts-cache', 'tts-cache', false)
ON CONFLICT (id) DO NOTHING;
CREATE TABLE IF NOT EXISTS public.tts_usage (
  day date PRIMARY KEY,
  count integer NOT NULL DEFAULT 0
);
ALTER TABLE public.tts_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tts_usage FROM anon, authenticated;
CREATE OR REPLACE FUNCTION public.claim_tts_slot(p_limit integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO tts_usage AS u (day, count) VALUES (current_date, 1)
  ON CONFLICT (day) DO UPDATE SET count = u.count + 1 WHERE u.count < p_limit;
  RETURN FOUND;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_tts_slot(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_tts_slot(integer) TO service_role;

-- ===== Treści
INSERT INTO public.topics SELECT * FROM jsonb_populate_recordset(NULL::public.topics, $kopia$[{"id":"55a9beba-07fc-410a-99bc-54e6fef2b010","slug":"pory-roku","subject":"przyroda","grade":1,"title":"Pory roku","source_content":"W roku są cztery pory: wiosna, lato, jesień i zima.\nWiosna: kwitną kwiaty, budzą się zwierzęta, robi się cieplej.\nLato: jest gorąco, długo świeci słońce, dojrzewają owoce.\nJesień: liście zmieniają kolor i spadają, zbiera się plony, często pada deszcz.\nZima: jest zimno, pada śnieg, dni są krótkie.","is_published":true,"created_at":"2026-11-19T18:04:41.662286+00:00","updated_at":"2026-11-22T10:55:18.812912+00:00","description":""},{"id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","slug":"bugs-team-1-toys","subject":"jezyk_angielski","grade":1,"title":"Sprawdzian 26.11.","source_content":"Słownictwo: zabawki.\ndinosaur – dinozaur \naction figure- figurka z ruchomymi kończynami  \ndoll- lalka \ntoy horse – konik zabawkowy \nball – piłka \ntrain – pociąg  \nkite – latawiec  \naeroplane- samolot  \nrobot- robot  \nteddy bear – miś  \nwatch –zegarek \nscooter- hulajnoga \nboard game – gra planszowa \nold – stary  \nnew –nowy  \nsoft – miękki \nhard – twardy \nsad – smutny  \nangry – zły  \nscared - wystraszony \n \n \nI – ja  \nwe – my  \n\nZdania: \nI have a ball. (Mam piłkę.) \nMy kite is red. (Mój latawiec jest czerwony.) \nThe train is blue. (Pociąg jest niebieski.)","is_published":true,"created_at":"2026-11-19T18:04:41.662286+00:00","updated_at":"2026-11-22T10:26:45.177684+00:00","description":""}]$kopia$::jsonb);
INSERT INTO public.knowledge_items SELECT * FROM jsonb_populate_recordset(NULL::public.knowledge_items, $kopia$[{"id":"010a8dea-46f1-4d4a-8c49-b3f51d519200","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"ball","back":"piłka","position":0,"created_at":"2026-11-19T18:04:41.662286+00:00"},{"id":"24e428c2-8c98-4319-a261-aa5bc2d5610b","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"sad","back":"smutny","position":10,"created_at":"2026-11-22T10:26:45.396004+00:00"},{"id":"25068dd8-f2ca-4433-9a06-199169a87b6c","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"angry","back":"zły","position":11,"created_at":"2026-11-22T10:26:45.396004+00:00"},{"id":"274d474c-5aa8-4954-8b34-d22d4e2d0bc3","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"board game","back":"gra planszowa","position":6,"created_at":"2026-11-22T10:26:45.396004+00:00"},{"id":"55f95768-c018-480a-9421-78d7494d4772","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"teddy bear","back":"miś pluszowy","position":5,"created_at":"2026-11-19T18:04:41.662286+00:00"},{"id":"5f471cc9-a8f7-4bf7-b07f-5d5ecb17c0e8","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"scared","back":"wystraszony","position":12,"created_at":"2026-11-22T10:26:45.396004+00:00"},{"id":"64adc9ee-b496-4647-b67d-e13d7fe4b894","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"we","back":"my","position":14,"created_at":"2026-11-22T10:26:45.396004+00:00"},{"id":"7c8c49f7-e8ce-48fc-ab7d-654e279109ac","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"train","back":"pociąg","position":4,"created_at":"2026-11-19T18:04:41.662286+00:00"},{"id":"80d9f9aa-0bfb-4824-9ef7-0695af027490","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"hard","back":"twardy","position":9,"created_at":"2026-11-22T10:26:45.396004+00:00"},{"id":"9cfc544a-3935-4dfb-b7c5-9bd2fcaea985","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"I","back":"ja","position":13,"created_at":"2026-11-22T10:26:45.396004+00:00"},{"id":"9de075bf-301b-45f5-90ec-1bfe756696e7","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"dinosaur","back":"dinozaur","position":0,"created_at":"2026-11-22T10:26:45.396004+00:00"},{"id":"a99a16bc-f9f6-4cb0-86f9-26291728b5af","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"kite","back":"latawiec","position":2,"created_at":"2026-11-19T18:04:41.662286+00:00"},{"id":"aaa92b65-2dd1-4457-9afd-59b068c158c6","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"toy horse","back":"konik zabawkowy","position":1,"created_at":"2026-11-22T10:26:45.396004+00:00"},{"id":"c3870f8e-00e6-4f2d-bbc0-6a62fb410fe5","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"old","back":"stary","position":7,"created_at":"2026-11-22T10:26:45.396004+00:00"},{"id":"d5d0448b-0005-40b7-95e1-8da050b806c1","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","front":"soft","back":"miękki","position":8,"created_at":"2026-11-22T10:26:45.396004+00:00"}]$kopia$::jsonb);
INSERT INTO public.questions SELECT * FROM jsonb_populate_recordset(NULL::public.questions, $kopia$[{"id":"03dec043-7590-4424-a546-ad45ba01a0e6","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"scooter","options":null,"correct_answer":"hulajnoga","source_ref":"Słownictwo: zabawki.","status":"approved","position":21,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"08471bcd-4322-4ca1-8b78-1c184aeb2d4f","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"soft","options":null,"correct_answer":"miękki","source_ref":"Słownictwo: zabawki.","status":"approved","position":25,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"0a7aaaeb-33e0-4863-a86b-7ce946c3cdda","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"hard","options":null,"correct_answer":"twardy","source_ref":"Słownictwo: zabawki.","status":"approved","position":26,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"0c4feca3-e7cd-4d3f-b11f-587aed00f87b","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"dinosaur","options":null,"correct_answer":"dinozaur","source_ref":"Słownictwo: zabawki.","status":"approved","position":10,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"0ff4b4fd-fc6a-44cd-96b1-98c064c284aa","topic_id":"55a9beba-07fc-410a-99bc-54e6fef2b010","type":"mcq","prompt":"Jakie są cechy lata?","options":["Jest zimno","Liście zmieniają kolor","Jest gorąco","Dni są krótkie"],"correct_answer":"Jest gorąco","source_ref":"Lato: jest gorąco, długo świeci słońce, dojrzewają owoce.","status":"approved","position":2,"created_at":"2026-11-21T14:19:21.807239+00:00","updated_at":"2026-11-21T14:19:21.807239+00:00","explanation":""},{"id":"10022fb8-7042-4082-81e8-f66744ad55d7","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"mcq","prompt":"Co znaczy „teddy bear”?","options":["miś pluszowy","samochód","samolot","pociąg"],"correct_answer":"miś pluszowy","source_ref":"teddy bear - miś pluszowy","status":"approved","position":3,"created_at":"2026-11-19T18:04:41.662286+00:00","updated_at":"2026-11-19T18:04:41.662286+00:00","explanation":""},{"id":"1eafb80f-c137-4c8c-bd1f-fe0f80c89a09","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"mcq","prompt":"Jakie jest tłumaczenie słowa 'train'?","options":["samolot","latawiec","pociąg","miś pluszowy"],"correct_answer":"pociąg","source_ref":"Słownictwo: zabawki.","status":"approved","position":8,"created_at":"2026-11-19T18:34:05.244398+00:00","updated_at":"2026-11-19T18:34:05.244398+00:00","explanation":""},{"id":"24b4cf0a-1449-4685-bcc7-21017432c30d","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"mcq","prompt":"Jakie jest tłumaczenie słowa 'car'?","options":["pociąg","samochód","robot","piłka"],"correct_answer":"samochód","source_ref":"Słownictwo: zabawki.","status":"approved","position":14,"created_at":"2026-11-20T13:27:05.16819+00:00","updated_at":"2026-11-20T13:27:05.16819+00:00","explanation":""},{"id":"25ab84ef-1106-4a50-8c36-e607f3c92218","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"old","options":null,"correct_answer":"stary","source_ref":"Słownictwo: zabawki.","status":"approved","position":23,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"27e5da07-12f1-452a-8c2c-c35c53ca5f33","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"ball","options":null,"correct_answer":"piłka","source_ref":"Słownictwo: zabawki.","status":"approved","position":14,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"2c01cd8c-1ea4-452a-ba96-e95e64909eba","topic_id":"55a9beba-07fc-410a-99bc-54e6fef2b010","type":"mcq","prompt":"Co się dzieje jesienią?","options":["Dojrzewają owoce","Pada śnieg","Liście zmieniają kolor i spadają","Jest gorąco"],"correct_answer":"Liście zmieniają kolor i spadają","source_ref":"Jesień: liście zmieniają kolor i spadają, zbiera się plony, często pada deszcz.","status":"approved","position":3,"created_at":"2026-11-21T14:21:03.860871+00:00","updated_at":"2026-11-21T14:21:03.860871+00:00","explanation":""},{"id":"38755c40-498a-4425-bd5c-56ef3ba3b442","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"doll","options":null,"correct_answer":"lalka","source_ref":"Słownictwo: zabawki.","status":"approved","position":12,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"3e1688f5-a55e-4591-9738-cbb0ce7b5962","topic_id":"55a9beba-07fc-410a-99bc-54e6fef2b010","type":"mcq","prompt":"Jakie są cechy zimy?","options":["Jest gorąco","Kwitną kwiaty","Pada śnieg","Dni są długie"],"correct_answer":"Pada śnieg","source_ref":"Zima: jest zimno, pada śnieg, dni są krótkie.","status":"approved","position":4,"created_at":"2026-11-21T14:21:03.860871+00:00","updated_at":"2026-11-21T14:21:03.860871+00:00","explanation":""},{"id":"3f31d08c-a344-4c53-8d4f-b12f81188640","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"action figure","options":null,"correct_answer":"figurka z ruchomymi kończynami","source_ref":"Słownictwo: zabawki.","status":"approved","position":11,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"4055fc1c-e914-4d13-8595-c2d69f384cc4","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"mcq","prompt":"Co znaczy „train”?","options":["robot","pociąg","lalka","piłka"],"correct_answer":"pociąg","source_ref":"train - pociąg","status":"approved","position":4,"created_at":"2026-11-19T18:04:41.662286+00:00","updated_at":"2026-11-19T18:04:41.662286+00:00","explanation":""},{"id":"4297a049-b5bb-46c3-a06f-c65310cef379","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"kite","options":null,"correct_answer":"latawiec","source_ref":"Słownictwo: zabawki.","status":"approved","position":16,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"44f57081-192f-4a5c-9da2-abb7da3f5a04","topic_id":"55a9beba-07fc-410a-99bc-54e6fef2b010","type":"mcq","prompt":"Jakie są pory roku?","options":["Wiosna, lato, jesień, zima","Wiosna, lato, deszcz, śnieg","Wiosna, lato, kwiaty, plony","Wiosna, lato, słońce, liście"],"correct_answer":"Wiosna, lato, jesień, zima","source_ref":"W roku są cztery pory: wiosna, lato, jesień i zima.","status":"approved","position":1,"created_at":"2026-11-21T14:21:03.860871+00:00","updated_at":"2026-11-21T14:21:03.860871+00:00","explanation":""},{"id":"4ada471d-3302-48fc-83c1-0fa94db1a127","topic_id":"55a9beba-07fc-410a-99bc-54e6fef2b010","type":"mcq","prompt":"Co się dzieje wiosną?","options":["Liście zmieniają kolor","Jest zimno","Kwitną kwiaty","Pada śnieg"],"correct_answer":"Kwitną kwiaty","source_ref":"Wiosna: kwitną kwiaty, budzą się zwierzęta, robi się cieplej.","status":"approved","position":0,"created_at":"2026-11-21T14:21:03.860871+00:00","updated_at":"2026-11-21T14:21:03.860871+00:00","explanation":""},{"id":"4c153a43-89ea-4700-befa-f5b55a7828b0","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"angry","options":null,"correct_answer":"zły","source_ref":"Słownictwo: zabawki.","status":"approved","position":28,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"550165bf-d30a-4912-9c92-939ed8fc4b3e","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"mcq","prompt":"Jakie zdanie mówi o pociągu?","options":["I have a ball.","My kite is red.","The train is blue.","I have a doll."],"correct_answer":"The train is blue.","source_ref":"Zdania: I have a ball. (Mam piłkę.) My kite is red. (Mój latawiec jest czerwony.) The train is blue. (Pociąg jest niebieski.)","status":"approved","position":12,"created_at":"2026-11-20T13:27:05.16819+00:00","updated_at":"2026-11-20T13:27:05.16819+00:00","explanation":""},{"id":"5bec18a4-315a-4fa0-bf43-87dce13e9b44","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"new","options":null,"correct_answer":"nowy","source_ref":"Słownictwo: zabawki.","status":"approved","position":24,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"64b4b5d9-36ca-4736-8c0f-a17ae1d11d21","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"mcq","prompt":"Co oznacza słowo 'doll'?","options":["samochód","lalka","pociąg","robot"],"correct_answer":"lalka","source_ref":"Słownictwo: zabawki.","status":"approved","position":7,"created_at":"2026-11-19T18:34:05.244398+00:00","updated_at":"2026-11-19T18:34:05.244398+00:00","explanation":""},{"id":"77cae510-3962-44d0-9c56-4a7b4906f9a1","topic_id":"55a9beba-07fc-410a-99bc-54e6fef2b010","type":"mcq","prompt":"Jakie są pory roku?","options":["wiosna, lato, jesień, zima","wiosna, lato, lato, zima","jesień, zima, wiosna, lato","lato, jesień, wiosna, wiosna"],"correct_answer":"wiosna, lato, jesień, zima","source_ref":"W roku są cztery pory: wiosna, lato, jesień i zima.","status":"approved","position":0,"created_at":"2026-11-21T14:19:21.807239+00:00","updated_at":"2026-11-21T14:19:21.807239+00:00","explanation":""},{"id":"813788f1-b26d-4df6-a7cd-883d148c9cd9","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"mcq","prompt":"Co to jest 'teddy bear'?","options":["samochód","miś pluszowy","lalka","latawiec"],"correct_answer":"miś pluszowy","source_ref":"Słownictwo: zabawki.","status":"approved","position":13,"created_at":"2026-11-20T13:27:05.16819+00:00","updated_at":"2026-11-20T13:27:05.16819+00:00","explanation":""},{"id":"88769c66-4f73-4f86-8f3e-4061482b4941","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"sad","options":null,"correct_answer":"smutny","source_ref":"Słownictwo: zabawki.","status":"approved","position":27,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"92038480-3dc6-447a-b839-3e38745324c6","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"mcq","prompt":"Co mam, jeśli powiem 'I have a ball'?","options":["Mam pociąg.","Mam piłkę.","Mam lalę.","Mam latawiec."],"correct_answer":"Mam piłkę.","source_ref":"Zdania: I have a ball. (Mam piłkę.)","status":"approved","position":9,"created_at":"2026-11-19T18:34:05.244398+00:00","updated_at":"2026-11-19T18:34:05.244398+00:00","explanation":""},{"id":"9abd838f-6858-4eec-95de-67ab887cccaf","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"toy horse","options":null,"correct_answer":"konik zabawkowy","source_ref":"Słownictwo: zabawki.","status":"approved","position":13,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"a649c6fb-7ea1-4a2d-ae6c-93e1280e0da1","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"mcq","prompt":"Co oznacza zdanie 'My kite is red.'?","options":["Mój pociąg jest niebieski.","Mój latawiec jest czerwony.","Mam piłkę.","Mam lalkę."],"correct_answer":"Mój latawiec jest czerwony.","source_ref":"Zdania: I have a ball. (Mam piłkę.) My kite is red. (Mój latawiec jest czerwony.) The train is blue. (Pociąg jest niebieski.)","status":"approved","position":15,"created_at":"2026-11-20T13:27:05.16819+00:00","updated_at":"2026-11-20T13:27:05.16819+00:00","explanation":""},{"id":"aab8e6e5-81dd-4b47-816d-88d94e717a0f","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"train","options":null,"correct_answer":"pociąg","source_ref":"Słownictwo: zabawki.","status":"approved","position":15,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"acc0ae1e-ea35-4706-b8f4-68cd9a7881c3","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"mcq","prompt":"Co oznacza słowo 'kite'?","options":["piłka","latawiec","samochód","robot"],"correct_answer":"latawiec","source_ref":"Słownictwo: zabawki.","status":"approved","position":11,"created_at":"2026-11-20T13:27:05.16819+00:00","updated_at":"2026-11-20T13:27:05.16819+00:00","explanation":""},{"id":"afed4748-7342-4d70-8d6a-85ea49007689","topic_id":"55a9beba-07fc-410a-99bc-54e6fef2b010","type":"mcq","prompt":"Co się dzieje latem?","options":["Liście zmieniają kolor","Jest gorąco","Kwitną kwiaty","Dni są krótkie"],"correct_answer":"Jest gorąco","source_ref":"Lato: jest gorąco, długo świeci słońce, dojrzewają owoce.","status":"approved","position":2,"created_at":"2026-11-21T14:21:03.860871+00:00","updated_at":"2026-11-21T14:21:03.860871+00:00","explanation":""},{"id":"b75798a7-8c3a-42e8-87e9-807666bfd730","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"scared","options":null,"correct_answer":"wystraszony","source_ref":"Słownictwo: zabawki.","status":"approved","position":29,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"dd5a7fce-7b75-4b9f-a269-84c359f3875a","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"robot","options":null,"correct_answer":"robot","source_ref":"Słownictwo: zabawki.","status":"approved","position":18,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"df00d722-4871-4259-9fad-8fb65fd2b69c","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"teddy bear","options":null,"correct_answer":"miś","source_ref":"Słownictwo: zabawki.","status":"approved","position":19,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"e37587bd-0790-45cd-8a8a-b96c23f86cf3","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"board game","options":null,"correct_answer":"gra planszowa","source_ref":"Słownictwo: zabawki.","status":"approved","position":22,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"e4c465fa-dff9-4d12-a9d7-803e5db47ec3","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"watch","options":null,"correct_answer":"zegarek","source_ref":"Słownictwo: zabawki.","status":"approved","position":20,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""},{"id":"ebb3e618-654d-45c6-84f5-ef882d55a89c","topic_id":"55a9beba-07fc-410a-99bc-54e6fef2b010","type":"mcq","prompt":"Jakie są cechy zimy?","options":["Jest gorąco","Kwitną kwiaty","Pada śnieg","Dni są długie"],"correct_answer":"Pada śnieg","source_ref":"Zima: jest zimno, pada śnieg, dni są krótkie.","status":"approved","position":4,"created_at":"2026-11-21T14:19:21.807239+00:00","updated_at":"2026-11-21T14:19:21.807239+00:00","explanation":""},{"id":"ee821c6c-23de-4a4f-9b44-e6442966ebea","topic_id":"55a9beba-07fc-410a-99bc-54e6fef2b010","type":"mcq","prompt":"Co się dzieje jesienią?","options":["Kwitną kwiaty","Dojrzewają owoce","Liście zmieniają kolor i spadają","Jest zimno"],"correct_answer":"Liście zmieniają kolor i spadają","source_ref":"Jesień: liście zmieniają kolor i spadają, zbiera się plony, często pada deszcz.","status":"approved","position":3,"created_at":"2026-11-21T14:19:21.807239+00:00","updated_at":"2026-11-21T14:19:21.807239+00:00","explanation":""},{"id":"f66e627d-d720-4fa8-b773-4ec0d1a92d3d","topic_id":"55a9beba-07fc-410a-99bc-54e6fef2b010","type":"mcq","prompt":"Co się dzieje wiosną?","options":["Liście zmieniają kolor","Dojrzewają owoce","Kwitną kwiaty","Pada śnieg"],"correct_answer":"Kwitną kwiaty","source_ref":"Wiosna: kwitną kwiaty, budzą się zwierzęta, robi się cieplej.","status":"approved","position":1,"created_at":"2026-11-21T14:19:21.807239+00:00","updated_at":"2026-11-21T14:19:21.807239+00:00","explanation":""},{"id":"fab3ae89-b6ea-4db1-a18b-049a93b68275","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","type":"flashcard","prompt":"aeroplane","options":null,"correct_answer":"samolot","source_ref":"Słownictwo: zabawki.","status":"approved","position":17,"created_at":"2026-11-22T10:33:51.568338+00:00","updated_at":"2026-11-22T10:33:51.568338+00:00","explanation":""}]$kopia$::jsonb);
INSERT INTO public.learning_activities SELECT * FROM jsonb_populate_recordset(NULL::public.learning_activities, $kopia$[{"id":"2ff5d4a4-fda2-4e57-a901-0d7f023388e0","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","activity_type":"quiz","title":"Quiz – sprawdź się","content":{"mode":"questions"},"is_enabled":true,"status":"published","created_at":"2026-11-19T18:40:42.698541+00:00","updated_at":"2026-11-19T18:40:42.698541+00:00","source_version":""},{"id":"9ffa6c92-ebaa-40e4-843f-183f52e15d58","topic_id":"785dfc8f-665f-44a3-b70b-bdb9b8d51062","activity_type":"true_false","title":"Prawda / fałsz","content":{"statements":[{"text":"ball – piłka","is_true":true},{"text":"doll – lalka","is_true":true},{"text":"kite – latawiec","is_true":true},{"text":"robot – robot","is_true":true},{"text":"train – pociąg","is_true":true},{"text":"teddy bear – miś pluszowy","is_true":true},{"text":"car – samochód","is_true":true},{"text":"plane – samolot","is_true":true},{"text":"ball – lalka","is_true":false},{"text":"kite – robot","is_true":false},{"text":"train – miś pluszowy","is_true":false},{"text":"car – samolot","is_true":false}]},"is_enabled":true,"status":"published","created_at":"2026-11-21T12:31:28.052265+00:00","updated_at":"2026-11-21T12:31:32.906+00:00","source_version":""}]$kopia$::jsonb);

-- ===== Historia migracji, żeby narzędzia Supabase nie uruchamiały ich ponownie
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version text NOT NULL PRIMARY KEY);
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS statements text[];
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS name text;
INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES
  ('20261119180440', 'create_strefa_nauki_schema'),
  ('20261119180828', 'tighten_anon_privileges'),
  ('20261119181115', 'grant_is_admin_to_anon'),
  ('20261119181800', 'create_try_claim_admin_function'),
  ('20261119184041', '20261119200000_add_learning_activities_and_topic_description.sql'),
  ('20261120133815', 'add_explanations_and_source_versioning'),
  ('20261121112433', 'allow_admin_read_all_learning_activities'),
  ('20261230081210', 'tts_cache_bucket_and_usage_limiter');

COMMIT;

-- Oczekiwany wynik: 2, 15, 40, 2
SELECT
  (SELECT count(*) FROM public.topics) AS topics,
  (SELECT count(*) FROM public.knowledge_items) AS knowledge_items,
  (SELECT count(*) FROM public.questions) AS questions,
  (SELECT count(*) FROM public.learning_activities) AS learning_activities;
