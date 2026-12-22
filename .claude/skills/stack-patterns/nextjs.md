# Next.js (App Router) patterns

## Server-first data
- Pages and layouts are server components; fetch on the server, pass plain props down. Mark `"use client"` only on the leaf that needs state or events.
- Secrets and the Supabase service-role key are used only in server code. Put `import "server-only";` at the top of server modules that touch them, so an accidental client import fails the build.

## Server action with validation and authorisation
```ts
// app/projects/actions.ts
"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const CreateProject = z.object({ name: z.string().trim().min(1).max(100) }).strict();

export type ActionResult = { ok: true } | { ok: false; fieldErrors?: Record<string, string[]>; message?: string };

export async function createProject(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = CreateProject.safeParse({ name: formData.get("name") });
  if (!parsed.success) return { ok: false, fieldErrors: parsed.error.flatten().fieldErrors };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();       // verified with the auth server
  if (!user) return { ok: false, message: "Please sign in." };

  const { error } = await supabase.from("projects").insert({ name: parsed.data.name, owner_id: user.id });
  if (error) return { ok: false, message: "Could not create the project." };  // log details server-side, not here
  revalidatePath("/projects");
  return { ok: true };
}
```
- In the form: `useActionState(createProject, null)`; show `fieldErrors` next to fields and disable the submit button while pending.
- Authorisation is also enforced by RLS; the check in the action gives a clear message, RLS is the guarantee.

## Supabase clients (`@supabase/ssr`)
- `lib/supabase/server.ts`: `createServerClient(url, anonKey, { cookies: { getAll, setAll } })` using `cookies()` from `next/headers`. Use in server components, actions and route handlers.
- `lib/supabase/client.ts`: `createBrowserClient(url, anonKey)` for client components; anon key only.
- `middleware.ts` refreshes the session on each request. Use `getUser()` (not `getSession()`) for any decision about access.

## Every screen
- `loading.tsx` and `error.tsx` next to `page.tsx`; an explicit empty state; `notFound()` for missing records.
- Only `NEXT_PUBLIC_*` variables reach the browser; validate them at build with zod like the server config.
