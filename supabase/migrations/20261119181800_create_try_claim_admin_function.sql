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
