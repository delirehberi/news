import type { CommandContext } from '../cli.ts';
import { excludeUsedStories } from '../domain/history.ts';
import { rankWeekly, type RankedCandidate } from '../domain/rank.ts';
import { rebuildSelection, type SelectionEntry } from '../domain/selectionEdit.ts';
import { fileExists, getWeekPaths, readJson, writeJsonAtomic } from '../lib/paths.ts';
import { createWorkerClient, type WorkerClient } from '../lib/workerClient.ts';
import type { WeeklySelection } from './select.ts';

export interface ReviewTuiInput {
  week: string;
  targetCount: number;
  entries: SelectionEntry[];
}

/** Resolves with the edited entries on confirm, or `null` when the reviewer cancels. */
export type ReviewTuiRunner = (input: ReviewTuiInput) => Promise<SelectionEntry[] | null>;

export interface ReviewCommandOptions {
  /** Keep the automatic selection without opening the interactive review. */
  accept?: boolean;
}

export interface ReviewCommandDeps {
  workerClient?: WorkerClient;
  runTui: ReviewTuiRunner;
  isInteractive: boolean;
  outRoot?: string;
  now?: () => Date;
  stdout?: (msg: string) => void;
}

function assertExactSelectionCount(entries: readonly SelectionEntry[], targetCount: number): void {
  const selectedCount = entries.filter((entry) => entry.selected).length;
  if (selectedCount !== targetCount) {
    throw new Error(
      `Select exactly ${targetCount} item(s) to confirm the weekly selection (currently ${selectedCount}).`
    );
  }
}

/**
 * Builds the review entries: the auto-selected items first (in their stored order), followed by
 * every other eligible candidate for the week as the unselected pool, ranked by score.
 */
async function buildReviewEntries(
  selection: WeeklySelection,
  workerClient: WorkerClient,
  week: string,
  signal: AbortSignal
): Promise<SelectionEntry[]> {
  const [candidates, used] = await Promise.all([
    workerClient.getCandidates(week, signal),
    workerClient.getUsedStories(week, signal),
  ]);
  const { eligible } = excludeUsedStories(candidates, used);
  const selectedUrls = new Set(selection.items.map((item) => item.url));
  const pool: RankedCandidate[] = rankWeekly(eligible, eligible.length).filter(
    (item) => !selectedUrls.has(item.url)
  );
  return [
    ...selection.items.map((item) => ({ item, selected: true })),
    ...pool.map((item) => ({ item, selected: false })),
  ];
}

/**
 * Interactive (or `--accept`) review of `out/<week>/selection.json`. Refuses when `script.md`
 * already exists, and never writes on cancel. Returns the saved selection, or `null` on cancel.
 */
export async function runReviewCommand(
  ctx: CommandContext,
  options: ReviewCommandOptions,
  deps: ReviewCommandDeps
): Promise<WeeklySelection | null> {
  const stdout = deps.stdout ?? ((msg: string) => console.log(msg));
  const nowFn = deps.now ?? (() => new Date());
  const paths = getWeekPaths(ctx.week, deps.outRoot);
  const targetCount = ctx.env.VIDEO_ITEM_COUNT;

  if (await fileExists(paths.scriptMd)) {
    throw new Error(
      `${paths.scriptMd} already exists; the selection for ${ctx.week} is locked. Remove script.md to review again.`
    );
  }
  if (!(await fileExists(paths.selectionJson))) {
    throw new Error(
      `No selection found at ${paths.selectionJson}. Run "select --week ${ctx.week}" first.`
    );
  }

  const selection = await readJson<WeeklySelection>(paths.selectionJson);

  if (options.accept) {
    const entries = selection.items.map((item) => ({ item, selected: true }));
    assertExactSelectionCount(entries, targetCount);
    const saved = rebuildSelection(selection, entries, nowFn());
    await writeJsonAtomic(paths.selectionJson, saved);
    stdout(`Kept ${saved.selected_count} selected item(s) for ${ctx.week} -> ${paths.selectionJson}`);
    return saved;
  }

  if (!deps.isInteractive) {
    throw new Error(
      'review needs an interactive terminal. Re-run with --accept to keep the automatic selection.'
    );
  }
  const workerClient =
    deps.workerClient ??
    createWorkerClient({
      baseUrl: ctx.env.NEWS_API_BASE_URL,
      ingestionSecret: ctx.env.INGESTION_SECRET,
    });

  const entries = await buildReviewEntries(selection, workerClient, ctx.week, ctx.signal);
  const edited = await deps.runTui({ week: ctx.week, targetCount, entries });
  if (edited === null) {
    stdout(`Review cancelled; ${paths.selectionJson} was not changed.`);
    return null;
  }

  assertExactSelectionCount(edited, targetCount);
  const saved = rebuildSelection(selection, edited, nowFn());
  await writeJsonAtomic(paths.selectionJson, saved);
  stdout(`Saved ${saved.selected_count} selected item(s) for ${ctx.week} -> ${paths.selectionJson}`);
  return saved;
}
