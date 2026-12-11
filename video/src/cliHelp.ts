/**
 * Shared CLI usage text for `cli.ts --help`.
 * Keep the `review` command and `--accept` option documented here.
 */
export function formatHelpText(): string {
  return [
    'Usage: cli.ts <command> [--week YYYY-Www] [--help]',
    '',
    'Commands:',
    '  select      Fetch and rank weekly candidates into out/<week>/selection.json',
    '  review      Interactively review and edit out/<week>/selection.json (refused once script.md exists)',
    '  translate   Translate selected stories into Turkish and save draft edition',
    '  capture     Capture full-page screenshots and element maps into out/<week>/pages/',
    '  script      Generate Turkish narration script (script.json + editable script.md)',
    '  approve     Validate edited script.md and lock weekly edition as approved (page stays private)',
    '  voice       Synthesize ElevenLabs Turkish audio and word alignments per segment',
    '  render      Bundle Remotion composition and render video.mp4 + thumbnail.png',
    '  upload      Upload rendered video/thumbnail to YouTube and set edition published (page goes live)',
    '  auth        Run one-time loopback YouTube PKCE OAuth flow',
    '  shorts-script   Draft editable shorts.md from an approved weekly edition',
    '  shorts-capture  Capture selected article pages at mobile width and 3x scale',
    '  shorts-voice    Synthesize each short with fixed CTA (requires upload.json)',
    '  shorts-render   Render vertical MP4s and covers (use --mock for mock voice)',
    '  shorts-posting  Write manual posting notes with the full-video link',
    '',
    'Options:',
    '  --week <YYYY-Www>  Target ISO week (defaults to previous ISO week in UTC)',
    '  --mock             Use deterministic mock synthesis in voice command',
    '  --allow-cards      Let render proceed when no story has a screenshot or image',
    '  --accept           With review, keep the automatic selection without the interactive TUI',
    '  -h, --help         Show this help message',
    '',
    'Selection review keys (review / make video-prepare):',
    '  up/down or j/k move · tab switch list · space toggle · u/d reorder selected',
    '  / search pool · enter confirm · esc/q cancel',
    '  Skip the TUI with --accept, or ACCEPT=1 on make video-prepare.',
  ].join('\n');
}
