import type { SelectionEntry } from '../domain/selectionEdit.ts';

export type ReviewPane = 'selected' | 'pool';
export type ReviewDirection = -1 | 1;

export const REVIEW_UP: ReviewDirection = -1;
export const REVIEW_DOWN: ReviewDirection = 1;

export function countSelected(entries: readonly SelectionEntry[]): number {
  return entries.filter((entry) => entry.selected).length;
}

function matchesQuery(entry: SelectionEntry, normalizedQuery: string): boolean {
  if (normalizedQuery.length === 0) {
    return true;
  }
  const haystack = [entry.item.title, entry.item.source ?? '', entry.item.url]
    .join('\n')
    .toLowerCase();
  return haystack.includes(normalizedQuery);
}

/**
 * Entry indexes shown in a pane, in array order. The selected pane shows the chosen items in
 * their review order; the pool pane shows unselected items filtered by a case-insensitive query
 * over title, source and URL.
 */
export function visibleIndexes(
  entries: readonly SelectionEntry[],
  pane: ReviewPane,
  query: string
): number[] {
  const normalizedQuery = query.trim().toLowerCase();
  const indexes: number[] = [];
  entries.forEach((entry, index) => {
    if (pane === 'selected') {
      if (entry.selected) indexes.push(index);
      return;
    }
    if (!entry.selected && matchesQuery(entry, normalizedQuery)) indexes.push(index);
  });
  return indexes;
}

/**
 * Index of the nearest selected entry above (`REVIEW_UP`) or below (`REVIEW_DOWN`) `index`, or
 * `null` when there is none. Used to swap a selected item with its neighbour in review order.
 */
export function neighbourSelectedIndex(
  entries: readonly SelectionEntry[],
  index: number,
  direction: ReviewDirection
): number | null {
  for (let next = index + direction; next >= 0 && next < entries.length; next += direction) {
    if (entries[next].selected) return next;
  }
  return null;
}

export function clampCursor(cursor: number, visibleCount: number): number {
  if (visibleCount === 0) return 0;
  return Math.min(Math.max(cursor, 0), visibleCount - 1);
}
