"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { updateWorkout } from "@/data/workouts";

type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };

// Allow a little clock drift between the browser and the server.
const FUTURE_SLACK_MS = 5 * 60 * 1000;

const updateWorkoutSchema = z.object({
  id: z.uuid({ error: "Invalid workout" }),
  // "   " becomes null rather than an empty-looking name.
  name: z
    .string()
    .trim()
    .max(100, { error: "Name must be 100 characters or fewer" })
    .nullable()
    .transform((v) => v || null),
  startedAt: z.coerce
    .date({ error: "Pick a valid date and time" })
    .refine((d) => d.getTime() <= Date.now() + FUTURE_SLACK_MS, {
      error: "A workout can't start in the future",
    }),
  notes: z
    .string()
    .trim()
    .max(2000, { error: "Notes must be 2000 characters or fewer" })
    .nullable()
    .transform((v) => v || null),
});

export async function updateWorkoutAction(
  input: z.input<typeof updateWorkoutSchema>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = updateWorkoutSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Unauthorized" };

  const { id, ...values } = parsed.data;
  const workout = await updateWorkout(id, values);
  if (!workout) return { ok: false, error: "Workout not found" };

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/workout/${id}`);
  return { ok: true, data: { id: workout.id } };
}
