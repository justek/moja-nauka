/*
# Speech recordings: storage cache and daily limit

1. Why
- The `speak-english` function is open to students (no accounts), and every
  call used to buy a new recording from the AI provider.
2. New objects
- Private storage bucket `tts-cache`: finished recordings, reused forever.
- Table `tts_usage`: number of new recordings per day.
- Function `claim_tts_slot(p_limit)`: atomically counts one new recording and
  returns false once the daily limit is reached.
3. Security
- RLS is on with no policies and all grants are revoked, so only the server
  function (service_role) can use these objects.
4. Deployment order
- Apply this migration BEFORE deploying the new `speak-english` function.
*/
INSERT INTO storage.buckets (id, name, public)
VALUES ('tts-cache', 'tts-cache', false)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS tts_usage (
  day date PRIMARY KEY,
  count integer NOT NULL DEFAULT 0
);
ALTER TABLE tts_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tts_usage FROM anon, authenticated;

CREATE OR REPLACE FUNCTION claim_tts_slot(p_limit integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO tts_usage AS u (day, count) VALUES (current_date, 1)
  ON CONFLICT (day) DO UPDATE SET count = u.count + 1 WHERE u.count < p_limit;
  RETURN FOUND;
END;
$$;
REVOKE EXECUTE ON FUNCTION claim_tts_slot(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION claim_tts_slot(integer) TO service_role;
