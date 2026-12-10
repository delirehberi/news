import { describe, expect, it } from 'vitest';
import type { WeeklySelection } from '../commands/select.ts';
import type { WeeklyCandidateRow } from '../lib/workerClient.ts';
import type { RankedCandidate } from './rank.ts';
import {
  moveEntry,
  rebuildSelection,
  toggleEntry,
  validateSelectedCount,
  type SelectionEntry,
} from './selectionEdit.ts';

const WEEK = '2026-W50';
const TARGET_COUNT = 3;
const FIXED_NOW = new Date('2026-12-10T09:00:00.000Z');

function makeRankedCandidate(url: string): RankedCandidate {
  const row: WeeklyCandidateRow = {
    week: WEEK,
    url,
    article_id: null,
    title: `Title for ${url}`,
    source: 'hackernews',
    summary: null,
    image_url: null,
    is_liked: 0,
    follower_likes: 0,
    importance_score: 1,
    source_count: 1,
    seen_count: 1,
    cluster_id: null,
    captured_at: '2026-12-08T00:00:00.000Z',
  };
  return { ...row, rank_score: 1 };
}

function makeEntries(selectedFlags: boolean[]): SelectionEntry[] {
  return selectedFlags.map((selected, index) => ({
    item: makeRankedCandidate(`https://example.com/${index}`),
    selected,
  }));
}

function makeSelection(items: RankedCandidate[]): WeeklySelection {
  return {
    week: WEEK,
    selected_at: '2026-12-01T00:00:00.000Z',
    total_candidates: 12,
    selected_count: items.length,
    excluded_used: [
      {
        url: 'https://example.com/used',
        reason: 'normalized_url',
        prior_week: '2026-W48',
        prior_url: 'https://example.com/used',
      },
    ],
    items,
  };
}

describe('toggleEntry', () => {
  it('flips only the entry at the given index without mutating the input', () => {
    const entries = makeEntries([true, false, false]);

    const toggled = toggleEntry(entries, 1);

    expect(toggled.map((entry) => entry.selected)).toEqual([true, true, false]);
    expect(entries.map((entry) => entry.selected)).toEqual([true, false, false]);
  });

  it('rejects an index outside the list', () => {
    const entries = makeEntries([true]);

    expect(() => toggleEntry(entries, 1)).toThrow(RangeError);
    expect(() => toggleEntry(entries, -1)).toThrow(RangeError);
  });
});

describe('moveEntry', () => {
  it('moves an entry down and shifts the others up', () => {
    const entries = makeEntries([true, true, true]);

    const moved = moveEntry(entries, 0, 2);

    expect(moved.map((entry) => entry.item.url)).toEqual([
      'https://example.com/1',
      'https://example.com/2',
      'https://example.com/0',
    ]);
  });

  it('moves an entry up without mutating the input', () => {
    const entries = makeEntries([true, true, true]);

    const moved = moveEntry(entries, 2, 0);

    expect(moved.map((entry) => entry.item.url)).toEqual([
      'https://example.com/2',
      'https://example.com/0',
      'https://example.com/1',
    ]);
    expect(entries.map((entry) => entry.item.url)).toEqual([
      'https://example.com/0',
      'https://example.com/1',
      'https://example.com/2',
    ]);
  });

  it('rejects a source or destination index outside the list', () => {
    const entries = makeEntries([true, true]);

    expect(() => moveEntry(entries, 2, 0)).toThrow(RangeError);
    expect(() => moveEntry(entries, 0, 2)).toThrow(RangeError);
  });
});

describe('validateSelectedCount', () => {
  it('rejects an empty selection', () => {
    const entries = makeEntries([false, false]);

    expect(validateSelectedCount(entries, TARGET_COUNT)).toEqual({
      valid: false,
      reason: 'select at least 1 item',
    });
  });

  it('rejects more items than the target count', () => {
    const entries = makeEntries([true, true, true, true]);

    expect(validateSelectedCount(entries, TARGET_COUNT)).toEqual({
      valid: false,
      reason: 'select at most 3 items (currently 4)',
    });
  });

  it('accepts any count from one up to the target count', () => {
    expect(validateSelectedCount(makeEntries([true, false, false]), TARGET_COUNT)).toEqual({
      valid: true,
    });
    expect(validateSelectedCount(makeEntries([true, true, true]), TARGET_COUNT)).toEqual({
      valid: true,
    });
  });
});

describe('rebuildSelection', () => {
  it('keeps only selected items in their edited order', () => {
    const selection = makeSelection([]);
    const entries = moveEntry(makeEntries([true, false, true]), 2, 0);

    const rebuilt = rebuildSelection(selection, entries, FIXED_NOW);

    expect(rebuilt.items.map((item) => item.url)).toEqual([
      'https://example.com/2',
      'https://example.com/0',
    ]);
  });

  it('refreshes selected_at and selected_count', () => {
    const selection = makeSelection([]);
    const entries = makeEntries([true, false, true]);

    const rebuilt = rebuildSelection(selection, entries, FIXED_NOW);

    expect(rebuilt.selected_at).toBe('2026-12-10T09:00:00.000Z');
    expect(rebuilt.selected_count).toBe(2);
  });

  it('preserves week, candidate totals and exclusions', () => {
    const selection = makeSelection([]);

    const rebuilt = rebuildSelection(selection, makeEntries([true]), FIXED_NOW);

    expect(rebuilt.week).toBe(WEEK);
    expect(rebuilt.total_candidates).toBe(12);
    expect(rebuilt.excluded_used).toEqual(selection.excluded_used);
  });
});
