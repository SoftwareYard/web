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
import { Loader2, Plus, X } from "lucide-react";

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

const isFullRange = (range: DateRange | undefined): range is FullRange =>
  !!range?.from && !!range?.to;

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
  // Ranges already added to the request, plus the one being picked in the calendar
  const [ranges, setRanges] = useState<FullRange[]>([]);
  const [range, setRange] = useState<DateRange | undefined>(undefined);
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

  // The range in the calendar counts too, so a single range needs no "Add range" click
  const allRanges = useMemo(() => {
    const list = isFullRange(range) ? [...ranges, range] : ranges;
    return [...list].sort((a, b) => a.from.getTime() - b.from.getTime());
  }, [ranges, range]);
  const workingDays = useMemo(
    () => allRanges.reduce((sum, r) => sum + countWorkingDays(r, holidayDates), 0),
    [allRanges, holidayDates]
  );
  const currentOverlaps = isFullRange(range) && ranges.some((r) => rangesOverlap(r, range));
  const addedDates = useMemo(
    () => ranges.map((r) => ({ from: r.from, to: r.to })),
    [ranges]
  );

  const handleAddRange = () => {
    if (!isFullRange(range)) return;
    if (currentOverlaps) {
      setError("This range overlaps one you already added");
      return;
    }
    if (countWorkingDays(range, holidayDates) === 0) {
      setError("Selected range contains no working days");
      return;
    }
    setError("");
    setRanges((prev) => [...prev, { from: range.from, to: range.to }]);
    setRange(undefined);
  };

  const removeRange = (index: number) => {
    setRanges((prev) => prev.filter((_, i) => i !== index));
  };
  // Special leave doesn't count against the annual balance
  const exceedsBalance = type === "Annual" && workingDays > remainingDays;

  const handleSubmit = async () => {
    if (allRanges.length === 0) {
      setError("Please select a date range");
      return;
    }
    if (currentOverlaps) {
      setError("The range in the calendar overlaps one you already added");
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
      setRange(undefined);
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

          <div className="flex justify-center">
            <Calendar
              mode="range"
              selected={range}
              onSelect={setRange}
              disabled={{ before: today }}
              modifiers={{ holiday: holidayCalendarDates, added: addedDates }}
              modifiersClassNames={{
                holiday: "bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold",
                added: "bg-primary/15 rounded-md",
              }}
            />
          </div>

          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              <span className="size-2.5 rounded-full bg-amber-500/60" />
              Public holiday
            </span>
            {ranges.length > 0 && (
              <span className="flex items-center gap-2">
                <span className="size-2.5 rounded-full bg-primary/40" />
                Already added
              </span>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Need separate dates? Pick a range, then add it and pick the next one.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddRange}
                disabled={!isFullRange(range)}
              >
                <Plus className="w-3 h-3 mr-1" />
                Add range
              </Button>
            </div>
            {ranges.length > 0 && (
              <ul className="space-y-1">
                {ranges.map((r, i) => {
                  const days = countWorkingDays(r, holidayDates);
                  return (
                    <li
                      key={`${r.from.getTime()}-${r.to.getTime()}`}
                      className="flex items-center justify-between rounded-md border px-3 py-1.5 text-sm"
                    >
                      <span>
                        {formatRangeLabel(r)}
                        <span className="text-muted-foreground">
                          {" "}· {days} working day{days === 1 ? "" : "s"}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => removeRange(i)}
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
          </div>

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
              disabled={submitting || allRanges.length === 0 || workingDays === 0 || exceedsBalance || currentOverlaps}
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Submit Request"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
