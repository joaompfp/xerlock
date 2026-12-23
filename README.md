<img src="docs/logo.svg" width="72" alt="XERlock: a magnifying glass whose lens is a padlock, with schedule bars inside" align="left">

# XERlock

![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue) ![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-3776AB) ![Vue 3](https://img.shields.io/badge/vue-3-42b883) ![Self-hosted](https://img.shields.io/badge/self--hosted-yes-8250df)

**Review a contractor's programme in full - without a P6 or Project licence.** Upload a P6 `.xer`
or P6 XML export, a Microsoft Project XML file or a `.mpp` and get
an interactive Gantt chart, a critical-path network diagram, configurable DCMA-14-style schedule
quality checks, calendar and raw-table inspection, progress tracking, and snapshot comparison -
everything a planner needs to review a schedule in detail, without the file leaving your computer.

The review never changes the file. When a reply needs a file instead of a letter, XERlock writes
a **working copy**: the same `.xer` with a listed set of edits (rename, duration, constraint,
logic, a P6 notebook note, insert, delete or dissolve an activity), and a manifest carrying the two SHA-256 hashes and a line diff that
proves every other line is the source's own. It never modifies, never re-saves and never stores
the file you loaded. **Files are parsed in your browser and never uploaded** - in the hosted
build and the standalone build alike. The one exception is a Microsoft Project `.mpp`, which
needs Java to read: the hosted build sends that format alone to its server, which converts it in
memory and discards it (see [Where your file is parsed](#where-your-file-is-parsed)).

It is also, you will have noticed, a detective. Every programme arrives with a story - "the
critical path runs through commissioning", "we are on track for practical completion" - and
the clues are all in the file: a lag doing the work of a missing activity, a holiday quietly
removed from a calendar, an actual date that moved between two updates, a constraint
propping up a finish date. XERlock doesn't take the narrative's word for it. It reads the
evidence and shows its working. *Elementary* - though, unlike the original, it cites its
sources: every calculation is documented against the standard it follows in
[docs/METHODOLOGY.md](docs/METHODOLOGY.md).

**Try it in your browser: <https://joaompfp.github.io/xerlock/>** - nothing to install, and
your `.xer` never leaves your computer: it is parsed on your own machine, not uploaded. One
click loads a sample data-centre fit-out.

Built for project controls professionals: the checks follow the DCMA 14-Point Assessment (the Baseline Execution Index, point 14, needs a baseline, so it is computed in Compare against the earlier file), the
critical path follows P6's own definitions (AACE 49R-06), and every computed figure is either
P6's own value read from the file or recomputed in working time and cross-checked against it.
A CPM engine reschedules the whole programme in memory from its own logic, calendars,
constraints and progress; on the real submissions it was developed against it reproduces every
early and late date and every float P6 stored, and the recomputed Longest Path matches P6's on
every activity. [docs/METHODOLOGY.md](docs/METHODOLOGY.md) gives each figure's definition,
source standard, `.xer` fields, and known deviations.

![Gantt chart](docs/screenshots/gantt.png)
*Critical-path links drawn above the bars - logic never hides behind unrelated activities. Chain
tracing rebuilds an activity's driving path link by link.*

## Features

**The shell** - a sidebar grouping the views as *Programme* / *Analysis* / *Audit*, with
the project, its data date and the Health Check score always in view. Light and dark themes,
both real, with the semantic state colours re-lit per theme so criticality never changes
meaning. Works down to a phone, where the sidebar slides over from a hamburger.

**Gantt Chart** - the primary view
- WBS-hierarchical activity grid with duration, start, finish and **float** columns, float
  colour-coded by the same severity bands as the bars
- Continuous zoom (presets + Ctrl/scroll), drag-pan, fit-to-width, resizable activity column
- Critical-path link overlay drawn *above* bars so logic never hides behind unrelated activities
- Two critical-basis modes: total float at or below the project's own critical threshold, or
  Longest Path - traced through driving links, where a link drives when its relationship free
  float is zero in working time, exactly as P6 defines it
- Progress line, today + data-date markers, weekend shading, filter bar (text/status/critical/constraint/review notes/
  activity codes/date window with 4- and 8-week look-ahead presets from the data date)
- Key dates and periods: your own labelled lines and shaded date ranges (client access,
  shutdowns, permit windows) in muted colours, on screen and on the printout; highlight
  groups dim everything but a named set of activities (save a chain trace as one); free
  text boxes for remarks not tied to one activity
- Saved views: name the chart as it is (zoom, scroll, WBS, filters, chain trace, highlights)
  and step through the views with ‹ › like slides in a review meeting
- Note callouts: click a review note's dot to show it on the chart, drag it where it reads best; it
  stays tied to its bar and is remembered in this browser. On the printout notes become
  numbered markers with the notes listed after the chart
- Float tails: a dashed line off each bar end, proportional to total float, so slack is visible
  in the chart rather than a number to look up
- Baseline ghost bars: with a Compare baseline loaded, every activity draws a hollow bar at its
  baseline position - slips read as horizontal offsets, right in the Gantt
- Docked detail panel (it does not cover the chart): stat tiles, and a **driving chain** showing
  the driving predecessor, this activity, and the driving successor with the link type and lag
  per hop - click a node to walk the chain. What is not driving sits in collapsed lists, each
  link with its relationship free float, so every "driving" label can be checked by hand
- Printout that matches the screen: the Gantt as shown, fitted to the paper width, one sheet at a time with its own header

**Critical Path** - activity-on-node network diagram
![Critical path network](docs/screenshots/critical-path.png)
- Dagre-based DAG layout folded into a "snake" so long chains stay readable
- Scope control: critical chain / + near-critical / full network; expand hidden neighbours on demand
- Nodes are name-led and ranked by position along the driving chain, so the diagram reads as a
  sequence; link type and lag are labelled on each edge (`FS`, `SS +5d`)
- Pan/zoom canvas with the same docked detail panel and jump navigation

**Health Check** - 13 of the 14 DCMA points (BEI is in Compare), plus checks of XERlock's own
![Health check](docs/screenshots/health-check.png)
- DCMA 01-11 and 13 to their published definitions and populations (incomplete work,
  excluding level-of-effort and WBS summaries): logic and dangling ends, leads, lags,
  relationship types, hard constraints, high and negative float, high duration, invalid
  dates, resources, missed tasks, and the **CPLI** computed in working time
- **DCMA 12 (Critical Path Test)**: 600 working days added to the first Longest Path activity
  with work left, the programme rescheduled in memory, and the project finish expected to move
  by the same amount; on failure, the activity where the delay was absorbed. Reported only when
  the **recalculation** reproduces the file's stored dates and float exactly
- **Recalculation matches the file**: a CPM engine with the file's own tool's rules (P6's, or
  Microsoft Project's since 1.3.0) recomputes early/late dates and float and compares them with
  the stored values, activity by activity and field by field - a difference means an edit
  without a reschedule, or a scheduling feature the engine declines to model (resource-dependent
  activities, cross-project links, multiple float paths on P6; manual, split, levelled or
  resource-driven tasks on Project; each refusal says why)
- Plus: out-of-sequence progress on FS, SS and FF links, ALAP constraints on the critical
  path, LOE on the critical path, and a **driving path cross-check** - P6's stored Longest
  Path against the one recomputed from the file's dates, which exposes a schedule that was
  edited and not recalculated
- **P6 scheduling options** shown first (Retained Logic vs Progress Override, float type,
  lag calendar, critical definition, expected finish dates): every date depends on them
- Every check names its source; failures are cards in the state colour, passes collapse into
  a quiet pill strip, and un-checkable items are a footnote with the reason
- **Configurable**: per-check include/exclude, thresholds, targets, and weights (contracts
  differ), defaulting to DCMA's; the weighted score is labelled as XERlock's roll-up, not a
  DCMA figure
- **Contract criteria profiles**: name the client, contract and revision, put a **clause**,
  a **severity** and the **evidence expected** beside each check, and export the whole set
  as one versioned JSON file to reuse across submissions and share with a team. Importing a
  profile replaces every setting at once, and is validated before anything changes
- Every finding is one click away from the activity in the Gantt
- **Health over time**: the same checks on this file and the snapshots saved in this browser, oldest first,
  with the score trend, the checks that changed between updates, and a float ledger that follows one activity
  by its code through them; every row is re-run under the configuration set now, and says so

**Risk simulation** - Monte Carlo on the engine that reproduces the file
- Samples each incomplete activity's remaining duration from a triangular distribution,
  reschedules the network every iteration, and reports **P10 / P50 / P80 / P90**, the mean,
  the histogram, and the probability of meeting the project's target date
- **Tornado**: the largest activities on the baseline Longest Path, one at a time at the
  optimistic and pessimistic factor, with the finish movement in working days
- **Per-activity statistics and drag**, on demand: criticality index, sensitivity and a P10 to P90 finish
  band per activity (this table states its own iterations, seed and factors, separate from the run above),
  and critical path drag for the largest activities on the longest path. Drag is theoretical: the remaining
  duration set to zero with unlimited resources, in days of the project's default calendar, not a saving
  that can be realised. Once computed they also appear as columns in the Activity table (Critical %,
  Sensitivity, Finish P10/P90, Drag; sortable, with a criticality filter), each marked S and with its basis
- **Float paths**: in Recalculate mode the Activity table gains a Path column (1 is the longest path), numbered
  by XERlock's engine; the numbering is not verified against a P6 export that stores `float_path`, and a file
  that does store them says so in the cell's hover
- Seeded and reproducible; runs on this computer, in the same Pyodide worker that parses
  the file. It is XERlock's simulation, not P6's QSRA: durations are independent, and the
  view says so. Runs on a P6 file the recalculation engine reproduces exactly, or, since 1.33.0, on
  the engine's own recalculated dates when the file's stored ones are stale; the results say which basis they ran on

**What-if** - the effect of a change, without making it
- Propose edits - drop an imposed date, change a remaining duration, add or remove a
  relationship - and see the finish before and after, every activity that moves, and which
  activities enter or leave the critical path
- **Fragnets**: propose a few new activities and the relationships that tie them into the network, to price a
  variation or a recovery sequence before anyone builds it. The proposed activities are marked *proposed*, take the
  project's default calendar and carry no constraint or progress; the result says so
- Each edit is validated (unknown activity, duplicate link, a change that creates a logic
  loop is refused with the loop), the copy is rescheduled from the file's own network, and
  the comparison exports as an .xlsx
- **Nothing is written back**: there is no modified schedule to mistake for the programme

**Document** - the programme as an editable document (openCPM's native model)
- Open the loaded `.xer`, a saved document, two CSV tables, or an MS Project XML file; every activity,
  relationship, calendar and WBS element has an identity of its own, whatever the file called it
- Edit with logged operations that are checked whole before anything changes (logic, durations, data date,
  actual dates, percent complete, constraints, WBS, calendar holidays, shared calendar libraries); a refusal
  names the rule and changes nothing; "Changes since opened" compares by identity, so a rename is one change
- Dates shown are XERlock's engine under a stated basis, never the file's; write the result as a `.xer`, CSV
  or MS Project XML, each saying what it does not carry. A Project file opens under P6's rules, not
  Project's own, and says so. Nothing leaves your computer

**Progress** - status-date-anchored monitoring
![Progress view](docs/screenshots/progress.png)
- Milestone tracker with target-vs-forecast variance
- 4/8-week look-ahead window with remaining vs original durations
- Duration-weighted S-curve: planned, earned (original less remaining duration) and forecast,
  anchored to the data date

**Resources** - hours and assignment quantities from a P6 XER
- Monthly and weekly histograms of remaining work, stacked by resource on activity calendars
- Cumulative planned and actual quantities, with a selector for individual resources
- Hours / People switch: average labour crew and peak day in the histogram; cumulative person-days in the S-curve
- Daily capacity flags using dated resource limits and calendars, with optional per-resource overrides
- Catalogue totals and a Resources tab in the activity panel for the original assignment quantities
- Try the synthetic resource example from the Resources view after opening the standard sample

**Calendars** - the check most tools can't do without P6
![Calendar viewer](docs/screenshots/calendars.png)
- Month-by-month browser for every calendar in the file: weekly work patterns, holiday
  exceptions, and - highlighted loudly - **working exceptions**, i.e. dates deliberately marked
  to work that would normally be holidays. Stripped holidays and invented workdays are a classic
  way a programme gets quietly compressed, and they're invisible to date-based checks.
- Full exception register per calendar, plus which calendars are actually assigned to activities

**Raw Tables** - audit-grade file inspection
![Raw table inspector](docs/screenshots/tables.png)
- Every table in the `.xer` exactly as exported (`TASK`, `PROJWBS`, `CALENDAR`, `TASKPRED`,
  UDFs, …) with filter, sort, pagination, and a per-row record view - verify what the submission
  actually contains rather than trusting any tool's interpretation (including this one's)
- Shows P6 version and export date from the file header; correct accented characters even for
  cp1252 exports

**WBS Tree** - roll-up per node
- Critical count, activity count, span and progress for every branch, aggregated from its
  descendants, so a branch's shape reads without expanding it

**Activity panel** - select an activity in the Gantt, Critical path, Health check or Activity table
- Docked under the view like P6's Activity Details: its figures on one line, then Predecessors (left) and Successors
  (right) with relationship type, lag, dates, float and the driving link marked; click a row to walk the programme

**Compare** - diff two `.xer` snapshots
- Leads with the verdict: project finish baseline → current with the day delta, then milestone
  dumbbell chart (baseline ● - ● current per milestone) and a slip tornado of the biggest
  movers - tables below for drill-down
- Date slips, duration edits, float erosion, critical-path churn (with a stability score),
  logic changes, added/removed activities
- **Progress or replanning**: the finish's movement split by the half-step method, between the two files and, in
  a second section, along every saved update of the programme, pair by pair, with the sum said to be a sum of splits
  and not the split of the first file against the last
- **Forensic checks**: actual dates that moved or vanished between updates (as-built history
  should not change), and constraints added, removed or re-dated
- **Snapshot register**: save the current parse in the browser (IndexedDB) and diff
  against it next month - no need to keep old `.xer` files at hand; nothing leaves
  the browser
- Activities matched by code (stable across re-exports), not internal IDs

**Review workflow**
- Attach notes with severity tags (Query / Risk / Logic Issue) to any activity;
  flags show across every view, persisted in your browser per project
- **Notes carry forward across submissions.** A note is tied to the activity's code, so when the
  next draft of the programme is opened its notes are already there. Each note is **Open** or
  **Closed** (you close it, by hand: the app never decides) and remembers the file it was raised
  in and the one that closed it. A note whose activity code is not in the open file is never
  lost: it appears under **Unmatched notes** at the top of the Review page, where you can close
  it, re-link it to another activity, or delete it. The Gantt's Notes filter has Open and
  Closed; closed notes are drawn only while it is set to Any or Closed. Notes stay in this
  browser, matched by project name; they are never uploaded
- Export an annotated Review Report (.xlsx), a full schedule workbook, filtered CSVs, a
  **deterministic assessment report (.docx)**, or the same assessment as a versioned JSON
  document (`.json`) for integrations. The report is written from the figures the Health
  Check shows - every list ordered, no model-written prose - and carries the build version
  that produced it
- The app remembers your last opened file (browser-local) for one-click reopening

## Try it

The **Load the sample project** button on the upload screen loads a synthetic 24-activity
data-centre fit-out (realistic logic, a critical path, negative float, in-progress work) - the
same file ships in [`examples/sample-schedule.xer`](examples/sample-schedule.xer). The link
beside it loads the same project as Microsoft Project would save it
([`examples/sample-schedule.xml`](examples/sample-schedule.xml)).

## P6 XML exports

Since 1.13.0 XERlock reads Primavera P6 XML exports (root element `APIBusinessObjects`) as
well as `.xer`, in both builds. The XML is mapped onto the same tables a `.xer` carries
(`backend/pmxml.py`), so every view, check, the recalculation and the Critical Path Test
work identically; a P6 XML twin of the sample reads exactly as the `.xer` does. Embedded
baselines (`BaselineProject`) open or compare like any other project of the file, and the
raw-table inspector shows the XML's own elements field by field. An export without total
float gets it worked out from each activity's early and late finish, and says so.

## Microsoft Project files

Since 1.2.0 XERlock reads Microsoft Project files too: **Project XML** (File > Save As >
XML) in both builds, and **`.mpp`** (Project 98 to current) on the server, where
[MPXJ](https://www.mpxj.org) converts it to Project XML in memory: this is the only file that is
ever uploaded. The standalone build has no Java, so it asks for the XML. Every view and check works on them; the file's own stored
dates, slack, critical flags, actuals, Baseline 0, constraints and calendars are read, never
recomputed, and the checks that need a P6-only concept say "not checkable" and why. Project
adds its own checks: manually scheduled tasks, logic on summary tasks, elapsed and percentage
lags, inactive tasks. The recalculation and the Critical Path Test run with Project's own
scheduling rules, validated against Project's stored values on MPXJ's test corpus; a file that
rests on a rule the corpus has not validated is compared but keeps the test withheld, and the
Health Check names the rule. [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) ("Microsoft Project
files", "Recalculation of Microsoft Project files") maps every field, check and rule, with the
evidence for each decision.

## Architecture

```
┌──────────────────────────┐   .mpp only    ┌─────────────────────────────┐
│ Vue 3 SPA (Vite)         │ ─────────────▶ │ FastAPI backend              │
│ parses .xer / P6 XML /   │ ◀───────────── │ .mpp -> Project XML (MPXJ),  │
│ Project XML in a Pyodide │  parsed JSON   │ in memory, then discarded    │
│ Web Worker: no upload    │                └─────────────────────────────┘
└──────────────────────────┘
```

- **Engine** ([openCPM](https://github.com/joaompfp/opencpm), pinned in `requirements.txt`): the CPM engine, calendars
  and working-time arithmetic are a separate library, standard library only, and the one source of the scheduling rules
  (`docs/RULES.md` there). XERlock imports it in both places it runs: the server through pip, the browser as the same
  files at the same tag. A rule is changed in openCPM, with its test, and XERlock moves the pin.
- **Parsing** (`backend/*.py`): one Python core, two homes. In the browser (every format except
  `.mpp`) it runs under Pyodide in a Web Worker (`frontend/src/workers/`); on the server it
  serves the `.mpp` that needs Java. `frontend/src/utils/parseSchedule.ts` is the one place that
  chooses, by the file's content.
- **Backend** (`backend/main.py`): FastAPI. One endpoint (`POST /api/upload`) picks the reader
  from the file's content (`backend/schedule.py`): `backend/xer.py` for `.xer`
  `backend/pmxml.py` for P6 XML and `backend/mspdi.py` for Project XML (all standard library only), `backend/mpp.py` with [MPXJ](https://www.mpxj.org) over JPype
  for `.mpp`. `backend/analysis.py` derives what both formats share (driving links, Longest
  Path, CPLI, WBS roll-ups) and returns the full schedule as JSON - activities with
  float/constraints/actuals/codes, the WBS tree, and project stats. **Nothing is persisted
  server-side**; files are parsed and discarded. Each upload is parsed in its own child process
  with a time limit (`backend/isolate.py`), so a file that hangs or crashes a reader ends
  that process, not the server.
- **Scenario analyses** (`backend/scenario.py`, `backend/qsra.py`, `backend/whatif.py`):
  rebuild the engine's input from the parsed structure, check it against the file's stored
  dates, then reschedule for the risk simulation or the what-if sandbox. The app runs them in
  the browser; `POST /api/scenario` exposes the same analyses (`qsra`, `whatif`, `recalculate`, `activitystats`, `redundantlogic`, `halfstep`) to integrations
  ([docs/SCENARIOS.md](docs/SCENARIOS.md)). Nothing is written back.
- **Working copies** (`backend/xerwrite.py`): the one writer. It edits the `.xer`'s own lines,
  cell by cell, keeping every row as the bytes it arrived as, and emits a manifest with the two
  SHA-256 hashes and a line diff. Runs in the browser like the parsers; `POST /api/working-copy`
  exposes it to integrations ([docs/WORKING-COPY.md](docs/WORKING-COPY.md)).
- **Frontend** (`frontend/`): Vue 3 (Options API) + Vite, in strict TypeScript; `src/types/schedule.ts` declares the API contract, and the build fails if it drifts from what the backend returns. No UI framework - hand-rolled CSS on a
  design-token system. The network diagram's layered layout is XERlock's own
  (`src/utils/networkLayout.ts`, linear time);
  [ExcelJS](https://github.com/exceljs/exceljs) and [docx](https://github.com/dolanmiu/docx)
  (both lazy-loaded) generate the Excel and Word exports.
  Annotations and the last-opened file live in `localStorage` only.
- In production, FastAPI serves the built frontend from `frontend/dist/` - a single container
  runs everything. The container carries a headless JRE for MPXJ; running outside it, install
  a Java runtime (`JAVA_HOME`, or `java` on the path) to read `.mpp` files.

## Run locally

Requires Python ≥ 3.10 and Node ≥ 18.

```bash
# backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn backend.main:app --reload --port 8000

# frontend (separate terminal)
cd frontend && npm install && npm run dev
```

Open http://localhost:5173 - the dev server proxies `/api` to the backend on port 8000.

### Test programmes from this machine's disk (developer only)

To load a current programme and its baseline with one click while testing, point the server at a
local JSON file kept **outside the repository**, with a key:

```bash
echo '{"current": "/path/to/current.xer", "baseline": "/path/to/earlier.xer", "key": "a-long-random-string"}' > ~/.config/xerlock/dev-programmes.json
XERLOCK_DEV_PROGRAMMES=~/.config/xerlock/dev-programmes.json .venv/bin/uvicorn backend.main:app --port 8000
```

Open the site once as `http://localhost:5173/#dev=a-long-random-string`: the browser keeps the key and the
dot between the version and the licence in the page footer becomes a button that loads the current programme,
loads the baseline into Compare, and opens Compare (`#dev=` with nothing after it forgets the key). Without the
key the endpoints answer exactly as when the feature is off, and the page does not even ask, so finding the
URL is not enough: the code is open and the page may be public. The feature is off unless the variable is set,
so the public image, which does not set it, is unaffected. The server can serve only those two files (the URL
names a role, never a path) and tells the browser not to keep a copy. A deployment that uses it mounts the files
read-only from a directory outside any repository; never put client files in an image or in git.

## Where your file is parsed

| File | Hosted build (served by the backend) | Standalone build (no backend) |
|---|---|---|
| P6 `.xer`, P6 XML, Project XML | **In your browser. Nothing is uploaded.** | In your browser. Nothing is uploaded. |
| Microsoft Project `.mpp` | Sent to the server, converted in memory by MPXJ, discarded. Never stored. | Refused: save it as Project XML. |

The app says this on the upload screen and in Compare, and while a `.mpp` is being sent. The
choice is made from the file's content (an OLE2 container is an `.mpp`), not its name. To keep
even a `.mpp` on your computer, save it from Project as XML (File > Save As > XML) first.
Parsed results are kept in the browser only (`localStorage` and IndexedDB); see
[SECURITY.md](SECURITY.md).

## Standalone build: parse in the browser, no server

```bash
cd frontend && npm install && npm run build:standalone    # -> frontend/dist-standalone/
```

Since 1.16.0 the hosted build parses in the browser too; the standalone build is the same app
without the backend. The same Python parsing core the server runs (`backend/xer.py`, `backend/mspdi.py`,
`backend/analysis.py`) runs in the browser under [Pyodide](https://pyodide.org), in a Web
Worker; `.mpp` files need Java and so the server, the page says to save them as XML. The output is plain static files: host them
anywhere that serves files over HTTP (GitHub Pages, an intranet web server, any static host);
there is no backend. **The file never leaves the user's computer**, so parsing works with
the network disconnected once the page has loaded. Everything is served from the app's own
origin: no CDN, nothing for a corporate proxy to block. The first visit downloads about 6.5 MB
(measured on GitHub Pages) for the Python runtime; the browser caches it afterwards. Results are identical to the
server's: the test suite and CI build both modes.

A hosted copy is published at <https://joaompfp.github.io/xerlock/>, rebuilt from `main` on
every push. To host it yourself (e.g. on an intranet web server), download
`xerlock-standalone-<version>.zip` from the [releases](https://github.com/joaompfp/xerlock/releases)
and serve its contents at the root of a site. To serve it under a sub-path, build it with
`npm run build:standalone -- --base=/your/path/`.

## Deploy

**Docker (recommended):**

```bash
cd frontend && npm install && npm run build && cd ..
docker compose up -d --build
```

Or without compose:

```bash
docker build -t schedule-app .
docker run -d -p 8000:8000 schedule-app
```

The container serves the whole app on port 8000. Put your reverse proxy of choice
(Traefik, Caddy, nginx) in front for TLS.

> The frontend must be built (`npm run build`) *before* the image build - the Dockerfile copies
> `frontend/dist/` rather than running Node inside the image, keeping it a slim single-stage
> Python image. If you prefer building inside Docker, a multi-stage
> `node:20-alpine → python:3.12-slim` Dockerfile works too.

## Tests

```bash
pip install -r requirements-dev.txt && pytest        # backend: parser, calendars, API
cd frontend && npm install && npm run test:run       # frontend: pure utils, geometry
cd frontend && npx playwright install chromium && npm run audit:ui -- http://localhost:8000/
                                                     # UI audit on a running server build
```

The UI audit opens the sample programme in a real browser and walks every view, in both
themes, at desktop and phone width, with each floating panel opened. It fails on a panel
collapsed, off-screen or without a background, text spilling out of its box, the page
scrolling sideways, or any WCAG 2 A/AA fault axe finds. CI runs it on every pull request.

The backend suite pins the numerically load-bearing behaviour - working-time arithmetic on P6
calendars, the driving rule and its agreement with P6's own Longest Path, the CPLI hand
calculation, % complete per P6 type, float/day conversion, the display-date convention,
calendar exception decoding and exact reproduction of the sample (the engine's own rules, each on a
minimal network, are tested in openCPM) - plus the API contract, including that no uploaded file survives the request.
`tests/test_mspdi.py` pins every Microsoft Project mapping rule on minimal XML documents and
the agreement of the two samples; `tests/test_mpp.py` the `.mpp` conversion (skipped without
Java; CI installs a JRE). The frontend suite tests each health-check rule on a minimal
synthetic schedule. Both suites run on every push (`.github/workflows/test.yml`).
`scripts/cpm_oracle.py` checks the engine against your own P6 exports and prints match counts
only, never activity content; `scripts/fetch_msp_corpus.sh` and `scripts/msp_corpus.py` run
the Project readers over MPXJ's test corpus and report aggregates.

## Development notes

- All colors/typography/spacing are CSS custom properties defined once in `App.vue` (`:root`
  block). Semantic status colors (`--crit`, `--near`, `--ok`, `--ms`) mean the same thing in
  every view, in both themes - don't introduce new colors for criticality states.
- A class used by more than one component belongs in `App.vue`'s global block. Left in a
  component's `scoped` block it silently renders unstyled everywhere else, with nothing in the
  console - this has bitten `.btn-tiny-light`, `.btn-tiny`, `.ctrl-btn` and `.tb-chip`.
- The Gantt deliberately avoids `position: sticky` for its frozen header/label column
  (Chromium mis-renders sticky grid items near scroll boundaries); positions are tracked
  manually from the scroll handler. See comments in `GanttChart.vue`.
- Numeric text (codes, dates, durations, floats) renders in tabular monospace app-wide.
- Timeline maths lives in `utils/ganttGeometry.ts` and paper sizes in `utils/paper.ts`,
  both pure and unit-tested; `mixins/fullscreen.ts` carries the fullscreen lifecycle shared
  by the two charts. The charts' pan implementations are deliberately *not* shared — the
  Gantt pans a scroll container, the network diagram pans an SVG transform.
- `docs/DESIGN_TOKENS.md` is the reference for the design system (generated from `App.vue`:
  every token, its value, which themes override it, and which components consume it).

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md) and the
[code of conduct](CODE_OF_CONDUCT.md). Report security problems privately as described in
[SECURITY.md](SECURITY.md).

## License

[GNU AGPL-3.0-or-later](LICENSE), with one additional term under section 7(b): derivatives must
keep the author attribution "Based on XERlock by joaompfp" in their UI and documentation (see
[NOTICE](NOTICE)). In short: you may use, modify, self-host and redistribute XERlock freely; if you
distribute a modified version or offer it to others over a network, you must publish your source
under the same licence. Commercial licences without these conditions are available from the author.
Versions published before 12 October 2026 remain available under MIT.

Depends on [MPXJ](https://www.mpxj.org) (LGPL-2.1, server only, for `.mpp`; used as an
unmodified library), ExcelJS, Vue, and IBM Plex fonts (OFL, bundled via Fontsource - the app makes no third-party requests).

Primavera and P6 are trademarks of Oracle. This project is not affiliated with or endorsed by
Oracle; it merely reads the documented `.xer` interchange format.
