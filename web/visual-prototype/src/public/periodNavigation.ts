// Public navigation dates only; never place birth profiles, role, or report
// payloads in the URL. Backend remains the only calculation authority.
export type PeriodOrigin = "weekly" | "monthly";
export function validNavigationDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) return false;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}
export function readNavigationDate(search: string, allowOrigin = false) {
  if (!search) return { date: null, origin: null, invalid: false };
  const params = new URLSearchParams(search);
  const date = params.get("date"), origin = params.get("from");
  const invalid = !validNavigationDate(date) || params.getAll("date").length !== 1 ||
    [...params.keys()].some(key => key !== "date" && (!allowOrigin || key !== "from")) ||
    params.getAll("from").length > 1 ||
    (origin !== null && (!allowOrigin || (origin !== "weekly" && origin !== "monthly")));
  return invalid ? { date: null, origin: null, invalid: true } :
    { date, origin: origin as PeriodOrigin | null, invalid: false };
}
export function dailyHref(date: string, origin: PeriodOrigin) {
  return "/daily-structure?" + new URLSearchParams({date, from: origin});
}
export function periodHref(date: string, period: PeriodOrigin) {
  return "/" + period + "-structure?" + new URLSearchParams({date});
}
