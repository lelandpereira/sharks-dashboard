# Test tools

These run a copy of the dashboard's page in headless Chromium, against a folder of data files, so a
change can be checked before it is published: what every view shows before and after, what each
tab downloads, and what the tooltips say. They need Node, Playwright with its Chromium (not listed
in `package.json`: use the one already installed where you run them) and d3:

```bash
cd tools && npm ci
```

Each tool takes:

- `PAGE_DIR`: a folder holding the page's fourteen files, such as `../page`, or a copy with your change.
- `DATA_DIR`: a folder holding one `<id>.json` per data file, the 42 Sharks and league files at least,
  named as the artifact names them (`skaters.json`, `skatersArchive.json`, `kValues.json`, …). To
  check another team, add its `team<ABBR>.json` and pass `--params '{"team":"TOR"}'`. `build_data.py` and
  `build_dev.py` write files named this way; `fit_k.py` takes the name to write, so give it
  `kValues.json`. You can also download the uploaded files from the artifact.

## The tools

- `run.js`: render the page once, in every tab, and save what it shows to a JSON file: the text of
  every drawing, every marked figure, and any errors. Options pick the season and Raw or Adjusted
  (`--params`), the tabs, the window width, buttons to click, every skater in a list (`--each`),
  tooltips to read (`--hover`), calcs to save whole (`--dump`) and screenshots (`--shots`). Its
  first lines list them.

  ```bash
  node run.js ../page DATA_DIR out.json --params '{"season":"2024","xg":"adj"}'
  ```

- `figdiff.py`: compare two files from `run.js` and list each figure that changed, old → new. Its
  first line counts the changes and, of those, the ones where a number moved; a change of words
  alone moves none.

  ```bash
  python3 -I figdiff.py before.json after.json
  ```

- `range_check.js`: drive the game-range slider on the Skaters, Goalies and Lines tabs and check it:
  Season and Last 10 give the calcs' own rows, a range dragged to the last 10 games matches the
  Last 10 preset field for field, a custom range's games played, goals, points, GSAx and line minutes
  equal sums of the game files, range numbers carry no data marks, and a drag step stays under 100 ms.

  ```bash
  node range_check.js ../page DATA_DIR '{"team":"TOR"}'
  ```

- `compare.sh`: both of the above for every view: each season in Raw and in Adjusted, Last 10 on
  the Skaters tab, and every skater on the Player tab for this season and the latest past one. It
  reads the seasons from `goaliesArchive.json`. It prints one `figdiff.py` line per view and keeps
  every file in `OUT_DIR`. A full run takes several minutes.

  ```bash
  ./compare.sh BEFORE_PAGE_DIR AFTER_PAGE_DIR DATA_DIR OUT_DIR
  ```

- `loads.js`: open the page, then each tab in turn, and print one line per step: the data files it
  fetched for the first time, their size in KB, and the slowest calcs and drawings.

  ```bash
  node loads.js ../page DATA_DIR
  ```

- `open.js` serves the page and data to the browser for `run.js` and `loads.js`; `shim.js` stands in
  for the dashboard type's runtime.

## What they can't tell you

`shim.js` is not the real runtime. It copies the rules that have caught this page out before (its
header lists them) and no others, so a page can pass here and still fail in the viewer: one did,
when a calc listed the same input twice. After publishing, open the dashboard and check the viewer's
own report as well.
