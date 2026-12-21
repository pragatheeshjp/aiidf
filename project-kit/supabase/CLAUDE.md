# supabase (database)

- Schema changes only via `supabase migration new <name>`; never edit a migration that has been merged.
- Every table: RLS enabled, explicit policies, primary key, `created_at`/`updated_at`.
- Local only: use `supabase start`, `supabase db reset`. Never run `supabase link`, `db push` or anything targeting a remote project from a Claude session.
- Seed data in `supabase/seed.sql` is dummy data only.
- Detailed rules load automatically from the workspace `.claude/rules/database.md`.
