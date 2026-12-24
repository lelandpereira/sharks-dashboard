# Sharks dashboard

A personal San Jose Sharks stats dashboard, published as a claude.ai artifact:
https://claude.ai/artifact/4aLUep1TV94d9jt84sPyHs (made from the "Data" dashboard type). This repo
holds the scripts that build its data, a copy of its page code and the tools that test the page
before it is published. `README.md` documents every script and data file: read it before changing
`build_data.py`, `build_dev.py` or `fit_k.py`.

## What the owner cares about

- **This season.** The owner almost never looks at past seasons. They must keep working, but put
  the effort, the defaults and the checks into the current one.
- **Concise, nothing lost.** Show each figure once. When reorganizing, keep every number that was
  on the page (check with `tools/inventory.py`). Method notes: one line on screen, the rest
  under "How to read this" (`<details class="sj-how">`).
- **Numbers trace to source counts.** The scripts filter and count. The page works out every rate,
  share, percentile and shrunk estimate itself.
- **Credit every source** where its numbers appear ("Data: MoneyPuck.com", NHL EDGE, NHL).
  MoneyPuck's data is free for non-commercial use with credit.
- **No outside model data without permission.** HockeyStats.com's WAR is free to view, but its
  terms forbid scraping and republishing without written permission. The owner emailed them on
  2026-12-18 to ask. Don't add WAR, or fetch anything from that site, until the owner says
  permission was granted and on what terms.
- **Nothing goes live unseen.** Before publishing a page change, send the owner before/after
  screenshots of the tabs it touches and wait for a yes.
- Page text uses Canadian spelling (defence, offence) and plain words.

## Layout

- `build_data.py`: the current season's data files (run daily) and the `Archive` files for past
  seasons (run once).
- `build_dev.py`: the Development tab's history (run once).
- `fit_k.py`: shrinkage constants (refit by hand).
- `build_news.py`: the News tab's posts and articles (run hourly).
- `page/`: the fifteen page files, exactly as the artifact serves them. Keep them in step with the
  live artifact.
- `tools/`: local test tools (see `tools/README.md`). Set them up with `cd tools && npm ci`.
  Playwright and Chromium come preinstalled in cloud sessions; don't install them.

## The artifact

- Slug `1cf2f69f-47c0-4f4a-a736-847fb7451662`. Its read mode is **public** (anyone with the
  link), so every write must pass `shared_live: "public"`.
- It is made from the Data type, so the page is **not** published with `publish_version` or
  `edit_version`. Each page file is a database document `files/<name>` holding `{"text": "..."}`,
  written with the claude-artifacts `db_write_files` tool.
- Other documents:
  - `datasets/<id>`: one for each of the 74 data files (42 Sharks and league files, 31
    `team<ABBR>` files, and `news`); its `source.url` points at an uploaded file.
  - `dash/meta` and `dash/params`.
  - Leave all of these alone when you change the page.
- **Size limit:** 256 KiB per document after JSON escaping. `index.html` is already about 240 KiB
  escaped. Put new code in a new `.js` file loaded with `<script src>` after the others, as
  `skaters.js`, `goalies.js` and `range.js` are. Those later files share the helpers on `window.sj`.
- Read the type's own reference (`describe_type`, and its `one-writer.md` and `features.md`)
  before any structural change.

## How the page works (rules that have bitten before)

- **One writer.** The page declares `<meta name="dash-one-writer">`.
  - Each `data-draw` element is written only by its drawing, and is stored empty or as "—" in the
    HTML.
  - Outside a drawing, scripts may set only `class`, `style`, `hidden`, `open`, `disabled`,
    `checked`, `selected`, `value`, `tabindex` or `aria-*`.
- **Hidden drawings wait.** A drawing inside `[hidden]` does not run. The runtime draws it when it
  is shown.
- **View switches.**
  - A `.sj-seg[data-group=G]` button sets `aria-pressed` and toggles `hidden` on every
    `[data-G-only]`.
  - It then redraws `SEG_DRAWS[G]` (in `index.html`) or `window.sjSegDraws[G]` (in the other
    files).
  - `data-lens` on a switch makes `tools/run.js` visit every one of its views.
- **URL params.**
  - `season`.
  - `team`: the picked team's abbreviation; empty for the Sharks, the default.
  - `xg`: Raw or Adjusted on every tab but the Overview. Raw by default.
  - `ovxg`: the Overview's own switch. Adjusted by default.
- **Team picker (`teams.js`).** It loads before `calcs.js` and wraps `dash.calc`, `dash.data` and
  `dash.draw`.
  - With the Sharks picked, every calc keeps its own inputs, so the Sharks' downloads and numbers
    are exactly what they were without the picker. Keep it that way: `tools/compare.sh` against
    the previous page must still print "a number moved in 0".
  - With another team picked, each calc that reads a Sharks file reads the same table from
    `team<ABBR>` instead. Calcs ending in `Past` are left alone. The shift-chart calcs
    (`competition`, `lineGames`) return no rows, and CSS hides the figures marked `data-shift`
    except their heading and their "Sharks only for now" note.
  - Page code asks `sjTeam.code()`, `sjTeam.isHome()` and `sjTeam.info()` (place, name, full,
    possessive, time zone) rather than writing "SJS" or "Sharks". Static text that names the team
    is a `<span data-draw="teamName" data-part="...">—</span>`. Don't use `data-field` for that:
    the runtime reads `data-field` as a number tied to a data source.
  - Calc titles and descriptions say "Sharks"; `teams.js` rewrites them for the picked team.
- **Game range (`range.js`).** One two-handle slider, with Season and Last 10 presets, on the
  Skaters, Goalies and Lines tabs.
  - The range is page state, not a URL param: a param would re-run every calc that reads
    `dash.params()` on each step of a drag. It resets on reload and on a season or team change.
  - Season and Last 10 show the calcs' own rows (`players` season and last10 rows, `goalieStats`,
    `goalieTrend`, `units`), so those numbers and their data marks are unchanged. Any other range is
    added up in the page from the per-game files with the calcs' own code (`window.sjCalc.playersOf`
    and `pdoWatchOf` take the range). Those rows have `range: true` and no row in a calc, so their
    numbers are left unmarked (`markOf` in `index.html`; tables key them so no calc row matches).
  - Season totals only: NHL EDGE zone time and skating, discipline, competition, chances by danger,
    and goalies' 5v5 SV% and HD GSAx. Each such view has a `[data-ranged]` note.
  - Lines over a range come from `lineGames` (both teams' shift charts), so the Sharks only; for
    other teams the Lines slider is `data-shift`.
  - `rangeSlider` and `rangeWords` are the drawings; `sjRange.*` gives drawings their rows.
- **Where each tab lives.**
  - `index.html` holds the shell, the Team, Skaters, Player and Lines lists, and shared helpers.
  - Overview: `overview.js`. Shots: `shots.js`, `mix.js`. Skaters zone time: `skaters.js`.
  - Development: `dev.js`. Lines detail: `danger.js`, `linegames.js`, `competition.js`.
  - News: `news.js`. Goalies: `goalies.js`. Game range: `range.js`. Calcs: `calcs.js`. Styles: `sj.css`.
- **Tab height.** `.sj-tabpanel:not([hidden])` has `min-height: 100vh`. A screenshot tool that
  grows the viewport must measure the last block's bottom, not the panel's.

## Changing the page

1. **Edit** `page/`.
2. **Check locally** with `tools/` (see `tools/README.md`). You need the data files: download
   them from the artifact, or build them (the team files only to check another team).
   - `run.js` visits every view.
   - `compare.sh` lists every figure before and after.
   - `inventory.py` proves no figure was lost in a reorganization.
   - `loads.js` shows what each tab downloads.
3. **Check in the real runtime.** `tools/shim.js` is not the real runtime, and pages have passed
   there and failed in the viewer. Use the artifact-emulator skill to open the page under the Data
   type's runtime. Confirm that every view draws and nothing throws, and take full-tab screenshots
   before and after.
4. **Show the owner** the before/after screenshots. Publish only on a yes.
5. **Publish.**
   1. Run `db_list` on collection `files` with `as_file: true` to get each file's live version.
      Check that the live text equals what you started from.
   2. Write each changed file as `{"text": ...}` JSON into `.publish/` in the repo. It is
      gitignored, and `db_write_files` may refuse files under `/tmp`.
   3. Make one `db_write_files` call: `ifVersion` for each existing file, none for a new one, and
      `shared_live: "public"`.
   4. Delete `.publish/`.
6. **Verify.**
   - Run `db_list` again and compare the live files with `page/`.
   - Read `data/users/<owner id>/check` (`db_whoami` gives the id). `passed` is good. `failed` lists
     what broke. `not_shown` only means the owner's tab is hidden.
   - Read `.../runs` beside it. It exists only while something is wrong.
7. **Commit** `page/` with a message that says what the owner will see.

## Data refresh

- **What runs.** The scheduled task "Sharks dashboard daily refresh" runs at 6:59 AM Eastern. It
  runs `build_data.py` from the git commit named in its prompt, uploads only the files whose
  bytes changed (the 31 team files included) and points their datasets at the new uploads. It
  never touches the page. The build takes about seven minutes.
- **Where it gets the script.** It runs in the `sharks-dashboard` cloud environment and clones
  this repo without a login. It fetches the pinned commit by its hash
  (`git fetch --depth 1 origin <sha>`) and runs only `build_data.py` from it.
  - A scheduled session starts with no checkout and can't attach a repository. That is why this
    repo is **public**: keep it that way, or the refresh can't fetch its script.
  - An older copy of the task, reading from `lelandpereira/hello.rb`, is switched off. Don't turn
    it back on alongside the new one.
- **After changing `build_data.py`:** commit and push. Then, with the owner's OK, point the task's
  prompt at the new commit, or it keeps running the old script.
- **Cloud environment `sharks-dashboard`.** It allows the hosts below. Its setup script runs
  `npm ci` in `tools/`.
- **Hosts the scripts need:** `api-web.nhle.com`, `api.nhle.com`, `moneypuck.com`,
  `peter-tanner.com`, `www.nhl.com`. Run them as
  `SSL_CERT_FILE=/root/.ccr/ca-bundle.crt python3 -I build_data.py OUT_DIR`.
- **News.** A second scheduled task, "Sharks news refresh", runs `build_news.py` from the commit named in its prompt and
  replaces only the `news` file. After changing `build_news.py`, point that task at the new commit, with the owner's OK.
  - It runs in the "hello.rb NHL data" cloud environment, which allows `public.api.bsky.app` and `sanjosehockeynow.com`.
  - The tab's Refresh button is a link to the task's page (Run now), shown to the owner only. A page can't start the task
    itself: Claude doesn't offer this account's pages the Claude Code Remote connector (tried 2026-12-24).
  - The owner won't pay for X, so posts come from Bluesky only.
- **The "Updated …" header** shows the oldest `updated.at` of the datasets the page loads.

## Known issues

- On the Lines tab, the game-by-game summary (`lgSummary`) shrinks by about 54px when data
  refreshes. It's minor, and unfixed.
