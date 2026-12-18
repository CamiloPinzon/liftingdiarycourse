"use client";

// Route-local form: composes shadcn Field/Input/Textarea/Calendar and calls the
// createWorkoutAction Server Action with a typed object (never FormData).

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
import { createWorkoutAction } from "./actions";

type FieldErrors = Record<string, string[] | undefined>;

const toErrors = (messages?: string[]) => messages?.map((message) => ({ message }));

export default function NewWorkoutForm({
  defaultDate,
  defaultTime,
}: {
  /** "yyyy-MM-dd" and "HH:mm" for "now" in the user's zone, computed by the server page. */
  defaultDate: string;
  defaultTime: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState("");
  // parseISO on a date-only string yields local midnight, so server and browser agree.
  const [day, setDay] = useState<Date>(() => parseISO(defaultDate));
  const [time, setTime] = useState(defaultTime);
  const [notes, setNotes] = useState("");
  const [dateOpen, setDateOpen] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const [hours, minutes] = time.split(":").map(Number);
    // Combine the picked calendar day and time in the browser's own zone.
    const startedAt = set(day, { hours, minutes, seconds: 0, milliseconds: 0 });

    startTransition(async () => {
      const result = await createWorkoutAction({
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
          <Button variant="outline" nativeButton={false} render={<Link href="/dashboard" />}>
            Cancel
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Saving…" : "Create workout"}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );
}
