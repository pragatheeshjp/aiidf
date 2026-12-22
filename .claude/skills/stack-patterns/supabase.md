# Supabase / PostgreSQL patterns

## Migration with RLS from the start
```sql
-- supabase/migrations/<timestamp>_create_projects.sql  (created with: supabase migration new create_projects)
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_owner_id_idx on public.projects (owner_id);
alter table public.projects enable row level security;

create policy "owners read their projects" on public.projects
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "owners create their projects" on public.projects
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "owners update their projects" on public.projects
  for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
-- no delete policy: deleting is not allowed for users
```
- `(select auth.uid())` instead of `auth.uid()` lets Postgres evaluate it once per query.
- Every policy names its role (`to authenticated`); no `using (true)` on user data.
- `updated_at`: one shared trigger function, attached to each table.

## Typed client
- After a migration: `supabase gen types typescript --local > packages/shared/src/database.types.ts`, committed with the migration; clients are created as `createClient<Database>(...)`.

## Seed and reset
- `supabase/seed.sql` holds dummy data only (fixed UUIDs so tests can refer to them). `supabase db reset` must apply all migrations and the seed cleanly before review.

## Changing a table safely (expand, migrate, contract)
1. Add the new column or table (nullable or with a default); deploy code that writes both.
2. Backfill in a separate migration; switch reads.
3. Remove the old shape in a later release, after nothing uses it. Each step is its own migration and its own PR.

## Server-side admin access
- The service-role key bypasses RLS: use it only in `apps/api` or server-only code for operations that must, and re-check authorisation in the service. Never in `apps/web` client code.
