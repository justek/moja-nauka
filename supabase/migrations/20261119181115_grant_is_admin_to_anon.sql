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
