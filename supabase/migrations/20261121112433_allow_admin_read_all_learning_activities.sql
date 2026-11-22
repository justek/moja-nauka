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
