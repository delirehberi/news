import React, { useState } from 'react';
import { Box, Text, render, useApp, useInput, type Key } from 'ink';
import type { ReviewTuiInput } from '../commands/review.ts';
import { moveEntry, toggleEntry, type SelectionEntry } from '../domain/selectionEdit.ts';
import {
  clampCursor,
  countSelected,
  neighbourSelectedIndex,
  REVIEW_DOWN,
  REVIEW_UP,
  visibleIndexes,
  type ReviewDirection,
  type ReviewPane,
} from './selectionReviewState.ts';

// Written with `React.createElement` instead of JSX: the CLI runs under
// `node --experimental-strip-types`, which cannot load `.tsx` files.
const h = React.createElement;

const LIST_ROWS = 14;
const LIST_WIDTH = 34;
const SCORE_DECIMALS = 2;
const PANE_SELECTED: ReviewPane = 'selected';
const PANE_POOL: ReviewPane = 'pool';
const KEY_REORDER_UP = 'u';
const KEY_REORDER_DOWN = 'd';
const KEY_TOGGLE = ' ';
const KEY_SEARCH = '/';
const KEY_QUIT = 'q';
const KEY_UP = 'k';
const KEY_DOWN = 'j';
const KEY_HELP =
  'up/down or j/k move · tab switch list · space toggle · u/d reorder selected · / search pool · enter confirm · esc/q cancel';

interface ReviewAppProps {
  input: ReviewTuiInput;
  onConfirm: (entries: SelectionEntry[]) => void;
}

function formatScore(score: number): string {
  return score.toFixed(SCORE_DECIMALS);
}

function renderList(
  entries: readonly SelectionEntry[],
  indexes: readonly number[],
  cursor: number,
  focused: boolean
): React.ReactElement {
  const start = Math.max(
    0,
    Math.min(cursor - Math.floor(LIST_ROWS / 2), indexes.length - LIST_ROWS)
  );
  const window = focused ? indexes.slice(start, start + LIST_ROWS) : indexes.slice(0, LIST_ROWS);
  if (window.length === 0) {
    return h(Text, { dimColor: true }, '(empty)');
  }
  return h(
    Box,
    { flexDirection: 'column' },
    ...window.map((entryIndex, row) => {
      const entry = entries[entryIndex];
      const isCursor = focused && start + row === cursor;
      const mark = entry.selected ? '[x]' : '[ ]';
      return h(
        Text,
        { key: entryIndex, wrap: 'truncate-end', inverse: isCursor },
        `${isCursor ? '>' : ' '} ${mark} ${entry.item.title}`
      );
    })
  );
}

function renderDetail(entry: SelectionEntry | undefined): React.ReactElement {
  if (!entry) {
    return h(Text, { dimColor: true }, 'Nothing to show. Press tab to switch lists or clear the search.');
  }
  const { item } = entry;
  return h(
    Box,
    { flexDirection: 'column' },
    h(Text, { bold: true, wrap: 'wrap' }, item.title),
    h(Text, null, `Source: ${item.source ?? 'unknown'}`),
    h(Text, null, `Liked: ${item.is_liked > 0 ? 'yes' : 'no'}`),
    h(Text, null, `Score: ${formatScore(item.rank_score)}`),
    h(Text, null, `Summary: ${item.summary ?? '-'}`),
    h(Text, null, `Curator comment: ${item.curator_comment ?? '-'}`),
    h(Text, { color: 'cyan', wrap: 'wrap' }, `URL: ${item.url}`)
  );
}

function ReviewApp({ input, onConfirm }: ReviewAppProps): React.ReactElement {
  const { exit } = useApp();
  const [entries, setEntries] = useState<SelectionEntry[]>(input.entries);
  const [pane, setPane] = useState<ReviewPane>(PANE_SELECTED);
  const [cursor, setCursor] = useState(0);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState('');

  const selectedIndexes = visibleIndexes(entries, PANE_SELECTED, '');
  const poolIndexes = visibleIndexes(entries, PANE_POOL, query);
  const activeIndexes = pane === PANE_SELECTED ? selectedIndexes : poolIndexes;
  const position = clampCursor(cursor, activeIndexes.length);
  const focusedIndex = activeIndexes[position];
  const focusedEntry = focusedIndex === undefined ? undefined : entries[focusedIndex];
  const selectedCount = countSelected(entries);
  const canConfirm = selectedCount === input.targetCount;

  function moveCursor(next: number): void {
    setCursor(clampCursor(next, activeIndexes.length));
    setMessage('');
  }

  function switchPane(): void {
    setPane(pane === PANE_SELECTED ? PANE_POOL : PANE_SELECTED);
    setCursor(0);
    setMessage('');
  }

  function changeQuery(next: string): void {
    setQuery(next);
    setCursor(0);
  }

  function confirm(): void {
    if (!canConfirm) {
      setMessage(`Select exactly ${input.targetCount} item(s) to confirm (currently ${selectedCount}).`);
      return;
    }
    onConfirm(entries);
    exit();
  }

  function handleSearchKey(char: string, key: Key): void {
    if (key.return) {
      setSearching(false);
      return;
    }
    if (key.escape) {
      setSearching(false);
      changeQuery('');
      return;
    }
    if (key.backspace || key.delete) {
      changeQuery(query.slice(0, -1));
      return;
    }
    if (char && !key.ctrl && !key.meta) {
      changeQuery(query + char);
    }
  }

  function handleReorder(direction: ReviewDirection): void {
    if (focusedIndex === undefined || !entries[focusedIndex].selected) return;
    const neighbour = neighbourSelectedIndex(entries, focusedIndex, direction);
    if (neighbour === null) return;
    setEntries(moveEntry(entries, focusedIndex, neighbour));
    setCursor(position + direction);
    setMessage('');
  }

  useInput((char, key) => {
    if (searching) {
      handleSearchKey(char, key);
      return;
    }
    if (key.escape || char === KEY_QUIT) {
      exit();
      return;
    }
    if (key.return) {
      confirm();
      return;
    }
    if (key.upArrow || char === KEY_UP) {
      moveCursor(position - 1);
      return;
    }
    if (key.downArrow || char === KEY_DOWN) {
      moveCursor(position + 1);
      return;
    }
    if (key.tab) {
      switchPane();
      return;
    }
    if (char === KEY_SEARCH) {
      setSearching(true);
      return;
    }
    if (char === KEY_TOGGLE && focusedIndex !== undefined) {
      setEntries(toggleEntry(entries, focusedIndex));
      setMessage('');
      return;
    }
    if (char === KEY_REORDER_UP) {
      handleReorder(REVIEW_UP);
      return;
    }
    if (char === KEY_REORDER_DOWN) {
      handleReorder(REVIEW_DOWN);
    }
  });

  const searchLine = searching || query.length > 0 ? `Search: ${query}${searching ? '_' : ''}` : '';

  return h(
    Box,
    { flexDirection: 'column' },
    h(Text, { bold: true }, `Weekly selection review: ${input.week}`),
    h(
      Text,
      { color: canConfirm ? 'green' : 'yellow' },
      `Selected ${selectedCount} of ${input.targetCount} required`
    ),
    h(
      Box,
      { flexDirection: 'row', marginTop: 1 },
      h(
        Box,
        { flexDirection: 'column', width: LIST_WIDTH, borderStyle: 'single', paddingX: 1 },
        h(Text, { bold: pane === PANE_SELECTED }, `Selected (${selectedIndexes.length})`),
        renderList(entries, selectedIndexes, position, pane === PANE_SELECTED)
      ),
      h(
        Box,
        { flexDirection: 'column', width: LIST_WIDTH, borderStyle: 'single', paddingX: 1 },
        h(Text, { bold: pane === PANE_POOL }, `Pool (${poolIndexes.length})`),
        renderList(entries, poolIndexes, position, pane === PANE_POOL)
      ),
      h(
        Box,
        { flexDirection: 'column', flexGrow: 1, borderStyle: 'single', paddingX: 1 },
        renderDetail(focusedEntry)
      )
    ),
    searchLine ? h(Text, { color: 'magenta' }, searchLine) : null,
    message ? h(Text, { color: 'red' }, message) : null,
    h(Text, { dimColor: true }, KEY_HELP)
  );
}

/**
 * Opens the interactive selection review. Resolves with the edited entries when the reviewer
 * confirms, or `null` when they cancel (or the terminal exits).
 */
export function runSelectionReviewTui(input: ReviewTuiInput): Promise<SelectionEntry[] | null> {
  return new Promise((resolve, reject) => {
    let confirmed: SelectionEntry[] | null = null;
    const instance = render(
      h(ReviewApp, {
        input,
        onConfirm: (entries: SelectionEntry[]) => {
          confirmed = entries;
        },
      })
    );
    instance.waitUntilExit().then(() => resolve(confirmed), reject);
  });
}
