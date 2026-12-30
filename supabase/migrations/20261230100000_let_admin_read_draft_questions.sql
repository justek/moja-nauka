/*
# Let admins read questions of unpublished topics

1. Problem
- "public_read_approved_questions" required the topic to be published even for
  administrators, so exercises added to a draft topic disappeared from the
  admin panel and could not be edited, approved or deleted.
2. Change
- Administrators can read every question. Everyone else still sees only
  approved questions of published topics. No data is modified.
*/
DROP POLICY IF EXISTS "public_read_approved_questions" ON questions;
CREATE POLICY "public_read_approved_questions" ON questions
FOR SELECT TO anon, authenticated
USING (
  is_admin()
  OR (
    status = 'approved'
    AND EXISTS (SELECT 1 FROM topics t WHERE t.id = topic_id AND t.is_published)
  )
);
