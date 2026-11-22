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
