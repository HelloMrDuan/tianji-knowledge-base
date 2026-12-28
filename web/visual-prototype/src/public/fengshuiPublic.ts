/** Names are selector labels only. Boundaries and opposite come from the API. */
export const MOUNTAINS = [..."子癸丑艮寅甲卯乙辰巽巳丙午丁未坤申庚酉辛戌乾亥壬"];
export type FengshuiInput = { degrees: number } | { mountain: string };

export function compassQuery(search: URLSearchParams): FengshuiInput | null {
  if ([...search.keys()].some(key => key !== "mountain" && key !== "degrees")) return null;
  const names = search.getAll("mountain");
  const angles = search.getAll("degrees");
  if (names.length === 1 && angles.length === 0 && MOUNTAINS.includes(names[0]))
    return { mountain: names[0] };
  if (angles.length === 1 && names.length === 0 && angles[0].trim()) {
    const degrees = Number(angles[0]);
    if (Number.isFinite(degrees) && degrees >= 0 && degrees < 360) return { degrees };
  }
  return null;
}
export function formatSector(value: unknown): string {
  if (!value || typeof value !== "object") return "角界未返回";
  const row = value as Record<string, unknown>;
  const { start_degrees: start, end_degrees: end, center_degrees: center, wraps_zero: wrap } = row;
  if (![start, end, center].every(n => typeof n === "number" && Number.isFinite(n)) ||
      typeof wrap !== "boolean") return "角界未返回";
  const range = wrap ? `[${start}°, 360°) ∪ [0°, ${end}°)` : `[${start}°, ${end}°)`;
  return `${range}；中心 ${center}°`;
}
