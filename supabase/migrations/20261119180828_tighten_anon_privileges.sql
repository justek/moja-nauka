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
