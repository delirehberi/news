import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLI_COMMANDS, parseCliArgs, type CommandContext } from '../cli.ts';
import { validateEnv } from '../config/env.ts';
import type { SelectionEntry } from '../domain/selectionEdit.ts';
import { getWeekPaths, readJson, writeJsonAtomic, writeTextAtomic } from '../lib/paths.ts';
import type { UsedStoryIdentity, WeeklyCandidateRow, WorkerClient } from '../lib/workerClient.ts';
import { runReviewCommand, type ReviewTuiRunner } from './review.ts';
import type { WeeklySelection } from './select.ts';

const WEEK = '2026-W42';
const TARGET_COUNT = '2';
const FIXED_NOW = new Date('2026-10-19T15:00:00.000Z');

function makeCandidate(overrides: Partial<WeeklyCandidateRow> = {}): WeeklyCandidateRow {
  return {
    week: WEEK,
    url: 'https://example.com/story-1',
    article_id: 'art-1',
    title: 'Story One',
    source: 'hackernews',
    summary: 'Summary of story one',
    image_url: null,
    is_liked: 0,
    follower_likes: 0,
    importance_score: 2.0,
    source_count: 1,
    seen_count: 1,
    cluster_id: null,
    captured_at: '2026-10-18 03:00:00',
    ...overrides,
  };
}

function makeMockWorkerClient(
  candidates: WeeklyCandidateRow[],
  used: UsedStoryIdentity[] = []
): WorkerClient {
  return {
    getCandidates: vi.fn().mockResolvedValue(candidates),
    getUsedStories: vi.fn().mockResolvedValue(used),
    getEdition: vi.fn().mockResolvedValue(null),
    putEdition: vi.fn(),
    triggerSnapshot: vi.fn(),
  };
}

function makeSelection(items: WeeklySelection['items']): WeeklySelection {
  return {
    week: WEEK,
    selected_at: '2026-10-18T00:00:00.000Z',
    total_candidates: items.length + 1,
    selected_count: items.length,
    excluded_used: [],
    items,
  };
}

describe('src/commands/review.ts', () => {
  let outRoot: string;
  let ctx: CommandContext;
  let paths: ReturnType<typeof getWeekPaths>;
  const selectedA = makeCandidate({ url: 'https://example.com/a', title: 'A', importance_score: 9 });
  const selectedB = makeCandidate({ url: 'https://example.com/b', title: 'B', importance_score: 8 });
  const poolC = makeCandidate({ url: 'https://example.com/c', title: 'C', importance_score: 5 });

  function rankedOf(candidate: WeeklyCandidateRow) {
    return { ...candidate, rank_score: 0 };
  }

  beforeEach(async () => {
    outRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'news-video-review-'));
    paths = getWeekPaths(WEEK, outRoot);
    ctx = {
      week: WEEK,
      env: validateEnv({ INGESTION_SECRET: 'test-secret', VIDEO_ITEM_COUNT: TARGET_COUNT }),
      signal: new AbortController().signal,
    };
  });

  afterEach(async () => {
    await fs.rm(outRoot, { recursive: true, force: true });
  });

  const baseDeps = (overrides: Partial<Parameters<typeof runReviewCommand>[2]> = {}) => ({
    runTui: vi.fn<ReviewTuiRunner>(),
    isInteractive: true,
    outRoot,
    now: () => FIXED_NOW,
    stdout: () => undefined,
    ...overrides,
  });

  it('--accept rewrites selection.json with the auto selection and skips the worker and TUI', async () => {
    await writeJsonAtomic(paths.selectionJson, makeSelection([rankedOf(selectedA), rankedOf(selectedB)]));
    const workerClient = makeMockWorkerClient([selectedA, selectedB, poolC]);
    const deps = baseDeps({ workerClient });

    const saved = await runReviewCommand(ctx, { accept: true }, deps);

    expect(saved?.items.map((item) => item.url)).toEqual([selectedA.url, selectedB.url]);
    expect(saved?.selected_at).toBe(FIXED_NOW.toISOString());
    expect(await readJson<WeeklySelection>(paths.selectionJson)).toEqual(saved);
    expect(workerClient.getCandidates).not.toHaveBeenCalled();
    expect(deps.runTui).not.toHaveBeenCalled();
  });

  it('--accept refuses when the selection size differs from VIDEO_ITEM_COUNT', async () => {
    await writeJsonAtomic(paths.selectionJson, makeSelection([rankedOf(selectedA)]));

    await expect(runReviewCommand(ctx, { accept: true }, baseDeps())).rejects.toThrow(
      `Select exactly ${TARGET_COUNT} item(s)`
    );
    expect((await readJson<WeeklySelection>(paths.selectionJson)).items).toHaveLength(1);
  });

  it('refuses to run when script.md already exists', async () => {
    await writeJsonAtomic(paths.selectionJson, makeSelection([rankedOf(selectedA), rankedOf(selectedB)]));
    await writeTextAtomic(paths.scriptMd, '# existing script\n');
    const deps = baseDeps({ workerClient: makeMockWorkerClient([]) });

    await expect(runReviewCommand(ctx, { accept: true }, deps)).rejects.toThrow(
      'already exists; the selection for 2026-W42 is locked'
    );
    expect(deps.runTui).not.toHaveBeenCalled();
  });

  it('errors clearly when selection.json is missing', async () => {
    await expect(runReviewCommand(ctx, { accept: true }, baseDeps())).rejects.toThrow(
      `Run "select --week ${WEEK}" first.`
    );
  });

  it('fails without a TTY unless --accept is given, and never loads the pool', async () => {
    await writeJsonAtomic(paths.selectionJson, makeSelection([rankedOf(selectedA), rankedOf(selectedB)]));
    const workerClient = makeMockWorkerClient([selectedA, selectedB, poolC]);
    const deps = baseDeps({ workerClient, isInteractive: false });

    await expect(runReviewCommand(ctx, {}, deps)).rejects.toThrow('--accept');
    expect(workerClient.getCandidates).not.toHaveBeenCalled();
    expect(deps.runTui).not.toHaveBeenCalled();
  });

  it('passes selected items first and the unselected eligible pool after, excluding used stories', async () => {
    await writeJsonAtomic(paths.selectionJson, makeSelection([rankedOf(selectedA), rankedOf(selectedB)]));
    const usedD = makeCandidate({ url: 'https://example.com/d', title: 'D' });
    const workerClient = makeMockWorkerClient(
      [selectedA, selectedB, poolC, usedD],
      [{ week: '2026-W41', url: usedD.url, normalized_url: usedD.url, cluster_id: null, title_tr: 'D' }]
    );
    const runTui = vi.fn<ReviewTuiRunner>().mockResolvedValue(null);

    await runReviewCommand(ctx, {}, baseDeps({ workerClient, runTui }));

    const input = runTui.mock.calls[0][0];
    expect(input.targetCount).toBe(Number(TARGET_COUNT));
    expect(input.entries.map((entry) => [entry.item.url, entry.selected])).toEqual([
      [selectedA.url, true],
      [selectedB.url, true],
      [poolC.url, false],
    ]);
  });

  it('cancel leaves selection.json byte-identical', async () => {
    await writeJsonAtomic(paths.selectionJson, makeSelection([rankedOf(selectedA), rankedOf(selectedB)]));
    const before = await fs.readFile(paths.selectionJson, 'utf8');
    const runTui = vi.fn<ReviewTuiRunner>().mockResolvedValue(null);

    const result = await runReviewCommand(
      ctx,
      {},
      baseDeps({ workerClient: makeMockWorkerClient([selectedA, selectedB, poolC]), runTui })
    );

    expect(result).toBeNull();
    expect(await fs.readFile(paths.selectionJson, 'utf8')).toBe(before);
  });

  it('confirm writes the edited entries in their returned order', async () => {
    await writeJsonAtomic(paths.selectionJson, makeSelection([rankedOf(selectedA), rankedOf(selectedB)]));
    const edited: SelectionEntry[] = [
      { item: rankedOf(poolC), selected: true },
      { item: rankedOf(selectedA), selected: false },
      { item: rankedOf(selectedB), selected: true },
    ];
    const runTui = vi.fn<ReviewTuiRunner>().mockResolvedValue(edited);

    const saved = await runReviewCommand(
      ctx,
      {},
      baseDeps({ workerClient: makeMockWorkerClient([selectedA, selectedB, poolC]), runTui })
    );

    expect(saved?.items.map((item) => item.url)).toEqual([poolC.url, selectedB.url]);
    expect((await readJson<WeeklySelection>(paths.selectionJson)).items.map((item) => item.url)).toEqual([
      poolC.url,
      selectedB.url,
    ]);
  });

  it('confirm with the wrong selection size throws and leaves selection.json unchanged', async () => {
    await writeJsonAtomic(paths.selectionJson, makeSelection([rankedOf(selectedA), rankedOf(selectedB)]));
    const before = await fs.readFile(paths.selectionJson, 'utf8');
    const runTui = vi.fn<ReviewTuiRunner>().mockResolvedValue([{ item: rankedOf(selectedA), selected: true }]);

    await expect(
      runReviewCommand(ctx, {}, baseDeps({ workerClient: makeMockWorkerClient([selectedA, selectedB]), runTui }))
    ).rejects.toThrow(`Select exactly ${TARGET_COUNT} item(s)`);
    expect(await fs.readFile(paths.selectionJson, 'utf8')).toBe(before);
  });
});

describe('review CLI wiring', () => {
  it('registers review as a command and parses --accept only for review', () => {
    expect(CLI_COMMANDS).toContain('review');
    expect(parseCliArgs(['review', '--week', WEEK, '--accept'], FIXED_NOW)).toMatchObject({
      command: 'review',
      week: WEEK,
      accept: true,
    });
    expect(parseCliArgs(['review', '--week', WEEK], FIXED_NOW).accept).toBeUndefined();
    expect(() => parseCliArgs(['select', '--week', WEEK, '--accept'], FIXED_NOW)).toThrow(
      '--accept is only valid with the review command.'
    );
  });
});
