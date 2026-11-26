# Authentication Standards

This app uses **[Clerk](https://clerk.com) (`@clerk/nextjs` v7)** for authentication. Clerk is the only source of truth for who the user is.

## The Rules

1. **Clerk is the only authentication provider.** Do not add NextAuth/Auth.js, Better Auth, Neon Auth, Supabase Auth, custom JWT/session cookies, or hand-rolled password handling.
2. **Identity comes from Clerk on the server, never from the client.** The current user's id is read with `auth()` from `@clerk/nextjs/server`. Never trust a `userId` sent in form data, search params, route params, headers or props.
3. **Protection happens in layers.** `src/proxy.ts` guards routes, pages check `auth()` before rendering, and every data helper and Server Action checks `auth()` again. Passing one layer does not let you skip the next.
4. **A user can only access their own data.** Every query and mutation is scoped to the Clerk `userId` (see `docs/fetching-data.md`).
5. **Use Clerk's prebuilt components for auth UI.** Sign-in, sign-up and the user menu use Clerk components, not custom forms.

## What Is NOT Permitted

- Any auth library or custom session mechanism other than Clerk.
- Reading the user id on the client and passing it to the server (e.g. `useAuth().userId` sent to a Server Action).
- Functions in `src/data/` or Server Actions that accept a `userId` parameter.
- Building custom sign-in / sign-up forms, or your own user-avatar dropdown.
- Using the deprecated `<SignedIn>` / `<SignedOut>` components. Use `<Show when="signed-in">` / `<Show when="signed-out">`.
- Creating `middleware.ts`. In Next.js 16 the file is `src/proxy.ts` (see `node_modules/next/dist/docs/` before changing it).
- Committing Clerk keys or putting `CLERK_SECRET_KEY` behind a `NEXT_PUBLIC_` prefix.
- Storing user profile data (name, email, avatar) in the database. Read it from Clerk when needed. The database stores only the Clerk `userId`.

## Environment Variables

| Variable | Where | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | Safe for the browser. |
| `CLERK_SECRET_KEY` | `.env.local` | Server only. Never expose, log or commit it. |

## Where Things Go

```
src/
  proxy.ts               # clerkMiddleware(): route-level protection
  app/
    layout.tsx           # <ClerkProvider> + header with Clerk auth components
    page.tsx             # public landing: redirects signed-in users to /dashboard
    dashboard/page.tsx   # protected page: checks auth() before rendering
  data/*.ts              # helpers: resolve userId with auth() themselves
```

## 1. Route Protection (`src/proxy.ts`)

All Clerk request handling runs through `clerkMiddleware()` in `src/proxy.ts`. Protected routes are listed in a single `createRouteMatcher`. **When you add a new private route, add it here.**

```ts
// src/proxy.ts
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isProtectedRoute = createRouteMatcher(["/dashboard(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (isProtectedRoute(req)) await auth.protect();
});
```

- Keep the `config.matcher` that ships with Clerk so static assets are skipped and API routes are always covered.
- The proxy is the first line of defense, not the only one. Pages and data helpers must still check `auth()`.

## 2. The Provider and Auth UI (`src/app/layout.tsx`)

- `<ClerkProvider>` wraps the app once, in the root layout. Do not add it again in nested layouts.
- Use Clerk's components for every auth interaction:
  - `<SignInButton mode="modal" />`, `<SignUpButton mode="modal" />` for signed-out visitors
  - `<UserButton />` for the signed-in user menu (profile, sign out)
  - `<Show when="signed-in">` / `<Show when="signed-out">` to switch UI by auth state
- Clerk components that read auth state go inside `<Suspense>`, because this Next.js version renders dynamic data at request time.
- To style a Clerk trigger with the app's design system, pass a shadcn `Button` as the child. This is allowed by `docs/ui.md`, since nothing new is being built:

```tsx
<SignInButton mode="modal">
  <Button>Sign in</Button>
</SignInButton>
```

## 3. Pages (Server Components)

Every protected page reads `auth()` and redirects signed-out visitors before it fetches anything:

```tsx
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

export default async function DashboardPage() {
  const { userId } = await auth();
  if (!userId) redirect("/");
  // ...call src/data helpers
}
```

- `auth()` is async in this Clerk version: always `await` it.
- Public pages that should send signed-in users elsewhere do the reverse (`if (userId) redirect("/dashboard")`), as `src/app/page.tsx` does.
- Use `currentUser()` only when you need profile fields (name, email, image). It makes a network call to Clerk, so prefer `auth()` when the id is enough.

## 4. Data Helpers and Server Actions

Helpers in `src/data/` resolve the user themselves and throw if there is none:

```ts
import "server-only";
import { auth } from "@clerk/nextjs/server";

async function requireUserId() {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  return userId;
}
```

Server Actions (mutations) follow the same rule. They are public HTTP endpoints, so the proxy and the page check do not protect them:

```ts
"use server";
import { auth } from "@clerk/nextjs/server";

export async function deleteWorkout(id: string) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  // delete WHERE id = id AND user_id = userId
}
```

- Writes set `userId` from `auth()`, never from input.
- Updates and deletes filter on **both** the record id and the owner, so a user can't change someone else's row by guessing an id.

## 5. Client Components

- Client Components may use `useUser()` / `useAuth()` **only for display** (e.g. greeting the user by name, toggling UI).
- They must never use these hooks to decide what data to load or to send an id to the server.

## Storing the User in the Database

- Columns that reference a user are `text("user_id")` holding the Clerk user id (`user_...`). There is no `users` table.
- Owned tables (`workouts`) use `.notNull()`. Tables with shared rows (`exercises`) allow `NULL` for global entries.
- Index `user_id` (together with the main sort column) on tables that are queried per user.

## Checklist Before Committing Auth-Related Changes

1. Is Clerk the only auth mechanism involved?
2. Is every new private route listed in `src/proxy.ts`?
3. Does every protected page `await auth()` and redirect when signed out?
4. Does every data helper and Server Action get `userId` from `auth()` and not from a parameter?
5. Do all queries and mutations filter by the owner?
6. Is the auth UI built with Clerk components (`Show`, `SignInButton`, `UserButton`)?
7. Are Clerk secrets kept out of the repo and out of client code?
