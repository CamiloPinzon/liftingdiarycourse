# Routing Standards

## Overview

Routing uses the Next.js 16 **App Router** under `src/app/`. Every route is a folder; its `page.tsx` makes it reachable. Route protection runs in **`src/proxy.ts`** with Clerk's `clerkMiddleware()`.

> **Middleware is called Proxy in Next.js 16.** The file is `src/proxy.ts`, not `middleware.ts` (see `node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md`). Whenever these docs or a request mention "middleware", that means `src/proxy.ts`.

Current route tree:

```
src/app/
  layout.tsx                         # root layout: <ClerkProvider> + header
  page.tsx                           # /   public landing, the only public page
  dashboard/
    page.tsx                         # /dashboard
    date-picker.tsx                  # route-local client component
    workout/
      new/
        page.tsx                     # /dashboard/workout/new
        actions.ts, new-workout-form.tsx
      [workoutId]/
        page.tsx                     # /dashboard/workout/:workoutId
        actions.ts, edit-workout-form.tsx
```

Related docs: `docs/auth.md` (how Clerk resolves the user), `docs/data-mutations.md` (Server Actions), `docs/fetching-data.md`.

## Standards

### 1. All app routes live under `/dashboard`

**Rule:** Add every new app page as a folder under `src/app/dashboard/`. The only route outside it is the public landing page `/` (`src/app/page.tsx`).

**Why:** A single prefix means one matcher in `src/proxy.ts` protects the whole app, so a new page can't be left public by mistake.

```
src/app/dashboard/workout/new/page.tsx        →  /dashboard/workout/new
src/app/dashboard/workout/[workoutId]/page.tsx →  /dashboard/workout/:workoutId
```

**Counterexample:**

```
src/app/workouts/new/page.tsx   // ✗ /workouts/new is outside /dashboard and not protected
```

Group pages by resource below `/dashboard` (`/dashboard/workout/...`), using a singular resource name and `new` for the create page, as the existing workout routes do.

### 2. `/dashboard` and everything below it is protected in `src/proxy.ts`

**Rule:** Route protection is done in the proxy (Next.js middleware): `/dashboard(.*)` is listed in `createRouteMatcher` and guarded with `auth.protect()`. Don't change this matcher or add per-route entries for pages under `/dashboard`; they are already covered.

**Why:** The proxy runs before any page renders, so signed-out users never reach a dashboard route.

```ts
// src/proxy.ts
const isProtectedRoute = createRouteMatcher(["/dashboard(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (isProtectedRoute(req)) await auth.protect();
});
```

- Keep the `config.matcher` that ships with Clerk (it skips `_next` and static files and always runs for `/api` and `/trpc`).
- Do not create `src/middleware.ts`; it is the pre-16 name.
- The proxy is the first layer only. Pages, data helpers and Server Actions still call `await auth()` (see `docs/auth.md` §3–4).

### 3. Every dashboard page also checks the user and redirects to `/`

**Rule:** In each page under `/dashboard`, the async component that reads request data starts with `await auth()` and calls `redirect("/")` when there is no user.

**Why:** It is the second protection layer, in case the matcher is ever changed or a page is reached in a way the proxy doesn't cover.

```tsx
// src/app/dashboard/workout/new/page.tsx
async function NewWorkoutFormWithDefaults() {
  const { userId } = await auth();
  if (!userId) redirect("/");
  // ...
}
```

The reverse applies to the public landing page: `src/app/page.tsx` sends signed-in users to the app with `if (userId) redirect("/dashboard")`.

### 4. Request data (`params`, `searchParams`, `cookies`, `auth`) is read inside `<Suspense>`

**Rule:** The default-exported page renders the static shell and passes `params` / `searchParams` (still as Promises) to an async child wrapped in `<Suspense>`. Only that child awaits them.

**Why:** `cacheComponents` and `partialPrefetching` are on in `next.config.ts`, so runtime data must be read inside a Suspense boundary for the shell to be prerendered.

```tsx
// src/app/dashboard/workout/[workoutId]/page.tsx
export default function EditWorkoutPage({ params }: PageProps<"/dashboard/workout/[workoutId]">) {
  return (
    <main>
      {/* params is runtime data under Cache Components, so read it inside Suspense. */}
      <Suspense fallback={<p className="text-muted-foreground text-sm">Loading…</p>}>
        <EditWorkoutContent params={params} />
      </Suspense>
    </main>
  );
}
```

**Counterexample:**

```tsx
export default async function EditWorkoutPage({ params }) {
  const { workoutId } = await params; // ✗ awaited outside Suspense
}
```

When a page uses `Date.now()` for "today" or "now", call `await io()` (from `next/cache`) after reading cookies and params, as `src/app/dashboard/page.tsx` and `workout/new/page.tsx` do.

### 5. Dynamic segments: camelCase, typed with `PageProps`, validated before use

**Rule:** Name dynamic folders `[resourceId]` in camelCase (`[workoutId]`). Type props with the generated `PageProps<"/route/[param]">` helper. Validate the param with Zod and call `notFound()` if it is invalid or the record isn't found.

**Why:** A malformed id would make Postgres throw on the uuid cast (a 500). Returning a 404 also makes "bad id" look the same as "someone else's workout".

```tsx
// src/app/dashboard/workout/[workoutId]/page.tsx
const { workoutId } = await params;
if (!z.uuid().safeParse(workoutId).success) notFound();

const workout = await getWorkoutById(workoutId);
if (!workout) notFound();
```

Layouts use the matching `LayoutProps<"/route">` helper (`src/app/layout.tsx`).

### 6. Search params are untrusted and parsed with a fallback

**Rule:** Read query state (such as `?date=`) from `searchParams`, check its format, and fall back to a default instead of erroring.

**Why:** URLs are user-editable, and a shared or stale link should still render.

```ts
// src/app/dashboard/page.tsx
function parseDay(raw: string | string[] | undefined, timeZone: string): string {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && isValid(parseISO(v))) return v;
  return format(new TZDate(Date.now(), timeZone), "yyyy-MM-dd");
}
```

### 7. Navigation uses `next/link` and `useRouter`, with absolute `/dashboard` paths

**Rule:** Use `<Link>` for navigation links, rendered through the shadcn `Button` with `nativeButton={false} render={<Link href=… />}`. Use `useRouter().push()` only in Client Components after an event (a form submit, a date pick). Always write absolute paths starting with `/dashboard`.

**Why:** `<Link>` gives prefetching and client navigation. Absolute paths keep every link inside the protected prefix.

```tsx
// src/app/dashboard/page.tsx
<Button nativeButton={false} render={<Link href="/dashboard/workout/new" />}>
  <PlusIcon />
  New workout
</Button>
```

```ts
// src/app/dashboard/date-picker.tsx
router.push(`/dashboard?date=${format(d, "yyyy-MM-dd")}`);
```

Server-side redirects use `redirect()` from `next/navigation` (signed-in/out checks, §3).

### 8. Route-specific files are colocated in the route folder

**Rule:** Put a route's Server Actions (`actions.ts`) and its Client Components (kebab-case, e.g. `edit-workout-form.tsx`, `date-picker.tsx`) next to its `page.tsx`.

**Why:** Only `page.tsx` makes a folder routable, so colocated files stay private to that route and easy to find.

```
src/app/dashboard/workout/[workoutId]/
  page.tsx
  actions.ts
  edit-workout-form.tsx
```

Shared UI belongs in `src/components/ui/` (shadcn only, see `docs/ui.md`); shared data access in `src/data/`.

### 9. After a mutation, revalidate the affected routes, then navigate

**Rule:** A Server Action calls `revalidatePath()` for every route that shows the changed data. The Client Component then navigates with `router.push()` when the action returns `ok: true`.

**Why:** Revalidation makes the destination page render fresh data instead of a cached copy.

```ts
// src/app/dashboard/workout/[workoutId]/actions.ts
revalidatePath("/dashboard");
revalidatePath(`/dashboard/workout/${id}`);
return { ok: true, data: { id: workout.id } };
```

```ts
// src/app/dashboard/workout/[workoutId]/edit-workout-form.tsx
router.push(`/dashboard?date=${format(startedAt, "yyyy-MM-dd")}`);
```

## Checklist

- [ ] Is every new page under `src/app/dashboard/` (the only exception being `/`)?
- [ ] Is `src/proxy.ts` still guarding `/dashboard(.*)` with `auth.protect()`, and is there no `middleware.ts`?
- [ ] Does the page `await auth()` and `redirect("/")` when signed out?
- [ ] Are `params`, `searchParams` and cookies only awaited inside a `<Suspense>` child?
- [ ] Is a dynamic segment camelCase, typed with `PageProps<"/…">`, Zod-validated, and does it `notFound()` on bad or missing records?
- [ ] Do search params fall back to a default instead of throwing?
- [ ] Do links use `<Link>` (via `Button render`) with absolute `/dashboard…` paths?
- [ ] Are the route's `actions.ts` and client components colocated with its `page.tsx`?
- [ ] Does each mutation `revalidatePath()` every route that shows the changed data?

## Open questions

1. **No `dashboard/layout.tsx`.** Each of the three dashboard pages repeats the `auth()` + `redirect("/")` check. *Recommendation:* keep the per-page check for now. A layout-level check would not re-run on client navigation between sibling pages, and data helpers check `auth()` anyway, so moving it to a layout adds little.
2. **Duplicated `parseTimeZone()`** exists in all three dashboard pages (cookie parsing, not strictly routing). *Recommendation:* move it to `src/lib/time-zone.ts`, next to `TZ_COOKIE`.
3. **Two signed-out behaviours.** The proxy's `auth.protect()` sends visitors to Clerk sign-in, while the page check sends them to `/`. In practice the proxy runs first, so the page redirect only fires if the matcher is bypassed. *Recommendation:* keep it as is, or pass a sign-in URL to `auth.protect()` if the redirect target should be `/` everywhere.
