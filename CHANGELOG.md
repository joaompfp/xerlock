# Changelog

All notable changes to XERlock. Versions follow [Semantic Versioning](https://semver.org/):
a change to what an existing figure means, or to the API contract the frontend and saved
snapshots rely on, is a major version.

## [1.55.0] - 2026-12-23

### Added
- **People view in Resources.** Switch both charts between hours and labour equivalents. The
  histogram shows average crew per reporting workday, and its inspector shows the peak daily
  crew. The S-curve remains cumulative and shows person-days. Hours per person per day are
  editable in this view and default to 8. The file and its assignment quantities stay unchanged.
- **Daily capacity checks.** Periods flag demand above a resource's effective P6 limit and
  calendar availability. Inspect dates, excess hours and unknown capacities; a legend states how
  each day is judged, and a zero-capacity day says why (no working hours on the resource
  calendar, or a zero limit) and what to do about it. A manual limit overrides the file rate
  for this review. The check covers the whole resource catalogue and is unaffected by display
  units, the shift length or the People filter.

## [1.54.0] - 2026-12-23

### Added
- **Programme > Resources** for P6 XERs. Inspect monthly or Monday-to-Sunday stacks of remaining
  quantities on the activity calendars, filter to a resource, and compare cumulative planned and
  actual quantities. The catalogue lists exported resources and keeps zero-quantity assignments.
  The activity panel has a Resources tab wherever the activity has assignments. The view and its
  synthetic example run in the browser in both builds.

## [1.53.0] - 2026-12-15

### Changed
- **The activity panel is now docked under the view, P6-style, in every view that lists activities** (Gantt, Critical path,
  Health check, and now the Activity table). The side drawer is gone. The activity's figures sit on one line (duration, float,
  start, finish, status, percent complete, and an imposed constraint, a deadline or manual scheduling when it has one), and under
  them are two tables: **Predecessors on the left, Successors on the right**, each with the driving relationship marked, the
  other activity's ID and name, the relationship type and lag, its dates and float (and the link's own free float where the file
  has it). A row is a link in the network: click it, or press Enter on it, to move to that activity and keep walking the
  programme; in the Gantt and Critical path the chart follows, and the chain trace keeps working. A Notes tab (where the host
  keeps annotations) holds the note editor; the Activity table has none, so nothing typed there could be lost. The panel has a
  fixed height, and the Gantt and the graph give that much up while it is open instead of being pushed off screen. Under 900 px the
  two tables stack. The "driving chain" strip is replaced by the marked column. In the Activity table the inline two-column
  list under the row is replaced by the same panel, and a row followed from it scrolls into view.

## [1.52.0] - 2026-12-15

### Added
- **Progress or replanning, across updates** (Compare). The half-step split now runs along the saved updates of the
  programme, oldest first by data date: for each consecutive pair, how many days of the finish's movement are progress and how
  many are replanning, and the same split added over the whole run. Every figure is the engine's rescheduling of the two
  files of that step (a step marks "engine's dates" where a file's stored dates differ from it). The page and the result say
  what the totals are: the sum of each step's own split, progress applied first, which is not the split of the first file
  against the last and can differ when progress and replanning interact. A step the engine cannot reschedule is named with
  its two data dates; a sequence is limited to 13 updates. Browser only, like the two-file split.

### Changed
- Health over time and the half-step across updates read the programme's saved updates through one function
  (`snapshotSeries`), so a series means the same thing in both. No change to the history's figures.

## [1.51.0] - 2026-12-15

### Added
- **Fragnets in the What-if.** A new change, "Add a fragnet": a few proposed activities (ID, name, duration in working days)
  and the relationships that tie them into the network, rescheduled with the same engine as the other proposals. The result
  gives the finish before and after as usual, plus a "Proposed activities" table with the engine's start, finish and float
  for each, marked *proposed* and *critical* where it is. The proposed activities exist only in the copy: they take the
  project's default calendar and carry no constraint, resource or progress, and the result says so, names an activity nothing
  follows (it moves the finish only if it ends after everything else) and one with no predecessor (it starts at the data date).
  Refused by name: an ID that an activity of the file already has or that is all digits, a fragnet with no relationship to
  the file, a relationship between two activities of the file, an unknown relationship type, a negative or non-finite
  duration, and a loop through the file's logic. The comparison workbook gets a "Proposed activities" sheet.
  API: operation `add_fragnet` and the `added` field of the what-if response (docs/SCENARIOS.md).

## [1.50.0] - 2026-12-15

### Added
- **Health over time** (Health check). The same checks run on this file and on the snapshots of the same programme saved
  in this browser, oldest first: the score, how many checks pass, a small chart, and which checks changed between
  consecutive updates and in which direction. The basis is said beside it: every row is re-run under the targets, weights
  and thresholds configured now, on the values each file stored, so the rows are comparable with each other and are not
  the scores anyone saw at the time if the configuration has changed. It is XERlock's roll-up, not a DCMA figure.
- **Float ledger.** One activity (milestones first) followed through the same updates by its code: the finish and total
  float each file stored, in days of the activity's calendar, and how far the float moved since the previous update that
  had it. An update without that code says "not in this update", never zero.
- Open MS Project XML decodes the file by its own byte order mark or declared encoding (UTF-8, UTF-16, windows-1252 and
  the like); an encoding the browser does not know is refused by name. (Shipped in 1.49.0's review.)

## [1.49.0] - 2026-12-15

### Added
- **Open MS Project XML in the Document view** (openCPM 0.12.0). A Project file saved as XML opens as a document: calendars
  (a derived calendar inherits its base's days and exceptions), the outline as WBS, durations, remaining work, actual dates,
  constraints and links. The document says, beside itself, what it is not: it schedules under the rules the library models
  for Primavera P6 and **not Microsoft Project's own**, so a date calculated from it can differ from the one Project
  calculated; the file carries none of P6's scheduling options (the engine names the ones it assumes); Project's calculated
  dates and slack are not read; every milestone is read as a start milestone; inactive tasks are left out with their links.
  What the reader cannot take it refuses by name (a project scheduled from its finish, elapsed or percent units, a recurring
  calendar exception, a summary task with logic, a file with no status date and none given). A .mpp is not read here.
  `POST /api/document/mspdi-in` exposes the same for integrations.
- A test holds the library's reader and the app's own MSPDI reader (`backend/mspdi.py`) to the same answer on the sample
  file (the same activities, remaining durations and links), so the two cannot drift; it already found one disagreement,
  inactive tasks, which the library now leaves out as the app does.

## [1.48.0] - 2026-12-15

### Added
- **Risk statistics as columns in the Activity table.** Once the Risk view has computed the per-activity statistics, a
  "Risk statistics" button on the table adds Critical %, Sensitivity, Finish P10, Finish P90 and Drag, sortable, with a
  criticality filter. Each value carries an S mark (simulated, not the file's and not the recalculation's) and every
  header and hover states the basis: the simulation's assumptions, iterations, seed and duration factors, and that drag is
  theoretical. The columns are off until asked for, and are shown only while they describe the file and basis on screen:
  a result computed for another file, or on the other side of Recalculate mode, is not shown.
- **"Calculated under" on the Activity table, the Gantt and the Critical path.** The progress mode, float type and lag
  calendar the dates were computed under, with anything the file did not state marked as assumed, as the Review, the
  Health check, the What-if and the Risk views already had.

## [1.47.1] - 2026-12-15

Fixes from the independent verification of 1.36.0 to 1.39.0 (issue #144): the provenance defects and the per-value marks.

### Fixed
- **The drag basis was one activity's, shown above every row.** The table said e.g. "480 h to 0 h" for all of them. It now
  states what is true of every row (remaining duration set to zero, unlimited resources, not a saving that can be
  realised, in days of the project's default calendar) and each drag cell's hover gives that row's own hours. A drag of
  0 d is explained beside the table (a parallel path of equal length holds the finish), and a blank cell says it was not
  computed.
- **The per-activity table's simulation parameters were invisible.** It now states its own iterations, seed and duration
  factors, and that the finish distribution above is a separate run.
- **The Path column claimed "the file stores no such number" for every file.** A file that stores `float_path` now says
  so, and that XERlock does not read those numbers, so ours is not compared with them. An empty Path cell says why it can be empty.
- **The Gantt marked recalculated values at view level only.** Start, finish and float in its label column now carry the
  R mark per cell, with the file's stored value on hover; WBS spans and SLIP say they are measured from recalculated dates.
- **The Risk simulation's Deterministic finish** says whose finish it is (XERlock's recalculation, or the file's, reproduced
  by the engine) and marks it when recalculated.
- The Health check says in plain words that its counts and percentages are marked at view level, not value by value, and
  that a Microsoft Project file has no rule log. The rule log's id list says when it is capped (200 ids, the count is not).
- **The 1.39.0 entry overstated export provenance.** The CSV export carries no provenance statement and the Review Report
  leaves out the float path line. No path numbers are exported, so nothing was mislabelled, but the sentence was wrong.
- The README now describes float paths, drag and the per-activity statistics and lists all six analyses the API exposes.

### Added
- Tests: the Path column and its hover, the Gantt's per-cell marks, the risk card's basis and the Health note are checked
  in the browser; the drag basis and the capped log are checked in the backend.

## [1.47.0] - 2026-12-14

### Added
- **The Document view edits the whole programme** (openCPM 0.10.0). Beyond logic and durations: the data date, actual
  start and finish, percent complete and constraints (with P6's rules: no actual date after the data date, no percent
  by units, a start constraint on started work is allowed and the log says P6 ignores it), WBS elements and moving an
  activity under one, and calendar holidays. The table shows each activity's progress and constraint.
- **Changes since opened**: what differs from the document as it was opened, by identity, in activity codes: a rename
  is one change, not a removal and an addition. Documents that share no identity are refused rather than matched by guess.
- **CSV in and out**: open two tables (activities, relationships) as a document, with the data date and working day a
  CSV does not carry, and write them back with a note of what two tables cannot hold.
- **Calendar library**: publish a document's calendars under an id and a version, and adopt a library file: a newer
  version replaces a calendar's pattern, never the calendar, so what uses it keeps using it.
- **Write MS Project XML**: the document as MSPDI, with the loss in words: no calculated dates are written (Microsoft
  Project calculates them when it opens the file, under its own rules), and the file has not been opened in Microsoft
  Project by these tests; it is checked by reading it back with this app's own MSPDI reader.
- Routes for integrations: `/api/document/diff`, `csv-in`, `csv-out`, `mspdi`, `library`.

### Changed
- openCPM 0.11.0. Stored documents are schema 2 (they record the library versions adopted); schema 1 documents open
  and migrate.

## [1.46.0] - 2026-12-14

### Added
- **The Document view** (sidebar, Analysis, XERlock#139 section 2). Open the file you loaded as openCPM's native document
  (an identity of its own for every activity and relationship, whatever the file called it), or open a document you
  saved. Edit it with logged operations: add, rename, change duration, delete an activity, add and remove a
  relationship. Each is checked whole and a refusal is named (a link that would close a logic loop, a code two
  activities share) with nothing changed. The log lists every operation in words, with the value it replaced; dates
  shown are XERlock's engine's, marked *calc* with their basis stated. Save the document as canonical JSON, or write
  a .xer from it: the page says what that file does not carry (tables the document does not hold, activities created
  here). Everything runs in the browser; nothing is uploaded.

### Changed
- A refusal from the document's operations reaches the page by its own words, like the working copy's.

## [1.45.0] - 2026-12-14

### Added
- **The native document** (XERlock#139, section 2), for integrations: `POST /api/document` reads a .xer as openCPM 0.9.0's
  document (a UUID for every project, WBS element, activity, relationship and calendar; the file's keys kept as provenance;
  canonical JSON), `POST /api/document/ops` applies logged operations to it (set, add and delete activity, link, unlink,
  set setting), all or none, with the first refusal named, and `POST /api/document/xer` writes it back as a .xer with a
  loss report: the tables the document does not hold, calendars generated from a working pattern, activities created here.
  Nothing is stored and the app itself does not call these routes. docs/NATIVE-DOCUMENT.md.
- The browser bundle carries the store, operations and translators too, ready for the editing work that builds on them.

## [1.44.1] - 2026-12-14

### Changed
- openCPM 0.8.0: the native document (`opencpm.model`, XERlock#139 section 2): every project, WBS element, activity,
  relationship and calendar with a UUID of its own, the file's keys kept as provenance. Nothing in XERlock reads it
  yet, so no figure changes; it ships in the browser bundle too, ready for the editing work that builds on it.

## [1.44.0] - 2026-12-14

### Added
- **Insert, delete and dissolve activities** in a working copy (XERlock#139, Phase A), transactional like every other
  edit: one refusal, no file. *Insert* adds an activity from a code, a name and a duration; the WBS element and the
  calendar come from the project's own defaults unless named, the row settings from a not-started activity of the same
  project, and the journal says which were defaults. It has no dates until the copy is recalculated, and a relationship
  added after it in the same batch can name it by its code. *Delete* removes only an activity that has not started (its
  actuals would be lost), and only with its relationships when `drop_links` says so. *Dissolve* removes an activity and
  joins each predecessor to each successor; it is allowed only when every relationship around it is finish to start with
  no lag, and anything else is refused by name rather than approximated. Rows elsewhere in the file that point at the
  activity (resource assignments and so on) make a delete or dissolve refuse, naming the table and the count.
  Checked on a real export: insert, link and recalculate read back with 0 differences. Edits later in a batch see the
  file as the earlier ones left it: a deleted activity can no longer be linked to or renamed; a join that already exists
  must itself be finish to start with no negative lag or the dissolve is refused; an explicit WBS element must belong
  to the project the activity is inserted into. Two neighbouring activities can be dissolved in one batch (the second takes
  back the join the first added), and the page names the project it inserts into, so a multi-project file works.

### Fixed
- Insert, delete and dissolve: user-defined field values on an activity (they point at it by `fk_id`) now stop its removal like
  any other row that references it; the page accepts an inserted activity's code only from a row below its insert, since above
  it a numeric code would be read as an existing activity's id; one code is inserted once per batch. At the root of those
  (a code taken for an id) an activity inserted earlier in the batch is now named under its own key, `pred_code` or
  `succ_code`, and `pred`/`succ` are always ids; a code nothing inserted is refused by name, never matched to an activity
  that happens to have that number. A row with a problem no longer lends its code to the rows below it.
- The working-copy writer read a CP1252 file's text as UTF-8, which is what P6 exports mostly are not: an accented activity
  name or code was misread, so the journal showed a replacement character for the name an edit replaced, a rename to
  the name an activity already had was not noticed, and an inserted code could duplicate an existing accented one. It now
  reads each cell in the file's own encoding.

## [1.43.1] - 2026-12-14

### Changed
- Internal: the working-copy writer's document model (`XerDoc`: the file's lines as the bytes they arrived as, cell
  edits, rendering) moves to `backend/xerdoc.py`, leaving the edits in `xerwrite.py`. No behaviour change: the
  working-copy tests and the round-trip gate pass unchanged. Done first so the edits to come (insert, delete, dissolve)
  do not grow one file past the 50 KB limit.

## [1.43.0] - 2026-12-14

### Added
- **Calculation settings** in the Health Check, read only: for each scheduling setting the P6 field, what the file
  states, the value the engine used, what it changes, and whether the engine models it (modelled; assumed because the
  file does not state it; not modelled, with a warning; only changes what P6 reports). Fields the engine gives no
  meaning to are listed as stored, never interpreted. Settings are project data: identical logic and activities can
  finish weeks apart on settings alone.
- **"Calculated under" line** at the top of the Review, Health check, Risk simulation and What-if views, so a print or a
  saved page says under which progress mode, float type and lag calendar its dates were computed (a setting the file
  did not state is marked assumed). The other views follow in a later release.

## [1.42.0] - 2026-12-14

> Correction, found by the review of 1.43.0: the notes this entry describes (a setting the file does not state, the
> Must Finish By float anchor switched off) were not reaching the page for real uploads, because XERlock still kept its
> own copy of the engine's input builder. 1.43.0 removes that copy and uses openCPM's, and tests the real upload path.

### Changed
- openCPM 0.7.0: **settings the engine ignored or assumed are now named in the recalculation's notes** instead of
  defaulted in silence: the option to anchor float on the project's Must Finish By date (modelled when on, which every
  export compared has; warned when off, since no export with it off has been compared), a float type or lag calendar
  value the engine does not know, and a setting the file does not state (float type, relationship lag calendar,
  progress mode). No date changes: 3 of 564, 9 of 542 and 106 of 4,217 activities still differ on the known exports.
- XERlock's P6 XML reader takes its element-to-table mapping from openCPM instead of keeping a second copy; the risk
  simulation samples and takes percentiles with openCPM's functions (a seeded run gives the same figures as before).
- A rescheduled copy is also refused when float path numbers are stored on the activities, not only on the
  relationships, as the engine's own check already looked at both.

## [1.41.0] - 2026-12-14

### Added
- **Progress or replanning?** In Compare, on demand: the movement of the project finish between the earlier and the
  later file split into what progress explains and what a revised plan explains, by the half-step method (openCPM
  `halfstep`). The intermediate schedule is the earlier network with the later file's data date, status and actual
  dates; revised durations, logic, constraints, calendars and added or removed activities count as replanning. The page
  states that order of steps (taken the other way round the split differs) and, per file, how many stored dates differ
  from the engine's rescheduling, since the figures are the engine's. The two files are matched by activity code, as
  Compare matches them, because an export renumbers its activities; a code on two activities is refused by name.

## [1.40.0] - 2026-12-14

### Added
- **Redundant logic** in the Health Check, on demand: finish-to-start relationships that another chain of finish-to-start
  relationships already forces, whatever the durations (openCPM 0.5.0; 371 found among 4,217 activities in about two
  seconds on the largest sample). It reads no dates, so it works on a stale file too. Each finding names the chain that
  forces it and opens the successor in the Gantt. A finding to look at, not a defect: redundant logic hides which path
  really drives, and a planner may keep it on purpose.

## [1.39.0] - 2026-12-14

### Added
- **Per-activity risk statistics and critical path drag** in the Risk simulation view, on demand. For each activity: how
  often it was critical across the iterations, how closely the project finish follows its duration (sensitivity), and the
  P10 to P90 spread of its own finish; and, for the largest activities on the longest path, its critical path drag. The
  page states the basis beside the numbers: the statistics assume independent triangular durations and are not forecasts
  or P6's QSRA, and **drag is theoretical** (the finish movement if the activity took no time, unlimited resources) and
  not a saving that can be realised. It starts from the recalculation when Recalculate mode is on.

### Fixed
- The float path numbering's basis (it follows P6's published description and is not verified against a P6 export that
  stores `float_path`) was in the result but not on the page. It is now in the Path column's header and cell tooltips and
  in the provenance statement every export carries. Found by the review of 1.38.0, which I merged before reading it.

## [1.38.0] - 2026-12-14

### Added
- **Float paths.** In Recalculate mode the activity table has a Path column: the float path the engine numbers each
  activity into, 1 being the longest path, 2 the chain driving the lowest-float activity left over, and so on up to 20
  (P6 shows up to 20). The number is XERlock's and is marked as recalculated like the dates; the file stores no such
  number for most files, and the result carries the basis it rests on: the numbering follows P6's published description
  of multiple float paths and is not verified against a P6 export that stores `float_path`.

## [1.37.0] - 2026-12-14

### Added
- **The recalculation says which rules it applied.** The Health Check's Recalculation section now lists, with counts,
  where the engine moved a date by a rule rather than by the links alone: an actual date after the data date counted as
  the data date, unstarted work held to the project's planned start, suspended work resumed at its resume date. A
  recalculated date that is not what the plain logic gives now says why, from the engine's own structured log (openCPM
  0.4.0).

### Changed
- openCPM 0.3.0 to 0.4.0 (new analyses, no change to any date).

## [1.36.0] - 2026-12-14

### Changed
- **The CPM engine is now the openCPM library, not a copy.** `cpm.py`, `cpm_core.py`, `cpm_msp.py` and `worktime.py`
  are gone from `backend/`; XERlock imports openCPM 0.3.0, pinned in one line of `requirements.txt`. The server installs
  it with pip and the in-browser build fetches the same tag, so both runtimes run one engine and the two cannot drift.
  No rule changed: the test suite, the Pyodide parse and the round trip pass, and the activities that disagree with the
  stored dates on the known exports are unchanged (3 of 564, 9 of 542, 106 of 4,217). The engine's own tests moved to
  openCPM with it.
- README: thirteen views (it said nine), and the Risk simulation's basis described as it is since 1.33.0.

## [1.35.0] - 2026-12-14

### Fixed
- **A project that has not started is scheduled from its planned start.** Unstarted work does not start before the
  project's planned start date when that is later than the data date, as in P6. The engine used the data date only, so
  recalculating a programme loaded before it begins put every activity too early. On a real export of that kind the
  activities that disagreed with the stored dates went from 4,217 of 4,217 to 106. Projects whose planned start is on or
  before the data date, which is nearly all of them, are unaffected.

## [1.34.0] - 2026-12-14

### Fixed
- **The engine reproduces real P6 exports far better.** A completed activity whose actual date is *after* the data date
  (a status date not moved on after progress was entered) held its successors back beyond the data date, so everything
  that followed moved a working day or more. P6 does not do that, and the engine now treats such a date as the data date.
  On two real exports the activities where the recalculation and the stored dates disagreed went from 99 of 564 to 3
  and from 243 of 542 to 9. The two files that were taken to be stale were mostly this rule. The Recalculate mode,
  the what-if, the risk simulation and the rescheduled working copy all use the engine, so their dates move with it.

### Changed
- `docs/METHODOLOGY.md` records the finding, what still differs (the backward pass of two activities, the early dates
  of zero-duration ALAP milestones) and one open question about start-to-start lags from in-progress work.

## [1.33.0] - 2026-12-13

Findings from a live check of 1.32.0 (issue #124).

### Fixed
- **The near-critical watchlist was still the file's.** It was built from the stored schedule while the banner said the
  Critical path view is recalculated, so a reader could not tell whose floats they were reading, and 1.25.1's marks
  never reached it. It is built from the recalculated schedule now, with the marks. The check that was meant to
  guard this passed when the table was absent; it now uses a file whose stored float puts an activity on the
  watchlist that the recalculation takes off.
- **The risk simulation was a dead end for a file whose stored dates are out of date**, with copy that named the
  wrong tool and no button left to press. With Recalculate on it runs from XERlock's recalculation, as the what-if
  does: the plan is the recalculation, nothing is checked against the stale dates, and the view and the result say
  so. The refusal before recalculating names both tools. `basis: "recalculated"` is a new option of the simulation.
- **"Works offline" claimed more than it can prove**: there is no service worker, so reloading the page needs the
  network. The chip says "No network once loaded" and the sentence says that reloading does need it.
- The statement of whose values these are had no space after its full stops ("P6.Settings used"); a space is in the
  text now, for readers and for copy and paste.
- The sidebar's headline figures are no longer cut short ("115 MILESTO…"): they wrap instead of sharing two columns.
- A disabled "Review report" in the export menu says why: it needs a review note.

## [1.32.0] - 2026-12-13

The visual details that were left (step 6 of the visual-language work).

### Added
- **Float as a bar out from zero** in the Health check's Negative Float and High Float lists, beside the number:
  negative to the left in the failing colour, slack to the right in the warning one.
- **Open ends as a line with a dot at each end**: filled where the activity is tied into the logic, hollow where it
  is not, with the word beside it as before and a name for assistive technology.
- **The Review draws its 100 points as one bar and its milestones as dumbbells**, beside the sentences, which are
  unchanged: the Review is the page that gets forwarded, so the pictures are added to the words, never instead. The
  bars keep their colour when printed or saved as HTML. The dumbbell column is left out on a phone, where the dates
  and the variance still say the same.
- **The working copy shows how it was made as steps**: source and its hash, the edits, the copy and its hash, and
  the read-back (ticked when it found no differences). The sentence that explained it is behind the "?".
- **The network's gestures as icons** (scroll, drag, Esc) for the first three visits, then they get out of the way.
- A check for these (`npm run check:visual-details`, in CI), and the working copy's steps in `check:progress-edits`.

## [1.31.0] - 2026-12-13

The first visit, in pictures (step 5 of the visual-language work).

### Changed
- **What the tool does is six tiles** (Gantt, Critical path, Health checks, Compare, Risk, Working copy), each an
  icon and two words, in place of a line of seven phrases.
- **The privacy promise is three chips** (parsed on this device, never uploaded, works offline). A newcomer still
  reads the whole sentence; a returning visitor gets it behind the "?". What must not be hidden is not: the
  `.mpp` exception (that format alone goes to the server) and what this browser did with the last file stay as words.
- The licence explanation moved behind a "?" beside the version and the AGPL notice, which stay on the page.

### Added
- **"Start here"**: after the sample is opened for the first time, a row of three links (Review, Health check,
  Gantt) in the order a reviewer would look. It shows once, and not again after a link or the close button.
- A check for the first visit (`npm run check:onboarding`, in CI).

## [1.30.0] - 2026-12-13

Charts that carry their own annotations (step 4b of the visual-language work).

### Added
- **The risk histogram marks its landmarks on the axis**: the plan (solid), P50, P80 and P90 (dashed, in their own
  colours) and the target (dotted) as lines through the bars, each labelled below in a row that clears its
  neighbours. The sentence about where the plan sits is one short line now ("The plan sits at P63: ..."). A target
  that falls outside the simulated range is not drawn; its date stays in the text under the chart.
- **A "Move" column in the milestone tracker**: each milestone's target and forecast as a dumbbell on one shared
  axis, a hollow mark for the target and a filled one for the forecast, red when later.
- **What-if: each start move is a bar out from a centre line** beside the number, later to the right.
- `placeMarkers`, `axisPct` and `deltaSpan` in `utils/microcharts.ts` (tested), `ui/DeltaBar.vue`,
  `ui/DumbbellBar.vue`, and a check for it all (`npm run check:chart-annotations`, in CI).

## [1.29.0] - 2026-12-13

A waterfall for the finish move in Compare (step 4a of the visual-language work).

### Added
- **"What drives the finish" opens with a waterfall.** The finish move is drawn as floating bars: duration edits on
  the longest path, activities new to the file, and "Other", which is what is left (float, calendars, progress), ending
  in the move itself. The parts add up to the total by construction, and a screen reader is told in words what the
  chart says. The sentence that gave the first two figures is gone; the caveat stays, and now says what "Other"
  absorbs, including that edits and new work are working days while the finish move is calendar days.
- `waterfall()` in `utils/microcharts.ts` (tested) and `ui/WaterfallBars.vue`.

## [1.28.0] - 2026-12-13

The Health check says its verdict in pictures as well as words (step 3 of the visual-language work).

### Added
- **The 100 points as one bar.** One segment per failing check, as wide as the points it cost, hatched so the
  colour is not the only signal, and what is left in green. A segment opens the section it is about. The sentence
  that used to say the same stays for screen readers.
- **A bar against the target on each failing card** (percentages and the CPLI): the value, a tick at the target,
  the failing colour while it is on the wrong side. The figures stay on the card in words.
- **The relationship mix as one bar** (FS, SS, FF, SF) with the DCMA 04 target at 90 % marked, replacing a
  sentence that said where the schedule stood against it.
- A lock or an open lock on a constraint's Hard or Soft badge.
- `utils/microcharts.ts`, the tested geometry behind the small charts, and `ui/BulletBar.vue` and
  `ui/StackBar.vue`; a check for it all (`npm run check:health-visuals`, in CI).

## [1.27.0] - 2026-12-13

One look for "this value is XERlock's, not the file's" (step 2 of the visual-language work).

### Changed
- **Provenance has its own colour.** Recalculated values were marked in the same blue as links and buttons, so
  they looked clickable. The mark is now neutral (`--prov`, the ink colours): a dotted underline and a small
  boxed **R**, filled where the file's own value was wrong. The R is a real mark with a name for a screen
  reader, and it survives greyscale print. Bars and boxes stay dashed, ringed where the file was wrong.
- The Recalculate banner is one line (version, how many dates were wrong, the button). The legend and the list
  of views that show recalculated values sit behind the "?", like the other definitions.
- The near-critical watchlist's note is a "?" too.

### Added
- **"As stored" columns in the Activity table** while Recalculate is on, off by default: what the file stored for
  start, end and float, beside the recalculated values. It is a way to see what the file said that works on touch
  and from the keyboard, where the hover does not.
- A "Visual language" section in `docs/DESIGN_TOKENS.md`: which channel means what.

## [1.26.0] - 2026-12-13

Less text on screen, the same words one tap away (step 1 of the visual-language work).

### Added
- **An Explain layer.** The one-line definitions under each section of the Health check, Compare and Progress
  are words for someone new, and fold behind a "?" that opens the same words in place (it works on touch and
  from the keyboard; it is not a floating tooltip). A quiet "Explain" toggle at the end of the top bar switches
  them all, and the choice is remembered. A browser that never chose sees them until its first file is closed.
  On the sample's Health check at phone width the visible text goes from 912 to 585 words.
- Icons with a name for assistive technology: help, check, warning, failure, external link, settings, close,
  arrow, lock and unlock join the line icons, and an icon can now carry a label.
- A check for the layer (`npm run check:explain`, in CI).

### Changed
- The "show in Gantt" arrow at the end of a table row, the Configure gear and the table inspector's warning are
  icons rather than text characters whose look depended on the font (the gear and the warning sign could turn
  into colour emoji on a phone).
- A warning about a scheduling setting in the Health check is written out beside the settings, with a warning
  icon on the setting, and no longer only appears when hovering it (there is no hover on touch).
- The Review no longer prints a line of instructions above its buttons; the page itself says what it is.

### Fixed
- The Health check's relationship and lag section existed twice, as a component nobody used and as a copy of
  it inside the Health check. The component is used now: the file is 42 KB instead of 48.

## [1.25.1] - 2026-12-13

Provenance gaps in Recalculate mode found by a live check of 1.25.0 (issue #114).

### Fixed
- The near-critical watchlist under the critical-path network showed recalculated float and end with no mark
  and no hover. Both now carry the mark and what the file stored, like the Activity table.
- An in-progress activity's Start (its actual start, from the file) was marked as recalculated, and its hover
  called it "the same" as a different stored date. A start or finish that has actually happened is no longer
  marked; its hover says it is the file's.
- Value-level marks now cover the activity panel (float, start, finish, the driving chain's float and dates)
  and the float and dates inside the network's boxes, not only the Activity table.
- The Review, while it is set against an earlier file, and the Compare view now say in their own page that
  they keep the file's values although Recalculate is on, and the sidebar says its headline figures are the
  file's.
- The export menu says what the exported files will say about the recalculation (the Provenance sheet, the
  "Dates from" column, the statement that opens the report and the JSON).
- On a narrow screen the Recalculate banner reads as a sentence, and the Gantt's header labels that would run
  into each other are dropped instead of overlapping.

## [1.25.0] - 2026-12-13

Phase 3 of issue #102, which closes the spec: progress edits, and edit-then-recalculate.

### Added
- **Progress edits in a working copy** (`backend/xerprogress.py`): set the data date, record an actual start,
  record an actual finish (completing the activity and clearing what remained), set percent complete (physical:
  the percent; by duration: the remaining duration derived from the original; by units: refused, because units
  depend on resources the writer does not model), set a constraint (nine types, ALAP without a date). Dates are
  always full, never a date with an invented time. Each is validated before anything is written, probed by its own
  test, and one refusal aborts the batch.
- **Edit, then recalculate**: `reschedule` can now follow other edits, in any position, and runs last on the
  file as they leave it, so the dates follow the progress; the copy keeps the manifest block, the read-back gate
  and the statement that its dates are XERlock's. The Working copy view has the five edits and a "Then
  recalculate every date" box. Without it the copy keeps the source's dates and says so.
- `npm run check:progress-edits`: the whole flow in a real browser, in CI.

### Fixed (before release)
- A progress edit on a cut-down export that lacks a column it needs is refused, naming the column, instead of
  being applied in part with the journal saying it was applied.

### Changed
- A rescheduled copy used to be made on its own; it is now "alone or last", with one `reschedule` per list.

## [1.24.0] - 2026-12-13

Phase 2 of issue #102: the rescheduled working copy.

### Added
- **Rescheduled working copy** (`{"op": "reschedule"}`; Working copy view, "Write rescheduled copy"). For a file
  exported without a recalculation in P6: the same .xer with the dates, float and longest-path flags of every
  incomplete activity, and the project finish, rewritten from XERlock's engine, cell by cell, in the cells P6
  fills (convention read off a real export). Only changed cells are written; completed activities are left
  exactly as the file has them. **The gate:** the copy is read back by the page's own reader and must reproduce
  its own dates with zero differences, or no file is produced. The manifest records the engine version, the
  settings used, what was rewritten and what was not, the warnings, the round-trip result, and states that the
  dates were recalculated by XERlock, not by P6. The diff lists every changed cell.
- **Suspend and resume now reach the structure the page and the what-if work from** (`suspend_date`, `resume_date`
  on an activity, served only where set), so a suspended file recalculates, reschedules and reads back the same
  way whichever path computes it. Before, the engine honoured them but the served structure dropped them.
- Refused by name rather than approximated: a file with float path numbers on its relationships, one that
  schedules with expected finish dates, plus whatever the engine does not model. A heuristic warning when the
  pattern looks like resource levelling, which the copy would drop.
- A browser check (`npm run check:reschedule`) that reschedules a stale file in a real browser and reopens the
  copy to see it offered no recalculation; the in-browser (Pyodide) path is tested too.

## [1.23.0] - 2026-12-13

Phase 1 of issue #102, closed: the network and the what-if work from the recalculation.

### Fixed
- The detail panel no longer shows which links drive, or a link's free float, from the file's stale dates:
  `driving` follows the recalculation, and a link's own free float, which the engine does not compute link by
  link, is withdrawn on any link touching a recalculated activity rather than shown as current.

### Added
- **Critical path network in Recalculate mode**: recalculated boxes are dashed, with a key entry and a hover;
  the panel that opens on an activity (in any view) says its dates and float, and its neighbours', are the
  recalculation's, with what the file stored.
- **What-if from the recalculation.** A stale file's what-if used to be refused; once recalculated it
  reschedules from XERlock's recalculation. The page, the result (`basis`) and the exported comparison say the
  baseline is the recalculation, with nothing checked against the stale dates.

## [1.22.0] - 2026-12-13

Phase 1 of issue #102, second slice: the Gantt chart, the Health check and the Review show recalculated
values, and every export says whose values it holds.

### Added
- **Project figures follow the recalculation.** The range (earliest start, latest end), the counts of critical,
  longest-path and negative-float activities and the CPLI are recomputed from the recalculated activities, as the
  parser derives them, and each activity's longest-path flag is the recalculated one. Before, the Review's finish
  and counts could contradict its recalculated activities, and the Gantt's range could clip bars that moved
  beyond it.
- **Gantt chart in Recalculate mode.** Recalculated bars and milestones are dashed, ringed where the file's
  stored date was wrong; the key says what dashed means; a bar's hover says whose dates they are and what the
  file stored.
- **Health check and Review in Recalculate mode**, each opening with the statement that its values are
  XERlock's, inside the page so it survives printing and "Download as HTML". The Health check says which of
  its sections describe the file as exported. While an earlier file is loaded the Review keeps the file's own
  values, so it never compares recalculated dates with the earlier file's stored ones.
- **Exports carry the provenance.** Workbook: a *Provenance* sheet and a *Dates from* column. Review
  report: the statement above the table and a *Dates from* column. Assessment (.docx): the statement at the
  top. Review document (.json): `provenance`, with the settings used.

## [1.21.0] - 2026-12-13

Phase 1 of issue #102, first slice: recalculate a file whose stored dates are out of date, with the
provenance always visible.

### Added
- **Recalculate mode.** When a file's stored dates differ from a recalculation (typically an export
  made without F9 in P6), a notice offers to recalculate it. Recalculated, a persistent notice on every
  view says "Recalculated by XERlock vX.Y.Z", how many activities' stored dates were wrong, and which
  views show recalculated values; the Activity table shows the engine's dates, float and critical
  flags, each marked, stronger where the file was wrong, with what the file stored in the tooltip.
  "Show the file's values" puts everything back. The file that was loaded is never edited, and a view
  that cannot yet carry the marking keeps the file's own values.
- The Activity table's CSV says where each date came from, and carries the file's own start, finish and
  float beside the recalculated ones.
- `recalculate` as a third analysis (`backend/recalculated.py`), in the browser worker and on
  `/api/scenario`.
- A browser check (`npm run check:recalculate`) that runs the whole flow on a stale file in CI.

### Fixed
- A file with more differences than the report lists (500) no longer has its unlisted fields shown as "the same": they are shown as unknown.

### Changed
- `scenario.prepare` is split in two: `rebuild` (the engine's input, for any file it models) and the
  check that the rebuilt schedule reproduces the file, which the what-if sandbox and the risk
  simulation still require; a stale file is still refused by them, by name.

## [1.20.0] - 2026-12-12

Phase 0 of issue #102 (recalculate stale files, write back a rescheduled copy): no silent gaps left
in the engine.

### Added
- **Suspend and resume.** Work in progress with a suspend and a resume date now restarts at the
  resume date, as P6 does; before, the dates were read from the file by nobody and a suspended
  activity recalculated "successfully" with the wrong dates. A suspension with no resume date (or
  the reverse) is ignored, as in P6, and said so. Suspend dates on work that has not started (not on finished work, whose old suspensions are harmless) are
  refused, with the reason. Probe-tested on synthetic networks; labelled unverified in the
  methodology until a real export uses it.
- **`recalculation.warnings`**: what the engine ignored or could not carry without refusing the file,
  shown in the Recalculation section of the Health check.

### Changed
- **Multiple float paths are a warning, not a refusal.** The option changes which paths P6 reports,
  never a date, so dates and float are now checked on such files instead of the file being declined.
- Methodology records that calendar inheritance arrives materialised in a real export (the child
  calendar carries every exception of its base), so no inheritance logic is needed.

## [1.19.38] - 2026-12-12

### Changed
- **The developer-only test programmes need a key.** The page is public and the code is open, so a
  hidden button is not protection. The config now carries a `key`, every request must send it
  (`X-Dev-Key`, compared in constant time), and a config with no key opens nothing. Without the key the
  endpoints give exactly the "not available" they give when the feature is off, with no hint that it
  exists. In the browser the key is given once, by opening the site as `/#dev=<key>`: it is kept, taken
  out of the address bar, and sent from then on; without one the page does not even ask the server.
  `#dev=` with nothing after it forgets it. 8 new tests (a stranger, a wrong, truncated, empty or
  upper-cased key, a config with no key) and a CI check for the stranger and the wrong key.

## [1.19.37] - 2026-12-12

### Added
- **A developer-only way to load two test programmes from the server's disk.** Where
  `XERLOCK_DEV_PROGRAMMES` names a local JSON file (outside the repository) with a `current` and a
  `baseline` path, the "·" between the version and the licence, on the upload page and in the sidebar,
  becomes a button that loads the current programme, loads the baseline into Compare and opens it. It is
  inert everywhere else: the public site and the Docker image set no such variable, report "not
  available", serve nothing, and the page is byte-identical. The endpoint serves only those two files (the
  URL names a role, never a path), says `no-store`, and lists names, never paths. Tests: the endpoint
  (off by default, only the two roles, a config that does not check out leaves it off, never cached),
  the client, and a CI check that runs a second server with it on and one without.

### Fixed
- **A response can choose its own cache policy.** The server stamped `Cache-Control: no-cache` on every
  response that was not a build asset, whatever it had set; it now keeps one already set.

## [1.19.36] - 2026-12-12

### Changed
- **The critical-path network's layout is a pure function** (`utils/graphLayout.ts`, 9 tests): ranks into
  columns, columns wrapped into rows like a snake so a long chain reads in a window, same-rank activities
  stacked, each relationship a curve from the side a row reads towards to the side the next reads in, and
  what is on a node (float written so none, negative and zero are never confused, neighbours not on the
  chart). One activity's box is `CriticalPathNode.vue`. `CriticalPathGraph.vue` is 33 KB, from 44.
  No visible change: the rendered SVG is identical and so are 20 of 21 screenshots (one 8-pixel strip at
  phone width varies between runs of the same build). A tooltip the new component briefly changed (a line
  break and indent in its text) was caught by the HTML comparison, not the screenshots, and put back.
  The behaviour check now drives the network: scope, selecting a node, "+N more", the link labels, zoom.

## [1.19.35] - 2026-12-12

### Changed
- **`HealthCheck.vue` is 48 KB, from 78 KB this morning.** The settings panel (`HealthConfigPanel`: the contract
  profile, per-check weights and targets, export and import), the relationship audit (`HealthRelationships`), the
  recalculation (`HealthRecalculation`) and the Critical Path Test (`HealthCriticalPathTest`) are components,
  and the `Checks` type, the activity lookup (`utils/activityLookup.ts`, used in three places) and the shared
  table, cell and count styles (`styles/healthTables.css`) are one definition each. Dead styles left by the
  earlier scorecard extraction are gone. No visible change: the rendered HTML of the view (the sample
  `.xer` and `.xml` and a 6,000-activity file) and 22 screenshots are identical, so are 2 of the settings
  panel, and the behaviour check now changes a setting, resets, exports and imports a profile (and a bad one),
  and opens the activity panel from a relationship row and from the Critical Path Test.

## [1.19.34] - 2026-12-12

### Changed
- **`GanttChart.vue` is 49 KB, from 100 KB this morning.** What the chart does is now in six mixins under
  `mixins/gantt/`, one per responsibility: `views` (capturing, applying, naming and stepping saved views),
  `zoomPan` (scale, fit, wheel, drag to pan, resize the label column), `selection` (selecting, revealing,
  keyboard), `markup` (highlight groups and text boxes), `callouts` (note callouts and slip arrows) and
  `print`. Each declares in a typed `Host` interface what it needs from the chart, which TypeScript
  checks the chart satisfies. The sizes, saved preferences and page type moved to `utils/ganttLayout.ts`,
  the slip cells and hover texts became pure functions (`ganttSlip`, `ganttTitles`, 7 new tests).
  No visible change: 18 of 20 screenshots are pixel-identical in two runs (the zoom-by-day state differs by
  a few pixels at one corner between runs of the same build), the printout in print media is identical,
  and the behaviour check now drives saved views (save two, pick one, step both ways, rename, remove).

## [1.19.33] - 2026-12-12

### Changed
- **The Gantt grid's layers are components**: `GanttBackLayer` (weekends, gridlines, period bands),
  `GanttFrontLayer` (relationship lines, progress line, slip arrows, note leaders), `GanttMarkerLines`
  (today, the data date, key dates) and `GanttPrintNotes`, with their styles in `styles/ganttOverlays.css`
  and their own scoped blocks. `GanttChart.vue` is 73 KB, from 80. No visible change: 19 of 20
  screenshots are pixel-identical (the zoom-by-day state varies at one rounded corner from run to run of
  the same build), and so is a full-page capture of the printout in print media, with notes, a key date
  and a period, which this change had to be checked against and had no coverage before.

## [1.19.32] - 2026-12-12

### Changed
- **Compare is built from small parts.** The lists it shows (which activities were added or removed, which
  finishes moved, durations edited, float lost, links gained and lost, the milestones on one axis, the
  biggest movers) are pure functions in `utils/compareChanges.ts` with 12 tests of their own; the seven
  lists of matched activities share one table component (`CompareTable`); the headline (`CompareVerdict`)
  and the row of counts (`CompareScorecard`) are components. `CompareView.vue` is 31 KB, from 43.
  No visible change: the rendered HTML and 14 screenshots (light, dark and phone width, against an earlier
  file that differs in every way Compare reports) are identical before and after. Writing the
  screenshot comparison caught one regression of this change, a note style used by two components that
  had moved into only one. The behaviour check now loads an earlier file with an edited duration, in
  memory, and follows the change from the scorecard to its row to the Gantt.

## [1.19.31] - 2026-12-12

### Fixed
- **The container log no longer carries an error-looking line on every start.** MPXJ ships `log4j-api`
  with no implementation, so the first `.mpp` read printed "main ERROR Log4j API could not find a
  logging provider" to stdout. The JVM is now started with Log4j's own status logger off (MPXJ's results and
  exceptions are unaffected). Two tests: one checks the JVM start options and always runs, the other
  reads a real `.mpp` in a fresh process and checks the output, and was shown to fail without the fix.

## [1.19.30] - 2026-12-12

### Security
- **Both open Dependabot alerts are closed and `npm audit` reports nothing.** `unzipper` (high, Zip Slip)
  and `glob` (moderate) came in through ExcelJS's Node build. They never reached the browser bundle
  (`exceljs.min.js` carries neither) and the app only writes workbooks, never reads them, so nothing
  was exploitable, but they are patched anyway: `overrides` pin `unzipper` 0.12.5 and `glob` 14.0.6.
  npm's own suggestion, ExcelJS 1.7.0, is a downgrade and was not used. Workbook, review-report and
  assessment exports were opened after the change and are valid.

### Changed
- **Patch updates:** Pyodide 314.0.8, Playwright 1.66, axe-core 4.14.1, the two IBM Plex fonts, fastapi
  0.168.0, uvicorn 0.56.0 and MPXJ 16.12.0. TypeScript 7 is a major release and is left for its own change.
- **The test suite has no warnings.** The `TestClient` now uses `httpx2`, as Starlette asks, and three tests
  no longer leave a file open.
- **The build no longer warns about the ExcelJS chunk**, which is 906 kB and loaded only on export.

## [1.19.29] - 2026-12-12

### Changed
- **The Health check's activity lists share one table component** (`ActivityListTable`): code, name,
  the columns that section is about (slots), the arrow to the Gantt, and "Show all N". Eight of the
  nineteen lists used the same 14 lines of markup each; they now say only what is theirs.
  No visible change: the rendered HTML is identical to the byte on the sample `.xer`, the sample `.xml`
  and a 6,000-activity file (which exercises "Show all"), 22 screenshots of the view (light and dark, the
  sample and the large file, down the page) are pixel-identical, and a check drives it: a row opens the
  activity panel, its arrow jumps to the Gantt, and "Show all" draws all 1,123 rows of a long list.
  Codex caught that the table styles, scoped to the view, did not reach the component's own cells (HTML
  snapshots cannot see CSS); they are now `styles/healthTables.css`, and the screenshot comparison, which
  does see it, was shown to fail on the unfixed version.

## [1.19.28] - 2026-12-12

### Changed
- **Two sets of Gantt rules are pure modules with unit tests**, where they were methods tangled with the
  chart's state. `utils/ganttExpansion.ts` is which WBS branches are open and the steps that change it
  (toggle, open or close all, one outline level at a time, each in its two modes: normally the open set,
  and while a filter is on the set the reader closed); `utils/ganttKeys.ts` is what each key means and
  which activity ↑/↓ moves to. 24 new tests state the rules directly (the level stepping, stopping at
  either end, leaving browser shortcuts and typing alone). The chart only carries the result out.
  No visible change: 20 screenshots pixel-identical, and the behaviour check now drives the keyboard
  (arrows select and walk, Escape lets go, / focuses the filter, + and - zoom, the arrows pan).

## [1.19.27] - 2026-12-12

### Changed
- **A Gantt row is two small components** (`GanttRowLabel` for the cell in the frozen label column,
  `GanttRowBar` for the strip on the timeline) instead of 130 lines of the chart's template. They draw
  what they are handed and say what the reader did (select, open a branch, toggle a note); the chart keeps
  selection, expansion and notes. The slip-column text lives in `utils/ganttSlip.ts`, and the rows' 45 style
  rules in `styles/ganttRows.css`. `GanttChart.vue` is 81 KB, from 100 KB at the start of the day.
  No visible change: 19 of 20 screenshots are pixel-identical (light and dark, hover on a label and a bar,
  notes with a callout open, a WBS branch toggled); the zoom-by-day state differs by a 7x6 pixel
  antialiasing at a rounded corner from one run to the next of the same build.
- The behaviour check now covers the rows: opening a WBS branch, selecting by label and by bar, the note
  dot on a bar and the flag in the label, and a callout opening and closing.

## [1.19.26] - 2026-12-12

### Changed
- **The Gantt's free text boxes are their own component** (`GanttTextBoxes.vue`): it owns the live
  position while a box is dragged and ends the drag if the chart goes away mid-drag, and it says what
  the reader did (move, recolour, edit, remove) while the chart stores the result. The card look that
  note callouts and text boxes share is one stylesheet (`styles/ganttCallouts.css`), and the autofocus
  directive that two components need is one definition (`utils/directives.ts`).
- The behaviour check now covers the text boxes: add, type, follow the pointer while dragging, drop,
  recolour, edit again, an emptied box vanishing, the cross. It caught a regression in this very change
  (the box only moved on release) that twelve pixel-identical screenshots could not see.

## [1.19.25] - 2026-12-12

### Changed
- **The sidebar is five small components instead of 100 lines of `App.vue`**: `AppSidebar` (the shell
  of the column), `SidebarProject` (the project card and headline figures), `SidebarNav` (the grouped
  navigation), `ExportMenu` (the export buttons, which say which export was asked for while the app
  does the work) and `ThemeSwitch`. The views, their groups and their names are one list
  (`utils/navigation.ts`) that the sidebar, the top bar and the "back to" chip all read; before, the
  names were typed twice. No visible change: 50 screenshots are pixel-identical.

### Added
- **A behaviour check for the shell in CI** (`npm run check:ui-behaviour`): the export menu opens and
  closes on a click elsewhere and on Escape and downloads, the theme switches, navigation selects, the
  Gantt legend still lands in the sidebar, the sidebar collapses and returns, the compare marker shows,
  "Load another file" returns to the upload page, and the phone menu closes on a choice, with no console
  errors. A screenshot cannot show that a button still works.

## [1.19.24] - 2026-12-12

### Changed
- **The upload page is its own component** (`UploadScreen.vue`): the drop zone, the last file to reopen,
  the sample, the privacy and licence notes. It owns only the drag highlight and hands the parent a
  `File`, so a pick and a drop go through the same loading path. No visible change: the same 38
  screenshots as 1.19.23 are pixel-identical, apart from the version number in the footer.

## [1.19.23] - 2026-12-12

### Changed
- **`App.vue` no longer carries 650 lines of stylesheet.** Its global CSS moved, in the same order, to
  twelve files under `styles/` named for what they style (tokens, themes, base, upload, dashboard,
  tables, WBS tree, snapshots and filters, small screens, shell, buttons, detail drawer) and is loaded
  with `<style src>`. `App.vue` went from 96 KB to 51 KB. No visible change: 38 screenshots (every view
  in light and dark, the upload page in both, and five views at phone width) are pixel-identical.

## [1.19.22] - 2026-12-12

### Changed
- **The Gantt's frozen header is its own component** (`GanttHeader.vue`): the Activity corner with its
  column captions and the timeline band with the data-date chip, markup labels and ticks. The column
  cells the header and the rows share (`g-col-*`, and the rule that hides them on a narrow screen) live
  in `styles/ganttColumns.css`, one definition instead of a copy in each scoped block. No visible
  change: twelve screenshots (light and dark, four zoom levels, with key dates, periods and a text box,
  with a row selected, and at 500px) are pixel-identical before and after.

## [1.19.21] - 2026-12-12

### Changed
- **mypy passes on every Python module; the exception list is gone.** The four that were listed in
  1.19.14 (`qsra`, `recalc`, `cpm_msp`, `xerwrite`) are typed. The edit journal and the XER table rows
  are TypedDicts now, `Options.data_date` is `Optional` (a project with no data date is refused by the
  caller, as before), and `started`/`finished` activities assert the dates they imply.
- **Two latent failures now say what is wrong.** A risk-simulation iteration with no finish date raises
  "an iteration produced no finish date" instead of a `TypeError`, and editing or deleting a row added in
  the same batch is refused with a message instead of writing to a missing line.

## [1.19.20] - 2026-12-12

### Changed
- **The Health check's verdict is its own component** (`HealthScorecard.vue`): the failing cards, the
  passing strip and the footnotes, with the point-formatting and the section/check types moved to
  `utils/healthChecks.ts` where the scoring lives. `HealthCheck.vue` is 5 KB smaller. No visible change:
  the rendered view is identical to the byte before and after.

## [1.19.19] - 2026-12-12

### Changed
- **Last three dependency bumps:** fastapi 0.166.0, vitest 5.1.2 and actions/setup-java 6. vitest could
  not be installed earlier because npm's resolver crashed on its peer tree; the lockfile is now generated
  with `--legacy-peer-deps` and a plain `npm ci`, as CI runs it, installs it cleanly. The dependency list
  is empty again.

## [1.19.18] - 2026-12-12

### Changed
- **The version is on screen.** The upload page and the sidebar footer show the running version,
  linked to its release notes, so a figure can be tied to the code that produced it.
- **The Health check says what it covers.** Its subtitle read "DCMA 14-Point Assessment checks"; it now
  says 13 of the 14 points, and that the Baseline Execution Index needs a baseline and is in Compare.

### Fixed
- **Narrow windows no longer clip.** On the WBS tree the names were hidden behind their codes and the
  Progress column was cut: below 640px Activities and Start give way and the bar becomes a figure. The
  activity table keeps its Code column pinned while it scrolls sideways, so a sorted row is always
  identifiable. The Risk simulation's result cards fit the window (the wide table scrolls inside its
  card), and the Critical path toolbar wraps instead of cutting off its last chip.

## [1.19.17] - 2026-12-12

### Changed
- **One collapsible-section component** (`CollapsibleSection.vue`) replaces 29 copies of the same
  head-and-body markup in the Health check (17) and Compare (12) views. No visible change: the
  rendered HTML of both views, with every section open, is identical to the byte before and after.

## [1.19.16] - 2026-12-12

### Added
- **A large schedule in CI.** `tests/synthetic.py` builds a 6,000-activity, ~12,000-relationship network
  with dates and floats the engine reproduces exactly, and `tests/test_scale.py` reads and analyses it,
  runs the recalculation, finds the longest path, a risk simulation and a what-if on it, each against a
  time budget several times what it takes, so an accidentally quadratic step fails CI instead of freezing
  a real submission. `python -m tests.synthetic 8000 out.xer` writes the file for manual checks.

## [1.19.15] - 2026-12-12

### Added
- **Baseline Execution Index (DCMA 14) in Compare.** The last DCMA point the review could not show. A
  single file has no baseline, so the earlier file stands in for it: of the activities it had finishing by
  the current data date, how many are complete now. It appears as a card and a section listing what was
  due and is not finished, and says plainly that it measures delivery against the earlier submission's
  forecast, not a contractual baseline. Early finishes count in the numerator, as DCMA counts them, so the
  index can pass 1; the list still shows what was due and is unfinished. The methodology has a section on it.

## [1.19.14] - 2026-12-12

### Changed
- **The parsed schedule has a type.** `backend/model.py` declares the shape every reader produces
  (activity, link, WBS row, raw table, the whole intermediate) and mypy now runs in CI. A renamed or
  missing key fails at the reader that wrote it instead of as a KeyError in a figure. Writing the model
  showed which fields only Microsoft Project files carry (`manual`, `deadline`, `critical`, and no
  `expect_end`); they are declared optional. No behaviour changes: the types are plain dicts at run time.
- The model works on Python 3.10, which the README still promises (Codex review on #82 caught a
  `NotRequired` import that needs 3.11), and CI now imports the readers on 3.10 so it stays that way.
- Four modules still have type errors, mostly `datetime | None` passed where a datetime is required
  (`xerwrite`, `cpm_msp`, `recalc`, `qsra`). They are listed in `mypy.ini` as a burn-down: fix one,
  delete its line, add none.

## [1.19.13] - 2026-12-12

### Changed
- **Runtime dependencies caught up:** Python 3.12 to 3.15 (image and CI), fastapi 0.143.0 to 0.165.1
  and JPype1 1.7.1 to 1.8.1. Every pinned requirement has a cp315 wheel, which matters because the
  image has no compiler. The Dockerfile no longer hard-codes `python3.12` in a permissions path.

## [1.19.12] - 2026-12-12

### Fixed
- **Every relationship row that cannot be read is listed**, not only most of them. The 1.19.11 warning
  decided what was unreadable with a looser test than the parser used, so an id such as `--123` was
  still dropped without a word. Found by Codex review on #78.

## [1.19.11] - 2026-12-12

### Changed
- **A file that will not read says where it is broken.** A bad date or number in an activity used to
  surface as "month must be in 1..12" or "could not convert string to float". It now names the table,
  the row, the activity code, the field and the value found, e.g. `TASK row 3 (task_code A1010): field
  target_start_date is '2026-13-45 08:00', which is not a date`.
- **Relationships that cannot be read are reported.** A TASKPRED row whose ids are not numbers was
  dropped without a word, leaving the logic around it incomplete. It is now listed in the persistent
  warnings with its row, field and value.

## [1.19.10] - 2026-12-12

### Changed
- **Dependencies caught up** after five weeks of unmerged Dependabot PRs: vue 3.5.47, vite 8.4.2,
  @vitejs/plugin-vue 6.1.1, vue-tsc 3.3.14, @types/node 26.6.6, playwright 1.65.0, ws 8.23.2,
  python-multipart 0.0.34, pytest 9.2.0, httpx 0.29.0, and actions/setup-java 5. vitest stays at 5.0.3:
  no newer 5.x installs next to vite 8.4.2 with npm's resolver.

## [1.19.9] - 2026-12-12

### Changed
- **Small type is no longer tiny.** Labels set at 8 and 9px (sidebar groups, legend and section
  headings, calendar headings, note badges) are 10px, and the sidebar badge reads "read-only"
  instead of a truncated "source unto…".
- **Risk simulation shows how far along it is.** A run is one blocking call in the browser, so there is
  no true progress to report; it now shows elapsed time against the estimate, with a bar held below
  100% until the result lands.

### Fixed
- **Documentation caught up with the code.** The methodology still listed Monte Carlo and what-if
  rescheduling under "Not done"; both exist. The README now says the health check covers 13 of the
  14 DCMA points (BEI is not computed) where it implied all 14.
- **WBS tree header.** "Critical" ran into "Act." and the Act. column had no fixed width, so numbers
  drifted between rows. Both columns now have set widths, shared by the header and the rows.

## [1.19.8] - 2026-12-12

### Changed
- **Health check: the worst failures stand out.** Seven identical red cards hid which check to fix
  first. A failing check that costs at least 60% of the worst one keeps the red card; the rest are
  white with a red edge. Cards stay ordered by points lost.
- **Gantt on a phone: the controls fold away.** On screens up to 760px the toolbar and filter bar sit
  behind one "Controls" button (marked with a dot while a filter hides activities), so the chart
  gets the screen instead of sharing 40% of it with controls.

## [1.19.7] - 2026-12-12

### Changed
- **Every page has a title on wide screens.** The top bar was hidden there, so a page opened with a
  grey description and no heading. It now names every page except the Gantt chart and the critical
  path, which keep the height.
- **The Gantt toolbar and filter bar fit on one row each at 1300px.** Controls are packed a little
  tighter, "Save view" is an icon (it keeps its tooltip and name), and the "24 of 24" count shows
  only when a filter is hiding activities.
- **A Gantt chart at "fit" stays fitted** when its width changes, such as when the sidebar is
  collapsed or the window resized. A chart you have zoomed yourself is left alone.

## [1.19.6] - 2026-12-11

### Fixed
- **A working copy that replaces the file's only relationship kept no relationship.** Added rows are
  written after the table's last row; when that row was also deleted in the same batch, the writer
  skipped it and the rows hanging off it, so the journal said a link was added and the file held
  none. Removing a link and adding another in one batch now writes the new one.
- **What-if and risk traces follow every activity that finishes last.** With several activities tied
  for the latest finish, the Longest Path was traced from one of them, so an activity that already
  drove the finish could be reported as newly critical when another was shortened. The trace is
  seeded with all of them, as the review's own analysis does.
- **A working copy of a secondary project names that project.** Without a project passed in, the
  manifest took the first PROJECT row (its id and data date) even though the edits were to another
  project's activities; it now reads the project from the activities the edits name.

### Changed
- **Contrast pass, from a UI/UX review.** Gridlines and borders are visible (`--line` and
  `--line-soft` darker in both themes); the Gantt's emphasis now runs critical, near-critical, normal,
  then WBS rollup (rollups were the heaviest marks on the chart); normal bars, progress and float
  tails use their theme tokens, so progress shows in dark mode; weekend shading is visible. The
  toolbar's off-state chips are solid rather than dashed, and the TF≤0/Longest toggle uses the same
  "on" look as the other controls. Focus rings are no longer clipped inside the segmented buttons,
  and the collapsed sidebar's rail is wider and easier to find.

## [1.19.5] - 2026-12-11

### Fixed
- **The Gantt's "Activity" header cell stayed 56px tall when the label lanes made the timeline header
  taller,** leaving a gap with the month names hanging below it. The corner, the timeline header and
  the grid's first row all follow the header's real height now.

## [1.19.4] - 2026-12-11

### Fixed
- **The sidebar's hide button was pushed out of the sidebar.** The brand row (logo, "source
  untouched" badge, hide button) was 21px wider than the 236px sidebar, so the button sat clipped
  past the edge and the sidebar looked cut off. The row now fits; the badge shrinks first.
- **The What-if change picker has an accessible name.**

## [1.19.3] - 2026-12-11

### Fixed
- **Key date and period labels no longer cover each other.** Chips and period names were all drawn
  on one line, centred on their dates, so neighbours piled up and hid the year and the data-date
  badge. They now sit in lanes: a label takes the first row free at its date, the header grows by a
  row for each extra lane (up to three), and a label that fits nowhere keeps its line and tooltip.

### Changed
- **More contrast on the Gantt.** Activity names are full ink and codes darker; bars are filled
  with a stronger tint of their colour (critical, near-critical, normal), same palette.

## [1.19.2] - 2026-12-11

### Fixed
- **Key dates and periods can be set and always show.** The date fields printed their own text over
  a transparent native input, which in Chrome focuses a day segment instead of opening the calendar;
  a click now opens the picker. Adding a key date or period switches the markup layer back on if it
  was hidden, and the timeline widens to cover markup that falls before or after the programme, which
  was previously dropped without a word.

## [1.19.1] - 2026-12-09

### Fixed
- **A refused working copy says why.** The in-browser worker only recognised the bare exception
  names `ValueError`, `UnsupportedFile` and `NotSupported`, but a Python traceback prints the
  qualified class (`backend.xerwrite.EditRefused`). Every refusal from the writer therefore
  reached the page as "Could not parse this file as a P6 .xer export or a Microsoft Project
  file", blaming the reader for a file it had read correctly. The mapping now lives in
  `frontend/src/utils/pythonError.ts` and takes the module prefix into account, so the writer's
  own sentence is shown, as the API route already did.
- **A note is blocked before the write when the export has no notebook table.** `notebookSupport`
  reads `TASKMEMO` from the file's raw tables, and the view disables "Add a notebook note" and
  "Carry review notes" with the reason inline. The sample export is cut down, so this is the
  first thing a note on it hits.

## [1.19.0] - 2026-12-09

### Added
- **Working copies.** A derived `.xer` with a listed set of edits: rename an activity, change a
  remaining duration, remove a constraint, add or remove a relationship, or leave a P6 notebook
  note. The writer edits the file's own lines: every row is kept as the bytes it arrived as, so
  every line an edit does not name is byte-identical in the export, `cp1252` and CRLF included,
  and one refused edit writes no file at all. The review path is unchanged: the file you load is
  never modified.
- **The manifest** (`xerlock.workingcopy/1`): source and result SHA-256, size, encoding, project,
  the journal of cells changed with their before and after values, and a line diff computed
  while writing. Download it beside the `.xer`; it is what answers "was this schedule changed?".
  The view checks a dropped file against both hashes and says which of the two it is, or neither.
- **Carry review notes.** One action turns the open notes on activities into P6 notebook topics
  in the working copy, each prefixed with the app version and date, filed under the export's task
  notebook type.
- `POST /api/working-copy` for integrations: the `.xer`, the edits as JSON, and the manifest with
  the file as base64 in the response. The app itself writes working copies in the browser worker
  and never posts a file to it.
- `docs/WORKING-COPY.md`: the edit vocabulary, every refusal, the manifest shape, and the limits.

### Changed
- The product copy no longer claims the app is read-only end to end. It says what is true: the
  review never changes the file you loaded, nothing is stored, and a working copy is a separate
  derived file that you ask for. The sidebar badge reads "source untouched".

### Notes
- A working copy is not rescheduled: dates stay the source's until P6 runs F9, and the manifest
  and the view both say so. XERlock's recalculation will report the derived file as not
  reproducing its stored dates until then, which is the edit showing.
- P6 `.xer` only, and no new or deleted activities: those need a WBS id, calendar, numbering and
  dates invented on the file's behalf.

## [1.18.0] - 2026-12-08

### Added
- **Contract criteria profiles.** The Health Check's targets and weights can now carry what
  makes a failing check an argument: a clause reference, a severity (critical / major /
  minor, which sets the weight when picked) and the evidence a submission should contain,
  under a profile naming the client, contract and revision. Export the profile as one
  versioned JSON file (`xerlock.criteria/1`) and import it whole; import validates first and
  changes nothing when it fails.
- **Risk simulation (QSRA).** Monte Carlo on the same engine that reproduces the file:
  triangular duration factors, a seeded sample, P10/P50/P80/P90 with the deterministic
  finish's own percentile, the probability of meeting the project's target date, a
  histogram, and a one-at-a-time tornado over the largest activities on the baseline Longest
  Path. Labelled as XERlock's simulation, not P6's QSRA; durations are independent and the
  view says so. P6 files only, and only when the recalculation reproduces the file exactly.
- **What-if sandbox.** Drop a constraint, change a remaining duration, add or remove a
  relationship, and see the finish delta, every activity that moves, and the critical-path
  churn. Edits exist only in memory; the comparison exports as an .xlsx and no schedule is
  ever written. Changes that create a logic loop are refused with the loop.
- **Assessment report (.docx) and review document (.json).** One versioned
  `xerlock.review/1` object built from the Health Check's own results, rendered as a
  deterministic Word report (fixed templates, no model-written prose) and as JSON for
  integrations. Both carry the build version; the JSON is what a pipeline should consume.
- `POST /api/scenario`, the same two analyses for API consumers (the app itself runs them in
  the browser, so a schedule that was never uploaded is not posted for a simulation).
  Shapes and preconditions in `docs/SCENARIOS.md`.

### Changed
- The health configuration saved in this browser is version 3. Targets and weights from a v2
  save are kept; the profile starts empty.
- The parse response gains two additive fields the scenario tools need: `expect_end` on
  activities, and `plan_end_date` / `ss_lag_from_actual_start` in `schedule_options`.
  Snapshots saved before this version still load and simply cannot run scenarios until the
  file is reopened.
- The in-browser worker now serves scenario runs as well as parsing (same Python core, same
  origin, nothing leaves the machine).

### Notes
- The scenario tools refuse Microsoft Project files: their engine input needs the XML's own
  fields, which the served structure does not carry. The refusal says so before anything
  runs.
- The Word export adds the `docx` package (lazy-loaded, like ExcelJS).

## [1.17.0] - 2026-12-03

### Added
- **Review notes carry forward across submissions.** Notes are now tied to the activity code
  (a P6 `task_id` can change between exports), so opening the next draft of a programme brings
  the previous draft's notes with it, on the same activities.
- Each note has a status, **Open** or **Closed**, set by the reviewer with one click in the
  note editor (nothing closes a note automatically), and remembers the file and data date it
  was raised in and, once closed, the one that closed it.
- **Unmatched notes** at the top of the Review page: notes on activity codes that are not in
  the open file are listed, never dropped. Close, reopen, re-link to another activity (refused
  if that activity already has a note) or delete them. They come back by themselves when a
  later file contains the code again.
- The Gantt Notes filter gains Open and Closed. Closed notes are not drawn on the chart unless
  the filter is Any or Closed; the Review page lists open notes first; the Review Report
  (.xlsx) and the per-note text export carry status and provenance, and the report adds an
  Unmatched notes sheet. The report's existing columns keep their positions; Status and
  Raised / closed in are appended, and closed notes sort last.

### Changed
- The `Resolved` severity is now the Closed status. Existing notes migrate automatically the
  first time a file of their project is opened: a `Resolved` note becomes a closed note, a
  note on an id that is not in that file becomes an unmatched note (it moves onto its activity by itself when a later file has that id), and nothing is lost. The
  notes' storage in this browser changed format (version 2); older versions of XERlock cannot
  read it.

## [1.16.0] - 2026-12-03

### Changed
- **The hosted build no longer uploads your file.** `.xer`, P6 XML and Project XML are now
  parsed in the browser (the same Python core, under Pyodide in a Web Worker), exactly as the
  standalone build does; the loading text "Reading the schedule on the server…" is gone with
  the upload it described. Results are identical (the parser is the same code, and its tests
  run in both builds). The first visit downloads about 14 MB for the Python runtime (once; the
  browser revalidates it afterwards) and the parser starts loading as soon as the page opens.
- The one format that still goes to the server is a Microsoft Project `.mpp`, because reading
  it needs Java (MPXJ). It is chosen by content, converted in memory, never stored, and the app
  says so on the upload screen, in Compare, and while it is sent ("Sending the .mpp to the
  server to convert it (not stored)…"). Save it as Project XML to keep it on your computer.
- `npm run build` and `npm run dev` now prepare the Python assets first, as the standalone
  build does. Docs (README "Where your file is parsed", SECURITY.md, CONTRIBUTING.md,
  METHODOLOGY.md) and in-app wording updated to match.

## [1.15.7] - 2026-12-03

### Fixed
- The Gantt did not fill the browser window: its height was a fixed `100dvh - 288px`
  that predated the sidebar shell and the two-row controls, leaving a blank band under
  the grid. The viewport is now measured from where it starts and fitted to the window,
  and refits when the window resizes or the controls above it wrap.

## [1.15.6] - 2026-11-26

### Fixed
- A bare calendar day (`2026-11-25`, as the date fields and saved markup store it) was
  parsed as UTC midnight and read back in local time, so west of UTC every date printed
  one day early: picking 25 Nov showed `24-Nov-26`. The formatter now splits the year,
  month and day into local components. Strings that carry a time keep their own meaning.
- The Review page footer took its date from the UTC timestamp and could name yesterday
  for a reader west of UTC. It now prints the local day.

## [1.15.5] - 2026-11-25

### Changed
- Dates are printed everywhere as DD-MMM-YY (`02-Mar-26`), the P6 convention: day first,
  month by name, two-digit year. Nothing can be read month-first.
- The five date fields (Gantt window from/to, key date, period from/to) no longer use a
  native date input, whose text follows the browser's locale and read `mm/dd/yyyy` on an
  en-US machine. They show the same DD-MMM-YY text and still open the browser's calendar.

## [1.15.4] - 2026-11-08

### Fixed
- Dropping a second file while the first was still parsing could leave the first file's
  schedule on screen (and switch off the second one's progress message). The last file
  dropped now wins, and a result that arrives late is discarded.
- Opening another project of a multi-project file, when it failed, said nothing: the
  reason was only written on the landing page, which is hidden while a schedule is open.
  It now shows in a dismissible banner above the schedule.
- Comparison failures (an unsupported file, a parse error) were browser pop-ups; they now
  appear inline in the Compare view, the same way the landing page reports them.
- A failed upload no longer greets you again on the landing page after you close the file.

### Changed
- The "read a file" lifecycle (idle, parsing, failed) is now one tested state machine
  instead of five separate flags. No change to what a figure means.

## [1.15.3] - 2026-10-29

### Fixed
- The Export menu collapsed to a sliver and its items spilled, unbacked, over the theme
  buttons. It now opens upward on a solid panel. Floating panels share one style whose
  placement sets both vertical edges, so this cannot recur.
- Phones: the Key dates and Save view panels hung off the left edge; on narrow screens
  they open as a sheet along the bottom of the screen.
- Phones: the Review page scrolled sideways (the milestone table); section hints in
  Compare, Health check and Progress take their own line instead of a narrow column; the
  Calendars year strip gives its label a row of its own.
- Compare: Milestone Movement spans the full width when there is no Biggest Movers panel
  beside it, instead of leaving a grey hole.
- Calendars: neighbouring-month day numbers are legible (they failed contrast).
- September is written "Sep" like the other months, not "Sept".
- Accessibility: the Activity table's filters have names, and the scrolling tables and the
  Gantt can be reached and scrolled from the keyboard.

### Added
- `npm run audit:ui`: every view, both themes, desktop and phone, each panel opened, in a
  real browser, checked for layout faults and with axe. It runs in CI.

## [1.15.2] - 2026-10-23

### Fixed
- Calendars: days from the neighbouring months in the month grid are drawn blank, so a
  holiday on 3 April no longer shows as a holiday cell in the March grid.
- Calendars: the year strip keeps all twelve months on one row; December no longer
  wraps under the rest of the year.

## [1.15.1] - 2026-10-22

### Changed
- The landing page states the licence plainly: the code behind every figure can be
  read, and a modified copy offered as a service must publish its source.

## [1.15.0] - 2026-10-22

### Added
- Compare: "What drives the finish" lists the current longest path with what changed
  on each activity since the earlier file (new, joined the path, duration edited,
  start moved, logic edited, constraint changed), the activities that left it, and a
  first reading of the finish move from duration edits and new work on the path.

## [1.14.0] - 2026-10-22

### Added
- Review: one page to forward. What the file is; the verdict, with the failing checks
  that cost the most, each with its measure and points; schedule risk (negative float,
  near-critical work, CPLI with its inputs); the milestones ahead; the comparison when
  an earlier file is loaded; and the reviewer's notes. It prints to PDF on its own or
  downloads as a single HTML file that opens anywhere. A project opened for the first
  time in this browser starts on it; after that, on the Gantt.

## [1.13.0] - 2026-10-22

### Added
- Primavera P6 XML exports are read, in both builds. The XML is mapped onto the same
  tables a .xer carries, so every view and check, the recalculation and the Critical
  Path Test work identically: a P6 XML twin of the sample reads exactly as the .xer.
  Embedded baselines open or compare like any other project of the file; the raw-table
  inspector shows the XML's own elements; an export without total float gets it from
  each activity's early and late finish, and says so.

### Fixed
- Start milestones stored as TT_Mile (older P6 versions) were treated as ordinary
  activities by the open-ends check: flagged for a missing successor-side tie, and the
  project start milestone was not exempted.

## [1.12.0] - 2026-10-22

### Added
- A .xer holding several projects shows them above the chart: any of them opens from
  the same file, and Compare offers the others as the earlier file, so a baseline the
  export carries as a second project can be compared directly. The largest project is
  still the one opened first. The upload API takes an optional `project` id.

## [1.11.0] - 2026-10-22

States, keyboard and phone (council review, batch B).

### Added
- Keyboard: arrows pan and + / − zoom the Gantt (↑ ↓ still move the selection) and
  the network diagram; every icon-only button has an accessible name.
- On a phone the Gantt shows its timeline: the activity column narrows to code and
  name beside it (at 390 px the timeline used to be blank).
- Uploads report their progress, then that the server is reading the file.

### Changed
- Compare warns when few activity codes match: the files look like different
  projects. Deleting a snapshot asks first.

### Fixed
- Compare's upload note said nothing was uploaded on the server build; it now says
  what happens in each build. The snapshot list's Saved column no longer truncates.

## [1.10.0] - 2026-10-22

The numbers read first, made defensible (council review, batch A).

### Changed
- Compare's headline reads the finish move as later, earlier or unchanged, and is
  green only when the finish came in and the logic that drove it largely survived.
  A new finish driver, less than half the longest path kept, or a data date that did
  not move show beside the number. The cards are neutral except "Longest path kept"
  (e.g. 13/96), each card states its rule, float erosion counts losses of a working
  day or more, and logic edits show links added and removed. The earlier file is no
  longer called a baseline; the Gantt's chip for its bars reads "Compared".
- Health check: each failing card shows its rate and what it is of, the target, its
  weight and the points it costs, sorted by points lost, under a line naming the
  biggest losses; the score reads "100 − N points lost". CPLI shows the path length
  and finish float it comes from.
- The sidebar leads with the longest path; TF ≤ 0 follows, with what inflates it
  (negative float, ALAP, open ends) in its tooltip; progress reads "3/24 complete".
- A project opened for the first time fits the width, then keeps its zoom; the header
  labels follow any zoom; the data-date badge no longer covers a month label; WBS
  rows read "24 act."; the filter chip reads "Critical only"; the legend lists only
  the bar states shown.
- Progress states the basis of each figure; the planned line reads "Planned (this file)".

### Fixed
- The last file is kept in IndexedDB, so large files are kept too, and a reload comes
  back to it; when the browser will not keep it, the landing page says so.
- Dark mode: search boxes and native controls were white.
- Critical and milestone rows drew their marker on every cell.

## [1.9.0] - 2026-10-22

Large programmes. Measured on a 5,040-activity schedule, before and after:
parsing 6.4 s -> 2.1 s; opening the file 8.2 s -> 3.7 s; expanding the whole Gantt
2.6 s -> 0.2 s; the critical path view 7.5 s -> 0.6 s; the activity table 4.1 s ->
0.2 s. A 2,000-activity Gantt used to run a browser out of memory when scrolled.

### Changed
- Views are built the first time they are opened, not all at once on load.
- The Gantt and the activity table draw only the rows in view; the network diagram
  draws only what is on screen, and plain boxes when zoomed far out. Printing still
  draws everything.
- The network diagram is laid out by XERlock's own linear-time layered layout instead
  of dagre: hundreds of times faster, and fewer crossing links on most real networks.
- Health check and Progress lists show 100 rows, then "Show all N" (the Excel export
  keeps every row).
- Calendar arithmetic and date formatting no longer walk day by day or rebuild a
  formatter per date.
- The server parses each upload in its own process with a time limit, at most two at
  a time: a file that hangs or crashes a reader gets an error instead of holding or
  stopping the server. A crash names the step that failed.

### Fixed
- .xer files from older P6 versions whose WBS table lacks the tmpl_guid column no
  longer fail to open.
- Activity names in Windows-1252 files keep their accented characters (they were
  dropped); the warning now says which encoding was used.
- Activities list the resources assigned to them; on files with resources, the
  "no resource assigned" check counted every activity.
- Asta Powerproject (.pp) files get a clear message: export them as Microsoft Project
  XML.

### Removed
- The PyP6XER and dagre dependencies: every .xer table is read in one pass, and the
  standalone build no longer downloads a parser wheel.

## [1.8.5] - 2026-10-22

### Changed
- Tighter sidebar spacing, so the figures, navigation, legend and footer fit a 900 px
  tall window without scrolling.

## [1.8.4] - 2026-10-22

### Changed
- The headline figures (critical, milestones, longest path, negative float, % done)
  sit in the sidebar under the data date, and Review notes and Export sit in its footer.
  On wide screens the top bar is gone: the highlighted sidebar item names the page.
- The Gantt legend sits at the bottom of the sidebar while the Gantt is open (back
  above the toolbar in fullscreen), and saved views sit at the end of the filter row:
  the Gantt's controls take two rows instead of three. Both rows fit at 1500 px.
- The sidebar can be hidden (« in its header) to an 18 px rail, and the choice is
  remembered. Narrow screens keep the slide-over sidebar and the top bar.

## [1.8.3] - 2026-10-22

### Changed
- The Gantt toolbar is one compact row with every control on it; the ⋯ menu is gone.
  Scale is D W M Q, zoom, fit and the WBS controls are icons, the basis reads
  "TF ≤ 0 | Longest", and Links, Progress, Baseline, Slip and Key dates are chips.
  Key dates has an edit button (the key dates, periods and highlights editor) and an add
  text box button beside it. Today, fullscreen, print and the paper size sit at the
  right. Every icon has a tooltip. It fits on one row at 1500 px with a baseline loaded,
  and at 1366 px without one.

## [1.8.2] - 2026-10-22

### Added
- Gantt text boxes (⋯ → Add text box): a free remark on the chart, not tied to an
  activity. Type straight away; double-click to edit, drag to move, the dot changes its
  colour, × removes it (so does leaving it empty). Pinned to a date and a height, so it
  follows the timeline through zoom and scroll. Saved with the key dates and highlights,
  switched off with them, and screen-only like callouts.

## [1.8.1] - 2026-10-22

### Added
- Gantt slip arrows (⋯ → Slip arrows, off by default, offered while the compared
  schedule's bars are drawn): under each activity whose finish moved by a calendar day or
  more, an arrow from the compared finish to the current one, red when later and green
  when earlier. The figure stays in the Slip column. Saved views keep the setting.

## [1.8.0] - 2026-10-22

### Added
- Saved Gantt views. "Save view" (top right of the Gantt) keeps the chart as it is: zoom,
  the date window and first row in view, expanded WBS, every filter, the chain trace,
  overlays and which highlight groups are on. Pick a view from the list, or step through
  them with ‹ › like slides; Manage renames, updates or removes them. Saved per project
  in this browser; a chain trace is kept by activity code, so it survives a file update.

## [1.7.0] - 2026-10-22

### Added
- Gantt highlight groups: named sets of activities in one of the markup colours. While a
  group is on, its activities carry a coloured edge and ring and everything else is
  dimmed. Add or remove an activity from its details (Highlight…), or keep a chain trace
  with "Save as highlight". Groups are listed with the key dates (⋯ → Key dates &
  highlights…) to rename, recolour, switch on/off or remove; members are kept by
  activity code, so they survive the next update of the file.

## [1.6.1] - 2026-10-22

### Changed
- On the Gantt printout each review note is a numbered marker, on its bar and before
  its name, and the notes are listed in full after the chart (number, activity,
  severity, text). Callouts are screen-only: they no longer print.

## [1.6.0] - 2026-10-22

### Added
- Gantt key dates and periods (⋯ → Key dates & periods…). A key date is a thin line
  with its label in the timeline header; a period is a faint band behind the bars with
  a coloured rule and label in the header. Each takes a label, its date(s) and one of
  five muted colours (click the swatch to change it). Saved per project in this
  browser, shown on screen and on the printout, and switched off from the same menu.

## [1.5.1] - 2026-10-22

### Changed
- The Gantt activity column can be dragged up to 80% of the window (was 700 px), and a
  saved width is no longer cut back to 55% of the window on reload.

### Added
- Double-click the activity column's edge to fit it to the longest name on screen.

## [1.5.0] - 2026-10-21

### Added
- Gantt note callouts. Clicking a note's dot (after the activity name, or the new one
  at the bar's end) shows the note as a callout on the chart; clicking it again or the
  callout's × hides it. Drag a callout to move it: a dashed leader keeps it tied to its
  bar, and it follows the bar through zoom and scroll. Shown callouts and their
  positions are saved with the notes in this browser, and print on their bar's sheet.
  Clicking a bar still opens the activity's details.

## [1.4.3] - 2026-10-21

### Added
- Gantt notes filter: activities with any review note, one severity (Query, Risk, Logic
  Issue, Resolved), or notes saved without a severity, each with its count.

### Changed
- The Gantt filters sit on one compact row under the toolbar instead of in a dialog:
  search, status, constraint, notes, critical, date window with 4/8-week look-ahead, and
  an activity-code picker. A control that is narrowing the view is drawn in the accent
  colour; the match count sits at the end of the row.

## [1.4.2] - 2026-10-21

### Added
- Gantt constraint filter: any constraint, hard constraints only, no constraint, or one
  type (As Late As Possible, Finish On or Before, …). The primary and secondary
  constraints both count, and each choice shows how many activities it matches.

## [1.4.1] - 2026-10-19

### Added
- Gantt Slip column on WBS rows: the WBS finish against the latest compared finish of the
  same activities.

### Changed
- The Gantt printout is the screen's Gantt, not a table. It has the same columns
  (Slip included), bars, compared-schedule outlines, links and data-date line, and is
  fitted to the paper width. It is drawn one sheet at a time, each sheet with a title
  line (project, data date, filters, compared file, page number) and the column header.
  The header's tick scale follows the fitted width.

### Fixed
- The printout no longer includes the app header, toolbar, legend or filter strip, and no
  longer prints the tinted page background.

## [1.4.0] - 2026-10-19

### Added
- Gantt: a **Slip** column beside Float whenever the compared schedule's bars are drawn,
  giving each activity's finish movement in calendar days (+ later, − earlier, "new" when
  the compared file lacks it), the same measure as Compare's date changes.

## [1.3.1] - 2026-10-19

### Fixed
- Project free slack counts only the links written on the task: a link inherited through
  its parent summary's logic schedules the task but leaves its free slack at its total
  slack, and a link to a summary task is measured against the summary's rolled-up date.
  Evidence: Microsoft's "Project 2003 deployment" template (250 tasks) now reproduces with 0
  differences; it stored 78 free-slack values the old rule got wrong.

### Added
- A task's levelling delay is honoured: elapsed time added to the early start its logic
  gives, and taken off its late start for its predecessors (Microsoft's Leveling Delay,
  Early Start and Late Finish field pages). A coursework schedule with progress, a status
  date and a levelled task reproduces exactly. The rule is validated for an unstarted,
  unconstrained task with FS predecessors without lag, delayed onto a working start; any
  other levelled task is listed in `uncovered` and keeps the Critical Path Test withheld.
  An assignment's levelling delay, in regular duration units, is still refused.
- `tests/test_msp_examples.py`: local oracle `.mpp` files under `examples/` (gitignored,
  never committed) must reproduce and pass the Critical Path Test; skipped when absent.

## [1.3.0] - 2026-10-19

### Added
- Recalculation and the Critical Path Test (DCMA 12) for Microsoft Project files. A second
  CPM engine (`backend/cpm_msp.py`) reschedules the file with Project's rules, each taken
  from MPXJ 16.10.0's `MicrosoftScheduler` (LGPL; rules, not code) or Microsoft's own pages
  and cited in `docs/METHODOLOGY.md`, and `backend/recalc_msp.py` compares Start/Finish,
  late dates and slack with what Project stored. Validated on MPXJ's corpus: 32 of the 33
  files with logic the engine accepts reproduce with 0 differences (the exception, a Project
  2003 file, is documented), and the one real-world `.mpp` available reproduces and passes
  the test.
- Refusals with their reasons: scheduling from the finish date, incomplete manually
  scheduled tasks, levelling delays, split or contoured tasks, recurring tasks, inserted or
  external projects, summary-task constraints, the multiple-critical-paths option, and
  resource assignments on other working time than the task's.
- `recalculation.uncovered`: the rules a Project file rests on that the oracle corpus has
  not validated (deadlines, ALAP and late-side constraints, elapsed durations and lags,
  percentage lags, cross-calendar links). The file is still compared; the Critical Path Test
  is withheld and the Health Check names the rules.
- `scripts/msp_oracle_coverage.py`: what the corpus can prove, feature by feature, with
  MPXJ's own scheduler as a second reference; `scripts/msp_corpus.py` reports the
  recalculation's result per file.

### Changed
- `backend/cpm_core.py` holds what both engines share (result and link types, ordering,
  comparison, Critical Path Test); P6 results are unchanged, proved on the sample and on 12
  real exports.
- `Recalculation.options` carries Project's settings on a Project file (`schedule_from`,
  `lag_calendar`, `critical_slack_limit_days`, `multiple_critical_paths`); the P6 keys are
  unchanged.

## [1.2.0] - 2026-10-19

### Added
- Microsoft Project files. Project XML (File > Save As > XML) is read by both builds;
  `.mpp` (Project 98 to current) on the server, converted in memory by MPXJ (LGPL-2.1,
  Java; the container carries a headless JRE). Every view and check works on them. Project's
  own stored dates, slack, critical flags, actuals, Baseline 0, constraints and calendars are
  read, never recomputed; the recalculation and the Critical Path Test are not yet available
  for Project files and say so. `docs/METHODOLOGY.md` maps every field and check.
- Project-specific checks: manually scheduled tasks, logic on summary tasks, elapsed and
  percentage lags, inactive tasks (left out of every population and counted).
- `project.source_format` (`xer` | `mspdi` | `mpp`) in the API, and the UI names the file's
  own tool. Checks that need a P6-only concept report "not checkable" with the reason.
- `examples/sample-schedule.xml`: the demo project as Project would save it, on the upload
  screen beside the `.xer` sample.
- `scripts/fetch_msp_corpus.sh` and `scripts/msp_corpus.py`: MPXJ's test corpus at a pinned
  commit, and an aggregate report of what parses and whether `.mpp` and XML twins agree.

### Changed
- The parsing core is split into readers (`backend/xer.py`, `backend/mspdi.py`,
  `backend/mpp.py`) and shared analysis (`backend/analysis.py`); `backend/schedule.py` picks
  the reader from the file's content. `.xer` results are unchanged apart from four new optional
  project fields (`source_format`, and `inactive_activities`, `summary_links` and
  `msp_options`, which are null for P6), verified on the sample and on 12 real exports.
- The upload endpoint accepts `.xer`, `.xml` and `.mpp`.

## [1.1.0] - 2026-10-14

### Added
- Standalone build: the same Python parsing core and CPM engine the server runs, executed in
  the browser under Pyodide in a Web Worker. No server; the `.xer` never leaves the user's
  computer. Published at https://joaompfp.github.io/xerlock/ and attached to this release
  as `xerlock-standalone-1.1.0.zip` for hosting on any static web server.

### Changed
- The parsing core moved from `backend/main.py` to `backend/xer.py` so that both builds run
  the same code; the server's API and results are unchanged.

## [1.0.0] - 2026-10-13

First release. XERlock reviews a Primavera P6 `.xer` export read-only, in memory, and shows
its working: every figure is either P6's own value or recomputed and checked against it
(see [docs/METHODOLOGY.md](docs/METHODOLOGY.md)).

### Review views
- Gantt chart with WBS grid, critical-path link overlay, float tails, driving-chain panel,
  look-ahead filters and baseline ghost bars.
- Critical-path network diagram (activity-on-node), scoped to the critical, near-critical
  or full network.
- Progress: milestone variance, look-ahead, duration-weighted S-curve.
- Calendars: work patterns, holidays and working exceptions per calendar.
- Raw tables: every table in the file exactly as exported.
- WBS tree with roll-ups.
- Compare two snapshots, including forensic checks on changed actual dates and
  constraints; snapshots can be kept in the browser.
- Excel review report export.

### Schedule analysis
- Health Check to the DCMA 14-Point Assessment definitions and populations (DCMA 01-13;
  BEI is not computed without a baseline), plus out-of-sequence progress, ALAP and LOE on
  the critical path. Configurable targets and weights.
- Longest Path traced through driving links, using relationship free float in working
  time on the file's own calendars, and cross-checked against P6's stored flag.
- CPLI in working time.
- CPM engine: reschedules the programme in memory from its own logic, calendars,
  constraints, progress and scheduling options, and reports every activity where its
  dates or float differ from P6's.
- DCMA 12 Critical Path Test, run only when the recalculation reproduces P6 exactly.

### Project
- Licensed AGPL-3.0-or-later with an attribution term (see NOTICE); contributions under
  the CLA. Versions published before 12 October 2026 remain available under MIT.

[1.2.0]: https://github.com/joaompfp/xerlock/compare/v1.1.0...main
[1.1.0]: https://github.com/joaompfp/xerlock/releases/tag/v1.1.0
[1.0.0]: https://github.com/joaompfp/xerlock/releases/tag/v1.0.0
