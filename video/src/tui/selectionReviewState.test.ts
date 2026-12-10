import { describe, expect, it } from 'vitest';
import type { SelectionEntry } from '../domain/selectionEdit.ts';
import type { RankedCandidate } from '../domain/rank.ts';
import {
  clampCursor,
  countSelected,
  neighbourSelectedIndex,
  REVIEW_DOWN,
  REVIEW_UP,
  visibleIndexes,
} from './selectionReviewState.ts';

function entry(title: string, selected: boolean, url = `https://example.com/${title.toLowerCase()}`): SelectionEntry {
  const item: RankedCandidate = {
    week: '2026-W42',
    url,
    article_id: null,
    title,
    source: 'hackernews',
    summary: null,
    image_url: null,
    is_liked: 0,
    follower_likes: 0,
    importance_score: 1,
    source_count: 1,
    seen_count: 1,
    cluster_id: null,
    captured_at: '2026-10-18 03:00:00',
    rank_score: 1,
  };
  return { item, selected };
}

describe('src/tui/selectionReviewState.ts', () => {
  const entries = [
    entry('Alpha', true),
    entry('Bravo', false),
    entry('Charlie', true),
    entry('Delta', false, 'https://news.example.org/delta-story'),
  ];

  it('lists selected entries in array order and unselected entries as the pool', () => {
    expect(visibleIndexes(entries, 'selected', '')).toEqual([0, 2]);
    expect(visibleIndexes(entries, 'pool', '')).toEqual([1, 3]);
  });

  it('filters the pool case-insensitively over title, source and URL, but never the selected list', () => {
    expect(visibleIndexes(entries, 'pool', 'DELTA')).toEqual([3]);
    expect(visibleIndexes(entries, 'pool', 'news.example.org')).toEqual([3]);
    expect(visibleIndexes(entries, 'pool', 'hackernews')).toEqual([1, 3]);
    expect(visibleIndexes(entries, 'selected', 'bravo')).toEqual([0, 2]);
  });

  it('finds the nearest selected neighbour, skipping unselected entries, or null at the edges', () => {
    expect(neighbourSelectedIndex(entries, 2, REVIEW_UP)).toBe(0);
    expect(neighbourSelectedIndex(entries, 0, REVIEW_DOWN)).toBe(2);
    expect(neighbourSelectedIndex(entries, 0, REVIEW_UP)).toBeNull();
    expect(neighbourSelectedIndex(entries, 2, REVIEW_DOWN)).toBeNull();
  });

  it('counts selected entries and keeps the cursor inside the visible list', () => {
    expect(countSelected(entries)).toBe(2);
    expect(clampCursor(-1, 3)).toBe(0);
    expect(clampCursor(5, 3)).toBe(2);
    expect(clampCursor(2, 0)).toBe(0);
  });
});
