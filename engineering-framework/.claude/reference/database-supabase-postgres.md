# Supabase / PostgreSQL standards
_Applies to: `repos/*/supabase`, any `*.sql`_
- Schema changes only through versioned migrations (`supabase migration new`). Never edit a merged migration.
- Migrations stay backward compatible with the previous app release (expand → migrate → contract).
- Every table: RLS enabled, explicit policies (no `using (true)` on user data), primary key, `created_at`, `updated_at`.
- Tables and columns `snake_case`, tables plural. Foreign keys indexed; justify any other new index in the PR.
- Parameterised queries only. Never build SQL by string concatenation.
- The service-role key is server-side only; it never appears in `apps/web` client code, logs or commits.
- Local only: `supabase start`, `supabase db reset`. Never `supabase link`, `db push` or any command targeting a hosted project from a Claude session.
- Seed and test data is dummy data. Never copy production data.
