/*
# New exercise type: sorting into baskets

1. Changes
- `learning_activities.activity_type` also accepts 'sorting'. Content:
  {"groups": ["Płazy", "Gady"], "items": [{"text": "żaba", "group": 0, "hint": "…"}]}
2. Security
- No data, policy or privilege changes; the existing rules cover the new type.
*/
ALTER TABLE learning_activities DROP CONSTRAINT IF EXISTS learning_activities_activity_type_check;
ALTER TABLE learning_activities ADD CONSTRAINT learning_activities_activity_type_check
  CHECK (activity_type IN ('flashcards','sorting','quiz','matching','true_false','word_building'));
