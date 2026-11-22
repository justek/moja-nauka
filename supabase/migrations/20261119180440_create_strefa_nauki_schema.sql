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

-- Seed demo data
INSERT INTO topics (slug, subject, grade, title, source_content, is_published) VALUES
  ('bugs-team-1-toys', 'jezyk_angielski', 1,
   'Bugs Team 1 – Toys',
   E'Słownictwo: zabawki.\nball - piłka\ndoll - lalka\nkite - latawiec\nrobot - robot\ntrain - pociąg\nteddy bear - miś pluszowy\ncar - samochód\nplane - samolot\n\nZdania: I have a ball. (Mam piłkę.) My kite is red. (Mój latawiec jest czerwony.) The train is blue. (Pociąg jest niebieski.)',
   true),
  ('dodawanie-do-20', 'matematyka', 1,
   'Dodawanie w zakresie do 20',
   E'Dodawanie to łączenie liczb. Wynik dodawania nazywamy sumą.\n2 + 3 = 5\n7 + 4 = 11\n9 + 8 = 17\n10 + 6 = 16\nKolejność dodawania nie ma znaczenia: 3 + 5 = 5 + 3.\nAby dodać z przekroczeniem progu 10, można dopełnić do 10: 8 + 5 = 8 + 2 + 3 = 10 + 3 = 13.',
   false),
  ('litery-i-sylaby', 'jezyk_polski', 1,
   'Litery i sylaby',
   E'Wyrazy dzielimy na sylaby. Sylabę najłatwiej wyczuć, klaskając podczas wymawiania wyrazu.\nma-ma (2 sylaby), ko-tek (2), o-kien-ko (3), sa-mo-chód (3), ry-ba (2)\nSamogłoski: a, e, i, o, u, y. Każda sylaba zawiera jedną samogłoskę.',
   false),
  ('pory-roku', 'przyroda', 1,
   'Pory roku',
   E'W roku są cztery pory: wiosna, lato, jesień i zima.\nWiosna: kwitną kwiaty, budzą się zwierzęta, robi się cieplej.\nLato: jest gorąco, długo świeci słońce, dojrzewają owoce.\nJesień: liście zmieniają kolor i spadają, zbiera się plony, często pada deszcz.\nZima: jest zimno, pada śnieg, dni są krótkie.',
   false)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO knowledge_items (topic_id, front, back, position)
SELECT t.id, v.front, v.back, v.pos
FROM topics t,
     (VALUES ('ball','piłka',0),('doll','lalka',1),('kite','latawiec',2),
             ('robot','robot',3),('train','pociąg',4),('teddy bear','miś pluszowy',5)) AS v(front, back, pos)
WHERE t.slug = 'bugs-team-1-toys'
  AND NOT EXISTS (SELECT 1 FROM knowledge_items ki WHERE ki.topic_id = t.id);

INSERT INTO questions (topic_id, type, prompt, options, correct_answer, source_ref, status, position)
SELECT t.id, v.type, v.prompt, v.options::jsonb, v.correct, v.ref, 'approved', v.pos
FROM topics t,
     (VALUES
       ('flashcard','ball', NULL, 'piłka', 'ball - piłka', 0),
       ('flashcard','doll', NULL, 'lalka', 'doll - lalka', 1),
       ('flashcard','kite', NULL, 'latawiec', 'kite - latawiec', 2),
       ('mcq','Co znaczy „teddy bear”?','["miś pluszowy","samochód","samolot","pociąg"]','miś pluszowy','teddy bear - miś pluszowy', 3),
       ('mcq','Co znaczy „train”?','["robot","pociąg","lalka","piłka"]','pociąg','train - pociąg', 4)
     ) AS v(type, prompt, options, correct, ref, pos)
WHERE t.slug = 'bugs-team-1-toys'
  AND NOT EXISTS (SELECT 1 FROM questions q WHERE q.topic_id = t.id);
