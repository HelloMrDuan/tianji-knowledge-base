// Input normalization for professional Liuyao only. No calendar calculation or
// divination in the browser; exact fixed Beijing-time input goes to the engine.
export type LiuyaoChartInput = { value: string; yao_values: number[] };

export function makeLiuyaoInput(date: string, time: string, values: string[]): LiuyaoChartInput | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) || date.startsWith("0000")) return null;
  const d = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== date ||
      values.length !== 6 || !values.every(v => /^[6789]$/.test(v))) return null;
  return { value: date + "T" + time + ":00+08:00", yao_values: values.map(Number) };
}

export function liuyaoDetailHref(input: LiuyaoChartInput): string {
  const q = new URLSearchParams({ value: input.value, yao_values: input.yao_values.join(",") });
  return "/liuyao/result?" + q.toString();
}

export function readLiuyaoDetail(query: string): LiuyaoChartInput | null {
  const q = new URLSearchParams(query);
  if (q.getAll("value").length !== 1 || q.getAll("yao_values").length !== 1 ||
      [...q.keys()].some(k => k !== "value" && k !== "yao_values")) return null;
  const value = q.get("value") || "";
  const matched = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}):00\+08:00$/.exec(value);
  if (!matched) return null;
  return makeLiuyaoInput(matched[1], matched[2], (q.get("yao_values") || "").split(","));
}
