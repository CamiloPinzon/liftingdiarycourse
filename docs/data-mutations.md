# Data Mutation Standards

A mutation is any create, update or delete. This doc pairs with `docs/fetching-data.md` (reads) and `docs/auth.md` (identity).

## The Rules

1. **Database writes live only in helper functions inside `src/data/`.** Helpers wrap Drizzle ORM calls. Nothing else in the app imports `db` or the schema to write data.
2. **Helpers use Drizzle ORM only. Raw SQL is NOT permitted.**
3. **All mutations are triggered through Server Actions, and Server Actions live only in files named `actions.ts`.**
4. **Every Server Action is fully typed.** Parameters are a typed object and the return type is declared explicitly.
5. **Server Actions do NOT take `FormData`.** No parameter may be typed `FormData`, and actions must not be passed straight to `<form action={...}>`.
6. **Every Server Action validates all of its parameters with Zod** before doing anything else with them.
7. **A user can only mutate their own data.** Ownership comes from Clerk's `auth()`, never from input (see `docs/auth.md`).

## What Is NOT Permitted

- Calling `db.insert`, `db.update`, `db.delete` or `db.transaction` outside `src/data/`.
- Raw SQL (`` sql`...` ``, `db.execute(...)`, the `@neondatabase/serverless` client, string-built queries).
- Server Actions defined inline in components (`"use server"` inside a function body) or in any file other than `actions.ts`.
- Route Handlers (`route.ts`) used for mutations.
- Server Action parameters of type `FormData`, `any`, `unknown` without parsing, or loose `Record<string, string>`.
- Using parameters before Zod has parsed them, or using `schema.parse` result types that differ from the declared input type.
- Accepting a `userId` (or any owner field) as an action or helper parameter.
- Mutating from Client Components with `fetch` or any approach other than calling a Server Action.

## Where Things Go

```
src/
  data/
    workouts.ts            # getWorkouts() ... and createWorkout(), updateWorkout(), deleteWorkout()
  app/
    dashboard/
      actions.ts           # "use server": typed, Zod-validated actions for this route
      page.tsx             # Server Component
      new-workout-form.tsx # route-local "use client" file that calls the actions
```

- `actions.ts` sits next to the route that uses it. If several routes need the same action, they import it from the one `actions.ts` that owns it. Don't copy it.
- `actions.ts` starts with `"use server";` at the top of the file, so every export is a Server Action. Export only async action functions from it (no schemas, constants or types that need to be shared; put shared types in the data helper file).
- Mutation helpers go in the same domain file as the read helpers (`src/data/workouts.ts`), which already starts with `import "server-only";`.

## 1. Data Helpers (`src/data/`)

Helpers do the database work. They resolve the user themselves, set ownership from `auth()`, and scope every update or delete to the owner.

```ts
// src/data/workouts.ts
import "server-only";

import { auth } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { workouts } from "@/db/schema";

async function requireUserId() {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  return userId;
}

export type NewWorkout = {
  name: string | null;
  startedAt: Date;
  notes: string | null;
};

export async function createWorkout(input: NewWorkout) {
  const userId = await requireUserId();
  const [workout] = await db
    .insert(workouts)
    .values({ ...input, userId }) // owner comes from auth(), never from input
    .returning();
  return workout;
}

export async function updateWorkout(id: string, input: Partial<NewWorkout>) {
  const userId = await requireUserId();
  const [workout] = await db
    .update(workouts)
    .set(input)
    // Filter by BOTH id and owner, or a user could edit someone else's row by guessing an id.
    .where(and(eq(workouts.id, id), eq(workouts.userId, userId)))
    .returning();
  return workout ?? null;
}

export async function deleteWorkout(id: string) {
  const userId = await requireUserId();
  const deleted = await db
    .delete(workouts)
    .where(and(eq(workouts.id, id), eq(workouts.userId, userId)))
    .returning({ id: workouts.id });
  return deleted.length > 0;
}
```

- Use `.returning()` so callers can tell whether a row actually matched (no match = not found or not owned).
- **Child tables** (`workout_exercises`, `sets`) have no owner column. Before writing to them, the helper must confirm the parent workout belongs to the user (select it with `and(eq(workouts.id, workoutId), eq(workouts.userId, userId))`) inside the same `db.transaction(...)`.
- Multi-step writes that must succeed or fail together use `db.transaction(async (tx) => { ... })`, with every query inside using `tx`.
- Helpers take already-validated, correctly typed values (`Date`, not date strings). Validation is the action's job.

## 2. Server Actions (`actions.ts`)

Each action follows the same order: **validate → authenticate → call helper → revalidate → return a typed result.**

```ts
// src/app/dashboard/actions.ts
"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createWorkout, deleteWorkout } from "@/data/workouts";

type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const createWorkoutSchema = z.object({
  name: z.string().trim().max(100).nullable(),
  startedAt: z.coerce.date(),
  notes: z.string().trim().max(2000).nullable(),
});

export async function createWorkoutAction(
  input: z.input<typeof createWorkoutSchema>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createWorkoutSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Invalid input",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Unauthorized" };

  const workout = await createWorkout(parsed.data);
  revalidatePath("/dashboard");
  return { ok: true, data: { id: workout.id } };
}

const deleteWorkoutSchema = z.object({ id: z.uuid() });

export async function deleteWorkoutAction(
  input: z.input<typeof deleteWorkoutSchema>,
): Promise<ActionResult> {
  const parsed = deleteWorkoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Unauthorized" };

  const deleted = await deleteWorkout(parsed.data.id);
  if (!deleted) return { ok: false, error: "Workout not found" };

  revalidatePath("/dashboard");
  return { ok: true, data: undefined };
}
```

### Typing

- Every action takes **one parameter: a plain object** typed from its schema with `z.input<typeof schema>`. Even a single id goes in an object (`{ id }`), so actions can grow without breaking callers.
- Every action declares its return type, using the shared `ActionResult` discriminated union. Callers check `result.ok`.
- No `any`, no `FormData`, no untyped `Record` parameters.

### Validation with Zod

- **Validate everything, every time.** TypeScript types are erased at runtime, and Server Actions are public POST endpoints that anyone can call with any payload. The Zod schema is the only real check.
- Use `safeParse` and return a failed `ActionResult` instead of throwing for bad input, so the form can show field errors.
- Only `parsed.data` is passed on. Never pass the raw `input` to a helper.
- Constrain values tightly: `z.uuid()` for ids, `.trim().max(n)` for text, `.int().positive()` for reps, `.nonnegative()` for weights, `z.enum(["kg", "lb"])` to match the `weight_unit` enum, `z.coerce.date()` for dates sent as strings.
- Schemas are declared in the same `actions.ts` file, next to the action that uses them, and are not exported.
- Zod is used as a dependency. Make sure it is listed in `package.json` (`npm install zod`) rather than relying on it being installed transitively.

### After the mutation

- Call `revalidatePath(...)` for every route that shows the changed data, so Server Components re-fetch.
- To send the user elsewhere after success, call `redirect(...)` from `next/navigation` **after** revalidating, and outside any `try/catch` (it works by throwing).
- Don't return whole database rows to the client. Return only what the UI needs (usually an id).

### Errors

- Expected failures (invalid input, not found, not owned) return `{ ok: false, error }`.
- Unexpected errors (database down) may throw; `error.tsx` handles them. Never put database error messages or stack traces in the returned `error` string.

## 3. Calling Actions from the UI

Because actions don't take `FormData`, forms collect their values in state (shadcn `Form` / `Field` components, per `docs/ui.md`) and call the action with a typed object from a route-local `"use client"` file:

```tsx
"use client";

import { useTransition } from "react";
import { createWorkoutAction } from "./actions";

// inside the component
const [isPending, startTransition] = useTransition();

function onSubmit(values: { name: string; startedAt: Date; notes: string }) {
  startTransition(async () => {
    const result = await createWorkoutAction({
      name: values.name || null,
      startedAt: values.startedAt,
      notes: values.notes || null,
    });
    if (!result.ok) {
      // show result.error / result.fieldErrors with the form's message components
    }
  });
}
```

- Use `useTransition` (or `useActionState` with a typed state) to show pending UI, e.g. disabling the submit `Button` while `isPending`.
- Client-side validation is optional and only for user experience. The action's Zod check is still required.

## Checklist Before Committing Mutation Changes

1. Does every database write go through a helper in `src/data/` using Drizzle (no raw SQL)?
2. Is every Server Action in a file named `actions.ts` with `"use server";` at the top?
3. Does every action take one typed object parameter (no `FormData`) and declare its return type?
4. Does every action validate its input with Zod `safeParse` and pass only `parsed.data` on?
5. Does every action check `auth()`, and does every helper set and filter by the owner from `auth()`?
6. Are updates and deletes filtered by both the record id and the owner?
7. Are the affected routes revalidated after a successful mutation?
