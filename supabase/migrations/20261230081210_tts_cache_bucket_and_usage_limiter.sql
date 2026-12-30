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