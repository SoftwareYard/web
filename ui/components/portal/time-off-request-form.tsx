"use client";

import { useEffect, useMemo, useState } from "react";
import { DateRange } from "react-day-picker";
import { format } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cmsApi } from "@/lib/cms-api";
import { Loader2, X } from "lucide-react";

interface Holiday {
  date: string;
  name: string;
}

export interface TimeOffFormValues {
  ranges: { startDate: string; endDate: string }[];
  type: TimeOffType;
  reason?: string;
}

type TimeOffType = "Annual" | "Special";

interface TimeOffRequestFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: TimeOffFormValues) => Promise<void>;
  remainingDays: number;
}

function parseHolidayDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

// A public holiday that falls on a Sunday is observed on the next working day
// (usually Monday), so that day is off too and must not count against the balance.
function withObservedHolidays(holidayDates: Iterable<string>): Set<string> {
  const result = new Set(holidayDates);
  for (const iso of [...result].sort()) {
    const date = parseHolidayDate(iso);
    if (date.getDay() !== 0) continue;
    const cursor = new Date(date);
    do {
      cursor.setDate(cursor.getDate() + 1);
    } while (
      cursor.getDay() === 0 ||
      cursor.getDay() === 6 ||
      result.has(format(cursor, "yyyy-MM-dd"))
    );
    result.add(format(cursor, "yyyy-MM-dd"));
  }
  return result;
}

type FullRange = { from: Date; to: Date };

const rangesOverlap = (a: FullRange, b: FullRange) =>
  a.from.getTime() <= b.to.getTime() && b.from.getTime() <= a.to.getTime();

function formatRangeLabel(r: FullRange): string {
  return r.from.getTime() === r.to.getTime()
    ? format(r.from, "d MMM yyyy")
    : `${format(r.from, "d MMM")} – ${format(r.to, "d MMM yyyy")}`;
}

function countWorkingDays(range: DateRange | undefined, holidayDates: Set<string>): number {
  if (!range?.from || !range?.to) return 0;
  let count = 0;
  const cursor = new Date(range.from);
  cursor.setHours(0, 0, 0, 0);
  const end = new Date(range.to);
  end.setHours(0, 0, 0, 0);
  while (cursor.getTime() <= end.getTime()) {
    const day = cursor.getDay();
    if (day !== 0 && day !== 6 && !holidayDates.has(format(cursor, "yyyy-MM-dd"))) {
      count++;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

export function TimeOffRequestForm({
  open,
  onOpenChange,
  onSubmit,
  remainingDays,
}: TimeOffRequestFormProps) {
  // Completed ranges, plus the start day of the range being picked (waiting for its end day)
  const [ranges, setRanges] = useState<FullRange[]>([]);
  const [pendingStart, setPendingStart] = useState<Date | null>(null);
  const [type, setType] = useState<TimeOffType>("Annual");
  const [reason, setReason] = useState("");
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const year = new Date().getFullYear();
    Promise.all([
      cmsApi<Holiday[]>(`/api/public-holidays?year=${year}`),
      cmsApi<Holiday[]>(`/api/public-holidays?year=${year + 1}`),
    ])
      .then(([a, b]) => setHolidays([...a, ...b]))
      .catch(() => setHolidays([]));
  }, [open]);

  const holidayDates = useMemo(
    () => withObservedHolidays(holidays.map((h) => h.date.slice(0, 10))),
    [holidays]
  );
  const holidayCalendarDates = useMemo(
    () => [...holidayDates].map(parseHolidayDate),
    [holidayDates]
  );

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  // A start day without an end day yet counts as a one-day range
  const allRanges = useMemo(() => {
    const list = pendingStart ? [...ranges, { from: pendingStart, to: pendingStart }] : ranges;
    return [...list].sort((a, b) => a.from.getTime() - b.from.getTime());
  }, [ranges, pendingStart]);
  const workingDays = useMemo(
    () => allRanges.reduce((sum, r) => sum + countWorkingDays(r, holidayDates), 0),
    [allRanges, holidayDates]
  );

  // Calendar highlighting: each completed range drawn like a normal range selection
  const calendarModifiers = useMemo(() => {
    const single: Date[] = [];
    const start: Date[] = [];
    const end: Date[] = [];
    const middle: { from: Date; to: Date }[] = [];
    for (const r of ranges) {
      if (r.from.getTime() === r.to.getTime()) {
        single.push(r.from);
        continue;
      }
      start.push(r.from);
      end.push(r.to);
      const afterStart = new Date(r.from);
      afterStart.setDate(afterStart.getDate() + 1);
      const beforeEnd = new Date(r.to);
      beforeEnd.setDate(beforeEnd.getDate() - 1);
      if (afterStart.getTime() <= beforeEnd.getTime()) middle.push({ from: afterStart, to: beforeEnd });
    }
    return {
      picked_single: single,
      picked_start: start,
      picked_end: end,
      picked_middle: middle,
      picked_pending: pendingStart ? [pendingStart] : [],
    };
  }, [ranges, pendingStart]);

  const sameDay = (a: Date, b: Date) => a.getTime() === b.getTime();

  // 1st click: start day. 2nd click: end day, the range is added. Next click starts a new range.
  // Clicking a day of a range already picked removes that range.
  const handleDayClick = (clicked: Date) => {
    const day = new Date(clicked);
    day.setHours(0, 0, 0, 0);
    setError("");

    const existing = ranges.find((r) => rangesOverlap(r, { from: day, to: day }));
    if (existing && !pendingStart) {
      setRanges((prev) => prev.filter((r) => r !== existing));
      return;
    }

    if (!pendingStart) {
      setPendingStart(day);
      return;
    }

    const next: FullRange =
      day.getTime() < pendingStart.getTime()
        ? { from: day, to: pendingStart }
        : { from: pendingStart, to: day };

    if (ranges.some((r) => rangesOverlap(r, next))) {
      setError("That range overlaps one you already picked");
      return;
    }
    if (countWorkingDays(next, holidayDates) === 0) {
      setError("That range contains no working days");
      setPendingStart(null);
      return;
    }
    setRanges((prev) => [...prev, next]);
    setPendingStart(null);
  };

  const removeRange = (target: FullRange) => {
    if (pendingStart && sameDay(target.from, pendingStart) && sameDay(target.to, pendingStart)) {
      setPendingStart(null);
      return;
    }
    setRanges((prev) => prev.filter((r) => !(sameDay(r.from, target.from) && sameDay(r.to, target.to))));
  };

  // Special leave doesn't count against the annual balance
  const exceedsBalance = type === "Annual" && workingDays > remainingDays;

  const handleSubmit = async () => {
    if (allRanges.length === 0) {
      setError("Please select a date range");
      return;
    }
    if (allRanges.some((r) => countWorkingDays(r, holidayDates) === 0)) {
      setError("One of the selected ranges contains no working days");
      return;
    }
    if (exceedsBalance) {
      setError(`You only have ${remainingDays} day(s) available`);
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      await onSubmit({
        ranges: allRanges.map((r) => ({
          startDate: format(r.from, "yyyy-MM-dd"),
          endDate: format(r.to, "yyyy-MM-dd"),
        })),
        type,
        reason: reason || undefined,
      });
      setRanges([]);
      setPendingStart(null);
      setType("Annual");
      setReason("");
    } catch {
      // parent surfaces the error via toast
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Request Time Off</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="type">Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as TimeOffType)}>
              <SelectTrigger id="type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Annual">Annual (counts against balance)</SelectItem>
                <SelectItem value="Special">Special (wedding, funeral, etc.)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <p className="text-xs text-muted-foreground">
            Click a start day, then an end day. Repeat to add more ranges (e.g. 7–9 and 15–18).
            Click a picked range to remove it.
          </p>

          <div className="flex justify-center">
            <Calendar
              onDayClick={handleDayClick}
              disabled={{ before: today }}
              modifiers={{ holiday: holidayCalendarDates, ...calendarModifiers }}
              modifiersClassNames={{
                holiday: "bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold",
                picked_single:
                  "[&>button]:bg-primary [&>button]:text-primary-foreground rounded-md",
                picked_start:
                  "bg-accent rounded-l-md [&>button]:bg-primary [&>button]:text-primary-foreground",
                picked_end:
                  "bg-accent rounded-r-md [&>button]:bg-primary [&>button]:text-primary-foreground",
                picked_middle: "bg-accent [&>button]:text-accent-foreground",
                picked_pending:
                  "[&>button]:bg-primary/70 [&>button]:text-primary-foreground [&>button]:ring-2 [&>button]:ring-primary rounded-md",
              }}
            />
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="size-2.5 rounded-full bg-amber-500/60" />
            Public holiday
          </div>

          {allRanges.length > 0 && (
            <ul className="space-y-1">
              {allRanges.map((r) => {
                const days = countWorkingDays(r, holidayDates);
                const isPending = !!pendingStart && sameDay(r.from, pendingStart) && sameDay(r.to, pendingStart);
                return (
                  <li
                    key={`${r.from.getTime()}-${r.to.getTime()}`}
                    className="flex items-center justify-between rounded-md border px-3 py-1.5 text-sm"
                  >
                    <span>
                      {formatRangeLabel(r)}
                      <span className="text-muted-foreground">
                        {" "}· {days} working day{days === 1 ? "" : "s"}
                        {isPending && " · click an end day to extend"}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeRange(r)}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label={`Remove ${formatRangeLabel(r)}`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="rounded-md border p-3 text-sm space-y-0.5">
            <p>
              <span className="font-medium">{workingDays}</span> working day
              {workingDays === 1 ? "" : "s"} requested
            </p>
            {type === "Annual" ? (
              <p className={exceedsBalance ? "text-destructive" : "text-muted-foreground"}>
                {remainingDays} day{remainingDays === 1 ? "" : "s"} available
              </p>
            ) : (
              <p className="text-muted-foreground">Special leave doesn&apos;t count against your balance</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="reason">Reason (optional)</Label>
            <Textarea
              id="reason"
              placeholder="e.g. Family vacation"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          {error && <p className="text-destructive text-sm">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={submitting || allRanges.length === 0 || workingDays === 0 || exceedsBalance}
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Submit Request"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
