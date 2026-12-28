/** A preference may contain only exact previously approved catalog IDs. */
export function normalizeToolBookmarks(raw: unknown, catalogIds: readonly string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set(catalogIds);
  const selected = new Set(raw.filter((id): id is string => typeof id === 'string' && allowed.has(id)));
  return catalogIds.filter(id => selected.has(id));
}
