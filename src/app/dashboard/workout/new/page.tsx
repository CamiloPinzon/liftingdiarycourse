import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TZ_COOKIE } from "@/lib/time-zone";
import NewWorkoutForm from "./new-workout-form";

export default function NewWorkoutPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <Card>
        <CardHeader>
          <CardTitle>New workout</CardTitle>
          <CardDescription>Log when you trained. You can add exercises afterwards.</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<p className="text-muted-foreground text-sm">Loading…</p>}>
            <NewWorkoutFormWithDefaults />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}

/** Untrusted tz cookie → a valid IANA zone, falling back to UTC. */
function parseTimeZone(raw: string | undefined): string {
  if (!raw) return "UTC";
  return Number.isNaN(new TZDate(Date.now(), raw).getTime()) ? "UTC" : raw;
}

async function NewWorkoutFormWithDefaults() {
  const { userId } = await auth();
  if (!userId) redirect("/");

  const tzCookie = (await cookies()).get(TZ_COOKIE)?.value;
  // Defer "now" to request time so it isn't frozen into the prerendered shell.
  await io();

  return <NewWorkoutForm {...nowIn(parseTimeZone(tzCookie))} />;
}

/** The current day and time in `timeZone`, as the strings the form expects. */
function nowIn(timeZone: string) {
  const now = new TZDate(Date.now(), timeZone);
  return { defaultDate: format(now, "yyyy-MM-dd"), defaultTime: format(now, "HH:mm") };
}
