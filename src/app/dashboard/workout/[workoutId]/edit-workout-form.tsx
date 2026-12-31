"use client";

// Route-local form: composes shadcn Field/Input/Textarea/Calendar and calls the
// updateWorkoutAction Server Action with a typed object (never FormData).

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, parseISO, set } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { updateWorkoutAction } from "./actions";

type FieldErrors = Record<string, string[] | undefined>;

const toErrors = (messages?: string[]) => messages?.map((message) => ({ message }));

export default function EditWorkoutForm({
  workout,
}: {
  /** Initial values, with startedAt already split into "yyyy-MM-dd" / "HH:mm" in the user's zone. */
  workout: { id: string; name: string; date: string; time: string; notes: string };
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(workout.name);
  // parseISO on a date-only string yields local midnight, so server and browser agree.
  const [day, setDay] = useState<Date>(() => parseISO(workout.date));
  const [time, setTime] = useState(workout.time);
  const [notes, setNotes] = useState(workout.notes);
  const [dateOpen, setDateOpen] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const backHref = `/dashboard?date=${workout.date}`;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const [hours, minutes] = time.split(":").map(Number);
    // Combine the picked calendar day and time in the browser's own zone.
    const startedAt = set(day, { hours, minutes, seconds: 0, milliseconds: 0 });

    startTransition(async () => {
      const result = await updateWorkoutAction({
        id: workout.id,
        name: name || null,
        startedAt,
        notes: notes || null,
      });
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      router.push(`/dashboard?date=${format(startedAt, "yyyy-MM-dd")}`);
    });
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        <Field data-invalid={!!fieldErrors.name}>
          <FieldLabel htmlFor="name">Name</FieldLabel>
          <Input
            id="name"
            placeholder="Push day"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!fieldErrors.name}
          />
          <FieldError errors={toErrors(fieldErrors.name)} />
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field data-invalid={!!fieldErrors.startedAt}>
            <FieldLabel>Date</FieldLabel>
            <Popover open={dateOpen} onOpenChange={setDateOpen}>
              <PopoverTrigger
                render={<Button variant="outline" className="justify-start font-normal" />}
              >
                <CalendarIcon />
                {format(day, "PPP")}
              </PopoverTrigger>
              <PopoverContent className="bg-background w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={day}
                  defaultMonth={day}
                  onSelect={(d) => {
                    if (!d) return;
                    setDay(d);
                    setDateOpen(false);
                  }}
                />
              </PopoverContent>
            </Popover>
            <FieldError errors={toErrors(fieldErrors.startedAt)} />
          </Field>

          <Field>
            <FieldLabel htmlFor="time">Start time</FieldLabel>
            <Input
              id="time"
              type="time"
              required
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </Field>
        </div>

        <Field data-invalid={!!fieldErrors.notes}>
          <FieldLabel htmlFor="notes">Notes</FieldLabel>
          <Textarea
            id="notes"
            placeholder="How did it feel?"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            aria-invalid={!!fieldErrors.notes}
          />
          <FieldError errors={toErrors(fieldErrors.notes)} />
        </Field>

        {error && <FieldError>{error}</FieldError>}

        <Field orientation="horizontal" className="justify-end">
          <Button variant="outline" nativeButton={false} render={<Link href={backHref} />}>
            Cancel
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Saving…" : "Save changes"}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );
}
