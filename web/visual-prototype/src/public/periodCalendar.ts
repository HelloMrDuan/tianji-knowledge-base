import { validNavigationDate } from "./periodNavigation";

export const weekdayNames = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"] as const;
type DateRow = { date: string };
type Week<T extends DateRow> = { index: number; slots: Array<T | null>; first: string; last: string };
type Calendar<T extends DateRow> = { weeks: Week<T>[]; expectedCount: number; actualCount: number };

const dayMs = 86400000;
function dateMs(value: string) {
  return Date.parse(value + "T00:00:00Z");
}
function mondayIndex(ms: number) {
  return (new Date(ms).getUTCDay() + 6) % 7;
}

// Bind the result envelope to the actual submitted civil date/month before
// showing any report or saving edited birth details. The existing calendar
// layout still independently validates returned day rows and partial data.
export function periodResponseMatchesRequest(mode: "monthly" | "weekly", period: unknown, requested: string): boolean {
  if (period === null || typeof period !== "object" || Array.isArray(period)) return false;
  const p = period as Record<string, unknown>;
  if (mode === "monthly") return validNavigationDate(requested + "-01") && p.target_month === requested;
  return validNavigationDate(requested) && p.anchor_date === requested
    && validNavigationDate(p.start_date) && validNavigationDate(p.end_date)
    && p.start_date <= requested && requested <= p.end_date
    && layoutPeriodCalendar("weekly", p, []) !== null;
}

// Civil calendar placement only. The returned rows are never rewritten,
// recomputed or extrapolated. Empty slots have no date, facts or link.
export function layoutPeriodCalendar<T extends DateRow>(
  mode: "monthly" | "weekly", period: Record<string, unknown>, rows: T[],
): Calendar<T> | null {
  let start: number, end: number;
  if (mode === "weekly") {
    if (!validNavigationDate(period.start_date) || !validNavigationDate(period.end_date)) return null;
    start = dateMs(period.start_date);
    end = dateMs(period.end_date);
    if (mondayIndex(start) !== 0 || end - start !== 6 * dayMs) return null;
  } else {
    if (typeof period.target_month !== "string" || !validNavigationDate(period.target_month + "-01")) return null;
    start = dateMs(period.target_month + "-01");
    const [year, month] = period.target_month.split("-").map(Number);
    end = Date.UTC(year, month, 0);
  }
  const expectedCount = (end - start) / dayMs + 1;
  const byWeek = new Map<number, Array<T | null>>();
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || !validNavigationDate(row.date) || seen.has(row.date)) return null;
    const date = dateMs(row.date);
    if (date < start || date > end) return null;
    seen.add(row.date);
    const day = mondayIndex(date);
    const weekIndex = Math.floor(((date - start) / dayMs + mondayIndex(start)) / 7);
    let slots = byWeek.get(weekIndex);
    if (!slots) { slots = Array<T | null>(7).fill(null); byWeek.set(weekIndex, slots); }
    slots[day] = row;
  }
  const weeks = [...byWeek.entries()].sort(([a], [b]) => a - b).map(([index, slots]) => {
    const visible = slots.filter((row): row is T => row !== null);
    return { index, slots, first: visible[0].date, last: visible[visible.length - 1].date };
  });
  return { weeks, expectedCount, actualCount: seen.size };
}
