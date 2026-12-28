import { YIJING_HEXAGRAM_BITS } from "./domainPages";

// A library route contains only a public hexagram and optional line position, never chart inputs.
const canonicalBits = Object.values(YIJING_HEXAGRAM_BITS);
export function studyHref(number: unknown, binary: unknown, line?: number): string | null {
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > 64 ||
      canonicalBits[number - 1] !== binary ||
      (line !== undefined && (!Number.isInteger(line) || line < 1 || line > 6))) return null;
  return "/yijing?study=" + number + (line === undefined ? "" : "&line=" + line) + "#yijing-study";
}
