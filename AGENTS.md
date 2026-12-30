# Architecture
- Use TanStack Start file routes with shared portal screens under src/components/portal, so agency, creator and brand views remain consistent.
- Supabase owns persistence, with schema changes in supabase/migrations; business-table RLS allows team-only direct access, with scoped SECURITY DEFINER functions for portal users.
- Auth uses Supabase Auth without extra profiles; protected screens live under _authenticated and scoped RPCs enforce portal access.
