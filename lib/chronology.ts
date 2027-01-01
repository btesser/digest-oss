// Stable newest-first display order across ISO offsets and optional fractions.
// Edits do not move a same-time entry; createdAt and ID resolve exact ties.
export function compareEntriesNewestFirst(
  a: { id: string; occurredAt: string; createdAt?: string },
  b: { id: string; occurredAt: string; createdAt?: string },
) {
  return (
    Date.parse(b.occurredAt) - Date.parse(a.occurredAt) ||
    Date.parse(b.createdAt || b.occurredAt) - Date.parse(a.createdAt || a.occurredAt) ||
    b.id.localeCompare(a.id)
  );
}
