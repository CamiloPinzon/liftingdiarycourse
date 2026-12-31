import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getWorkoutById } from "@/data/workouts";
import { TZ_COOKIE } from "@/lib/time-zone";
import EditWorkoutForm from "./edit-workout-form";

export default function EditWorkoutPage({ params }: PageProps<"/dashboard/workout/[workoutId]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <Card>
        <CardHeader>
          <CardTitle>Edit workout</CardTitle>
          <CardDescription>Update the name, start time or notes of this workout.</CardDescription>
        </CardHeader>
        <CardContent>
          {/* params is runtime data under Cache Components, so read it inside Suspense. */}
          <Suspense fallback={<p className="text-muted-foreground text-sm">Loading…</p>}>
            <EditWorkoutContent params={params} />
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

async function EditWorkoutContent({
  params,
}: {
  params: PageProps<"/dashboard/workout/[workoutId]">["params"];
}) {
  const { userId } = await auth();
  if (!userId) redirect("/");

  const { workoutId } = await params;

  // Postgres throws on a non-uuid cast, so a bad URL would be a 500. Treat it as a
  // missing workout instead: same 404 as a valid id that belongs to someone else.
  if (!z.uuid().safeParse(workoutId).success) notFound();

  const workout = await getWorkoutById(workoutId);
  if (!workout) notFound();

  const timeZone = parseTimeZone((await cookies()).get(TZ_COOKIE)?.value);
  // Split startedAt into the day/time strings the form edits, in the user's own zone.
  const startedAt = new TZDate(workout.startedAt, timeZone);

  return (
    <EditWorkoutForm
      workout={{
        id: workout.id,
        name: workout.name ?? "",
        date: format(startedAt, "yyyy-MM-dd"),
        time: format(startedAt, "HH:mm"),
        notes: workout.notes ?? "",
      }}
    />
  );
}
