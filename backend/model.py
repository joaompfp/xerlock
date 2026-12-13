"""The shapes the readers hand to the analysis: one place that says what a parsed schedule is.

Every reader (.xer, P6 XML, Microsoft Project) produces the same intermediate, and
`analysis.build` documents it in prose. These TypedDicts make the same statement checkable:
mypy (run in CI) catches a renamed or missing key at the reader that wrote it, not as a
KeyError in a figure somewhere downstream. They are plain dicts at run time, so nothing about
what is serialised or tested changes.
"""

from datetime import datetime
from typing import Any, Callable, TypedDict


class RawTable(TypedDict):
    """One table of a .xer exactly as exported: %F field names, %R rows (padded to the field
    count), the row count before any cap, and whether the rows were cut."""
    fields: list[str]
    rows: list[list[str]]
    row_count: int
    truncated: bool


class Ermhdr(TypedDict, total=False):
    version: str
    export_date: str
    fields: list[str]


class _ActivityRequired(TypedDict):
    task_id: int | None
    task_code: str | None
    task_name: str | None
    wbs_id: int | None
    status: str
    pct_complete: float
    pct_complete_type: str
    early_start: datetime | None
    early_end: datetime | None
    late_start: datetime | None
    late_end: datetime | None
    total_float_hrs: float | None
    free_float_hrs: float
    duration_hrs: float
    remain_duration_hrs: float
    task_type: str
    clndr_id: str
    calendar: str
    calendar_hrs_per_day: float
    driving_path_flag: bool
    cstr_type: str | None
    cstr_date: datetime | None
    cstr_type2: str | None
    cstr_date2: datetime | None
    act_start: datetime | None
    act_end: datetime | None
    target_start: datetime | None
    target_end: datetime | None
    activity_codes: list[dict[str, str]]
    resource_names: list[str]


class _ActivityOptional(TypedDict, total=False):
    # A .xer carries expect_end; only Microsoft Project files carry the rest. (Split into two
    # classes rather than NotRequired, which needs Python 3.11; the README supports 3.10.)
    expect_end: datetime | None
    suspend_date: datetime | None
    resume_date: datetime | None
    manual: bool
    deadline: datetime | None
    critical: bool


class Activity(_ActivityRequired, _ActivityOptional):
    """One activity of the neutral intermediate, in file order."""


class _LinkRequired(TypedDict):
    pred_id: int
    succ_id: int
    type: str
    lag_hrs: float


class _LinkOptional(TypedDict, total=False):
    lag_elapsed: bool
    lag_pct: int | None  # percent of the predecessor's duration, when the lag is one


class Link(_LinkRequired, _LinkOptional):
    """A relationship between two activities of the schedule."""


class WbsRow(TypedDict):
    wbs_id: int | None
    wbs_short_name: str
    wbs_name: str
    parent_wbs_id: int | None
    seq_num: int


class Intermediate(TypedDict):
    """What `xer.read_tables` (and the XML and Project readers) return."""
    project: dict[str, Any]
    activities: list[Activity]
    links: list[Link]
    wbs: list[WbsRow]
    calendars: list[dict[str, Any]]
    has_resources: bool
    activity_code_types: list[str]
    warnings: list[str]
    raw_tables: dict[str, RawTable]
    ermhdr: Ermhdr
    recalculate: Callable[..., Any]
