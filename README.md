# MotionVideo CLI

Search [MotionVideo](https://motionvideo.xyz), read creator-shared prompts and prepare credited remix briefs. The executable calls the [public catalog API](https://motionvideo.xyz/docs/api) directly. No account, model key, background server or runtime dependencies.

## Install from a checkout

Use Node.js 22.12+ and Bun 1.4 for development. The packed CLI only needs Node.

```sh
git clone https://github.com/motionvideohq/motionvideo-cli
cd motionvideo-cli
bun install --frozen-lockfile
npm install -g "$(npm pack --silent)"
motionvideo --help
```

## Examples

```sh
motionvideo search charts --color teal,blue -n 5
motionvideo search --model Gemini --creator @xpg0970 --offset 0 --json
motionvideo search -c product-ui --type prompt --sort newest --fields total,videos
motionvideo get stephanlivera-df17a2
motionvideo get stephanlivera-df17a2 --prompt > prompt.txt
motionvideo remix stephanlivera-df17a2 -d '15 seconds, vertical, teal'
motionvideo categories
motionvideo directory --section skills --filter remotion --sort stars
motionvideo directory -s studios -n 5
motionvideo overview --json
motionvideo filters
```

Use a slug from `search` if an example is no longer listed. `remix` prepares text, not a video. If the creator didn't share a prompt, the brief links to the visual reference instead. `get --prompt` exits with an error rather than printing a substitute.

Use `motionvideo <command> --help` for options. Repeat a list filter or separate values with commas; combine different filters to narrow results. `--color-match all` requires every selected color. Search pages hold 1–50 videos, directory pages 1–100 entries. `--offset` skips matches. `directory` defaults to tools; `studios` selects the Studio category under creatives. `filters` shows the current categories, models, colors and section filters.

`--json` prints one JSON object. `--fields` takes comma-separated top-level keys and implies JSON. Errors go to stderr. Exit status: 0 success (including empty searches), 1 unavailable data or network error, 2 invalid arguments or rejected filters.

## Develop

```sh
bun run dev search charts
bun run typecheck
bun run test
bun run build
node dist/run.js overview
```

Tests run the built executable against a local HTTP fixture. Set `MOTIONVIDEO_SITE_URL` to a trusted development site to change the API base. Requests time out after ten seconds.
