import { MIN_VIDEO_ITEM_COUNT } from '../config/env.ts';
import type { WeeklySelection } from '../commands/select.ts';
import type { RankedCandidate } from './rank.ts';

export interface SelectionEntry {
  item: RankedCandidate;
  selected: boolean;
}

export type SelectionCountValidation = { valid: true } | { valid: false; reason: string };

function assertIndexInRange(entries: readonly SelectionEntry[], index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= entries.length) {
    throw new RangeError(`selection index ${index} is out of range for ${entries.length} entries`);
  }
}

export function toggleEntry(entries: readonly SelectionEntry[], index: number): SelectionEntry[] {
  assertIndexInRange(entries, index);
  return entries.map((entry, position) =>
    position === index ? { ...entry, selected: !entry.selected } : entry
  );
}

export function moveEntry(
  entries: readonly SelectionEntry[],
  fromIndex: number,
  toIndex: number
): SelectionEntry[] {
  assertIndexInRange(entries, fromIndex);
  assertIndexInRange(entries, toIndex);
  const next = [...entries];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * The selection must contain at least `MIN_VIDEO_ITEM_COUNT` items and at most `targetCount`
 * (the configured `VIDEO_ITEM_COUNT`), so a weekly video is never empty or over-long.
 */
export function validateSelectedCount(
  entries: readonly SelectionEntry[],
  targetCount: number
): SelectionCountValidation {
  const selectedCount = entries.filter((entry) => entry.selected).length;
  if (selectedCount < MIN_VIDEO_ITEM_COUNT) {
    return { valid: false, reason: `select at least ${MIN_VIDEO_ITEM_COUNT} item` };
  }
  if (selectedCount > targetCount) {
    return {
      valid: false,
      reason: `select at most ${targetCount} items (currently ${selectedCount})`,
    };
  }
  return { valid: true };
}

/**
 * Builds a new `WeeklySelection` from the edited entries, keeping only selected items in
 * their current order. Week, candidate totals and exclusions are preserved; `selected_at`
 * and `selected_count` are refreshed. Callers should run `validateSelectedCount` first.
 */
export function rebuildSelection(
  selection: WeeklySelection,
  entries: readonly SelectionEntry[],
  now: Date
): WeeklySelection {
  const items = entries.filter((entry) => entry.selected).map((entry) => entry.item);
  return {
    ...selection,
    selected_at: now.toISOString(),
    selected_count: items.length,
    items,
  };
}
