"""
XERlock web API: serves the parsing core (backend/xer.py) over HTTP, and the built frontend.
"""

import json
import logging
import os
import tempfile
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel


logger = logging.getLogger("schedule-app")

# Generous for a text format (a ~20k-activity XER is well under this), but bounded so a
# single oversized upload can't exhaust the server's memory.
MAX_UPLOAD_BYTES = 50 * 1024 * 1024

app = FastAPI(
    title="XERlock",
    version="1.50.0",
    description="Parses Primavera P6 .xer exports and Microsoft Project files (XML, .mpp) in "
    "memory and returns the full schedule (activities, WBS tree, project stats, longest-path "
    "trace) as JSON. Nothing is persisted.",
)

# No CORS middleware: the frontend is served same-origin by this app in production, and the
# Vite dev server proxies /api. Cross-origin API consumers should host their own instance.

# The raw-table payload roughly doubles the response size of large schedules; tab-separated
# text compresses extremely well, so gzip keeps the wire size close to what it was before.
app.add_middleware(GZipMiddleware, minimum_size=1024)


@app.middleware("http")
async def cache_headers(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/assets/"):
        # Vite content-hashes these filenames, so they never change under the same URL.
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    elif "cache-control" not in response.headers:
        # index.html (and any other top-level file) must always be revalidated,
        # otherwise browsers can keep serving a stale build after a deploy. A response that
        # chose its own policy (the dev programmes say no-store) keeps it.
        response.headers["Cache-Control"] = "no-cache"
    return response

# ── Data models ──────────────────────────────────────────────────────────────

class ActivitySummary(BaseModel):
    task_id: int
    task_code: str
    task_name: str
    wbs_id: int
    wbs_path: str
    status: str
    pct_complete: float
    pct_complete_type: str
    early_start: Optional[str]
    early_end: Optional[str]
    late_start: Optional[str]
    late_end: Optional[str]
    total_float_hrs: Optional[float]
    free_float_hrs: float
    duration_hrs: float
    remain_duration_hrs: float
    task_type: str
    clndr_id: str
    calendar: Optional[str]
    calendar_hrs_per_day: float
    predecessors: list
    successors: list
    is_critical: bool
    is_longest_path: bool
    is_negative_float: bool
    driving_path_flag: bool
    cstr_type: Optional[str]
    cstr_date: Optional[str]
    cstr_type2: Optional[str]
    cstr_date2: Optional[str]
    act_start: Optional[str]
    act_end: Optional[str]
    target_start: Optional[str]
    target_end: Optional[str]
    activity_codes: list
    resource_names: list
    # Microsoft Project files only (backend/mspdi.py): manually scheduled task, deadline.
    manual: Optional[bool] = None
    deadline: Optional[str] = None

class WBSNode(BaseModel):
    wbs_id: int
    wbs_short_name: str
    wbs_name: str
    parent_wbs_id: Optional[int]
    seq_num: int
    level: int
    children: list
    activity_count: int

class ProjectSummary(BaseModel):
    proj_short_name: str
    total_activities: int
    total_wbs: int
    total_critical: int
    total_longest_path: int
    total_negative_float: int
    total_milestones: int
    total_complete: int
    total_active: int
    total_not_started: int
    pct_complete: float
    earliest_start: Optional[str]
    latest_end: Optional[str]
    data_date: Optional[str]
    has_resources: bool
    has_activity_codes: bool
    activity_code_types: list
    # P6 scheduling options the computed dates depend on (see schedule_options_for).
    schedule_options: dict = {}
    # DCMA check 13; None when it cannot be computed (no data date, finish complete).
    cpli: Optional[dict] = None
    # The CPM engine's reproduction of P6's dates and float (backend/recalc.py):
    # supported/reason, counts compared and differing, and the differences themselves.
    recalculation: Optional[dict] = None
    # DCMA check 12, only when the recalculation reproduces P6 exactly.
    critical_path_test: Optional[dict] = None
    # Which tool wrote the file: xer | mspdi | mpp. The UI names the tool from it.
    source_format: Optional[str] = None
    # .xer only: this project's id, and every project in the file with its activity count.
    proj_id: Optional[int] = None
    projects_in_file: Optional[list] = None
    # Microsoft Project files only (backend/mspdi.py): inactive tasks left out of every
    # population, relationships on summary tasks, Project's own scheduling settings.
    inactive_activities: Optional[int] = None
    summary_links: Optional[list] = None
    msp_options: Optional[dict] = None

class ScheduleData(BaseModel):
    project: ProjectSummary
    wbs_tree: list
    activities: list
    warnings: list = []
    calendars: list = []
    # {table_name: {"fields": [...], "rows": [[...]], "row_count": N, "truncated": bool}}
    raw_tables: dict = {}
    ermhdr: dict = {}


class ScenarioRequest(BaseModel):
    """A scenario run against a schedule the caller already has: the parsed structure
    POST /api/upload returns, which carries everything the engine needs to rebuild it.
    The app itself never posts this — it runs the same Python in the browser — so this
    route exists for API consumers (the p6 MCP, CI)."""

    kind: str
    schedule: dict
    options: dict = {}


from backend.schedule import EXTENSIONS, parse_schedule as parse_schedule_dict
from backend.isolate import ParseFailed, parse_isolated
from backend.scenario import NotSupported as ScenarioNotSupported, analyse as run_analysis
from backend.xerwrite import EditRefused, build as build_working_copy
from backend import devprogrammes, nativedoc


def parse_schedule(filepath: str) -> ScheduleData:
    """The parsing core's result, validated against the API models."""
    return ScheduleData(**parse_schedule_dict(filepath))


# The name the tests and scripts used when .xer was the only format.
parse_xer = parse_schedule


# ── API Routes ────────────────────────────────────────────────────────────────

app.include_router(devprogrammes.router)  # inert unless a local config names the files; see backend/devprogrammes.py


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/upload", response_model=ScheduleData)
async def upload_schedule(file: UploadFile = File(...), project: Optional[int] = Form(None)):
    if not file.filename or not file.filename.lower().endswith(EXTENSIONS):
        if file.filename and file.filename.lower().endswith(".pp"):
            raise HTTPException(400, "Asta Powerproject (.pp) files can't be read. In Powerproject, export the "
                                     "project as Microsoft Project XML and open that file instead.")
        raise HTTPException(400, "Only .xer, .xml (P6 or Microsoft Project) and .mpp files are accepted")

    # Stream to a temp file in chunks, enforcing the size cap as bytes arrive rather than
    # slurping an unbounded body into memory first. The reader is chosen by content, not
    # by this suffix (backend/schedule.py).
    size = 0
    with tempfile.NamedTemporaryFile(delete=False, suffix=".upload") as tmp:
        tmp_path = tmp.name
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                os.unlink(tmp_path)
                raise HTTPException(413, f"File exceeds the {MAX_UPLOAD_BYTES // (1024*1024)} MB upload limit")
            tmp.write(chunk)

    try:
        # In a child process with a time limit (backend/isolate.py), waited for off the
        # event loop, so one upload can neither freeze nor take down the server.
        data = ScheduleData(**await run_in_threadpool(parse_isolated, tmp_path, project))
    except ValueError as e:
        # The readers' refusals (e.g. "no projects") are written for the user.
        raise HTTPException(422, str(e))
    except ParseFailed as e:
        logger.error("Failed to parse uploaded schedule %r\n%s", file.filename, e.detail)
        raise HTTPException(422, str(e))
    except Exception:
        logger.exception("Failed to parse uploaded schedule %r", file.filename)
        raise HTTPException(422, "Could not parse this file as a P6 .xer export or a Microsoft Project file")
    finally:
        os.unlink(tmp_path)

    return data


@app.post("/api/scenario")
async def run_scenario(req: ScenarioRequest):
    """Reschedule a schedule in memory and report a what-if delta or a risk simulation.

    `schedule` is the JSON POST /api/upload returned; nothing is stored and no file is
    written. `kind` is 'qsra' (Monte Carlo duration risk) or 'whatif' (proposed edits and
    the finish delta). Shapes: docs/SCENARIOS.md. Runs only on P6 .xer / P6 XML files the
    calibration engine reproduces exactly; anything else is refused with a 422 and the
    reason."""
    if req.kind not in ("qsra", "whatif"):
        raise HTTPException(400, "kind must be 'qsra' or 'whatif'")
    try:
        return await run_in_threadpool(run_analysis, req.kind, req.schedule, req.options)
    except ScenarioNotSupported as e:
        raise HTTPException(422, str(e))
    except ValueError as e:
        raise HTTPException(422, str(e))


@app.post("/api/working-copy")
async def working_copy(file: UploadFile = File(...), edits: str = Form(...),
                       project: Optional[int] = Form(None)):
    """Apply a listed set of edits to a .xer and return the derived file with its manifest.

    `edits` is a JSON array (docs/WORKING-COPY.md). The response carries the whole
    manifest, the journal, the line diff and the derived file as base64. The source is
    not modified and nothing is stored: the two SHA-256 hashes identify both files.

    The app runs the same writer in the browser and never calls this route, so a file the
    user did not upload does not start travelling for an edit; this exists for
    integrations."""
    if not file.filename or not file.filename.lower().endswith(".xer"):
        raise HTTPException(400, "A working copy needs a Primavera P6 .xer file.")
    try:
        edit_list = json.loads(edits)
    except json.JSONDecodeError:
        raise HTTPException(400, "edits must be a JSON array of edit objects.")
    if not isinstance(edit_list, list):
        raise HTTPException(400, "edits must be a JSON array of edit objects.")

    raw = await file.read()
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"File exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB limit")
    try:
        payload, _derived = await run_in_threadpool(
            build_working_copy, raw, edit_list,
            project_id=project, source_name=file.filename, version=app.version)
    except EditRefused as e:
        raise HTTPException(422, str(e))
    return payload


class StoredDocument(BaseModel):
    document: str


class DocumentOps(StoredDocument):
    operations: list


@app.post("/api/document")
async def native_document(file: UploadFile = File(...), project: Optional[int] = Form(None)):
    """A .xer as openCPM's native document: canonical JSON (a UUID for every project, WBS element,
    activity, relationship and calendar, the file's own keys kept as provenance) and what the
    document does not hold of the file. Nothing is stored. docs/NATIVE-DOCUMENT.md."""
    if not file.filename or not file.filename.lower().endswith(".xer"):
        raise HTTPException(400, "The native document is read from a Primavera P6 .xer file.")
    raw = await file.read()
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"File exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB limit")
    try:
        return await run_in_threadpool(nativedoc.document_of, raw, project, file.filename)
    except nativedoc.OpError as e:
        raise HTTPException(422, str(e))


@app.post("/api/document/ops")
async def native_document_ops(req: DocumentOps):
    """Apply logged operations to a stored document: all or none, the first refusal named."""
    try:
        return await run_in_threadpool(nativedoc.apply_ops, req.document, req.operations)
    except nativedoc.OpError as e:
        raise HTTPException(422, str(e))


@app.post("/api/document/xer")
async def native_document_xer(req: StoredDocument):
    """A stored document written as .xer text, with what that file does not carry."""
    try:
        return await run_in_threadpool(nativedoc.xer_of, req.document)
    except nativedoc.OpError as e:
        raise HTTPException(422, str(e))


class DocumentCsv(BaseModel):
    activities: str
    relationships: str = ""
    data_date: str
    hours_per_day: float = 8.0
    name: str = "CSV import"


class DocumentDiff(StoredDocument):
    base: str


class DocumentLibrary(StoredDocument):
    library_id: str
    version: int
    names: Optional[list] = None


@app.post("/api/document/csv-in")
async def native_document_csv_in(req: DocumentCsv):
    """Two CSV tables (activities, relationships) as a document. The data date and the working day are the caller's."""
    try:
        return await run_in_threadpool(nativedoc.csv_open, req.activities, req.relationships, req.data_date,
                                       req.hours_per_day, req.name)
    except nativedoc.OpError as e:
        raise HTTPException(422, str(e))


class DocumentMspdi(BaseModel):
    xml: str
    data_date: Optional[str] = None


@app.post("/api/document/mspdi-in")
async def native_document_mspdi_in(req: DocumentMspdi):
    """An MS Project XML file (MSPDI) as a document, with what the document is not. The data date is the file's status date."""
    try:
        return await run_in_threadpool(nativedoc.mspdi_open, req.xml, req.data_date)
    except nativedoc.OpError as e:
        raise HTTPException(422, str(e))


@app.post("/api/document/csv-out")
async def native_document_csv_out(req: StoredDocument):
    """A stored document as two CSV tables, with what two tables do not carry."""
    try:
        return await run_in_threadpool(nativedoc.csv_of, req.document)
    except nativedoc.OpError as e:
        raise HTTPException(422, str(e))


@app.post("/api/document/mspdi")
async def native_document_mspdi(req: StoredDocument):
    """A stored document as MSPDI (Microsoft Project XML). No calculated dates are written, and the loss says so."""
    try:
        return await run_in_threadpool(nativedoc.mspdi_of, req.document)
    except nativedoc.OpError as e:
        raise HTTPException(422, str(e))


@app.post("/api/document/diff")
async def native_document_diff(req: DocumentDiff):
    """What changed between two states of one document, by identity (refused for documents that share none)."""
    try:
        return await run_in_threadpool(nativedoc.diff_of, req.base, req.document)
    except nativedoc.OpError as e:
        raise HTTPException(422, str(e))


@app.post("/api/document/library")
async def native_document_library(req: DocumentLibrary):
    """The document's calendars as a shared library at a version; adopt it with the `adopt_library` operation."""
    try:
        return await run_in_threadpool(nativedoc.library_of, req.document, req.library_id, req.version, req.names)
    except nativedoc.OpError as e:
        raise HTTPException(422, str(e))


# ── Serve frontend ───────────────────────────────────────────────────────────

FRONTEND_DIR = Path(__file__).parent.parent / "frontend" / "dist"
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
