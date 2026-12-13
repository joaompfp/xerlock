"""
Progress edits for a working copy: the data date, actual start and finish, percent complete and
constraints (issue #102, phase 3). They sit beside the other edits of backend/xerwrite.py and follow
the same rules: each rewrites only the cells it names, is validated before anything is written, and
is refused, in words, rather than approximated.

The rules are P6's. Each is stated where it is applied, and none goes beyond what a .xer stores: no
resource units (so no percent by units), no suspend and resume (they are read by the engine, not
written here), no expected finish. The dates a progress edit leaves stale are brought up to date by
the `reschedule` op in the same copy, which reads the edited file as it would any other.
"""

from datetime import datetime
from typing import Any, Optional

STAMP = "%Y-%m-%d %H:%M"

OPS = ("set_data_date", "set_actual_start", "set_actual_finish", "set_percent_complete", "set_constraint")

CONSTRAINTS = ("CS_MSO", "CS_MSOA", "CS_MSOB", "CS_MEO", "CS_MEOA", "CS_MEOB", "CS_MANDSTART", "CS_MANDFIN", "CS_ALAP")
# Constraints that hold a start date: P6 ignores them on work that has already started.
START_CONSTRAINTS = ("CS_MSO", "CS_MSOA", "CS_MSOB", "CS_MANDSTART")


def _stamp(value, what: str, where: str) -> str:
    """'YYYY-MM-DD HH:MM', exactly: a date with no time of day would invent one."""
    from backend.xerwrite import EditRefused
    try:
        return datetime.strptime(str(value).strip(), STAMP).strftime(STAMP)
    except (TypeError, ValueError):
        raise EditRefused(f"{where}: {what} must be a date and time, as YYYY-MM-DD HH:MM.")


def _project_row(doc, project: dict):
    rows = doc.table("PROJECT")["row_list"] if doc.has("PROJECT") else []
    pid = project.get("proj_id")
    if pid is not None:
        rows = [r for r in rows if doc.integer_field("PROJECT", "proj_id", r) == pid]
    return rows[0] if rows else None


def _data_date(doc, project: dict) -> Optional[str]:
    row = _project_row(doc, project)
    if row is None or "last_recalc_date" not in doc.table("PROJECT")["fields"]:
        return None
    return doc.value(row, doc.field_index("PROJECT", "last_recalc_date")).strip() or None


def apply(doc, edit: dict, where: str, entry: Any, warnings: list, project: dict) -> None:
    """Apply one progress edit to `doc`, filling the journal `entry`; appends to `warnings`."""
    from backend.xerwrite import EditRefused, _fmt_hours, _task_row
    op = edit.get("op")

    if op == "set_data_date":
        row = _project_row(doc, project)
        if row is None:
            raise EditRefused(f"{where}: this export has no PROJECT row to hold a data date.")
        date = _stamp(edit.get("date"), "the data date", where)
        before = doc.value(row, doc.field_index("PROJECT", "last_recalc_date"))
        entry["cells"].append(doc.set_cell("PROJECT", row, "last_recalc_date", date, f"{where}: the data date"))
        entry["detail"] = f"data date {before or '(none)'} -> {date}"
        later = sum(1 for t in doc.table("TASK")["row_list"] for f in ("act_start_date", "act_end_date")
                    if doc.value(t, doc.field_index("TASK", f)).strip() > date)
        if later:
            warnings.append(f"{where}: {later} actual dates in the file are after this data date; P6 would not accept them.")
        return

    task = _task_row(doc, edit.get("task_id"), where)
    code = doc.value(task, doc.field_index("TASK", "task_code"))
    entry["task_id"] = doc.integer_field("TASK", "task_id", task)
    entry["task_code"] = code
    fields = doc.table("TASK")["fields"]
    status = doc.value(task, doc.field_index("TASK", "status_code"))
    dd = _data_date(doc, project)

    def put(field: str, value: str, what: str, optional: bool = False) -> None:
        """Write a cell. A column the export does not have is a refusal, never a silent skip: an edit that is
        applied in part, with the journal saying it was applied, would be a lie about the file."""
        if field not in fields:
            if optional:
                return
            raise EditRefused(f"{where}: this export's TASK table has no '{field}' column, so {what} cannot be written. "
                              "It looks like a cut-down export; re-export from P6 with the full data.")
        entry["cells"].append(doc.set_cell("TASK", task, field, value, f"{where}: {what}"))

    def cell(field: str) -> str:
        return doc.value(task, doc.field_index("TASK", field)).strip() if field in fields else ""

    if op in ("set_actual_start", "set_actual_finish"):
        date = _stamp(edit.get("date"), "the date", where)
        if dd and date > dd:
            raise EditRefused(f"{where}: {date} is after the data date ({dd}); an actual date cannot lie in the future.")

    if op == "set_actual_start":
        if status == "TK_Complete" and cell("act_end_date") and date > cell("act_end_date"):
            raise EditRefused(f"{where}: {code} started {date}, which is after its actual finish ({cell('act_end_date')}).")
        put("act_start_date", date, "the actual start")
        if status == "TK_NotStart":
            put("status_code", "TK_Active", "the status")
        entry["detail"] = f"{code} actual start {cell('act_start_date') or '(none)'} -> {date}" + (
            "; now in progress" if status == "TK_NotStart" else "")

    elif op == "set_actual_finish":
        start = cell("act_start_date")
        if edit.get("start") not in (None, ""):
            start = _stamp(edit.get("start"), "the actual start", where)
            if dd and start > dd:
                raise EditRefused(f"{where}: {start} is after the data date ({dd}); an actual date cannot lie in the future.")
        if not start:
            raise EditRefused(f"{where}: {code} has no actual start, so it cannot be finished; give the 'start' as well.")
        if date < start:
            raise EditRefused(f"{where}: {code} finishes {date}, which is before its actual start ({start}).")
        if start != cell("act_start_date"):
            put("act_start_date", start, "the actual start")
        put("act_end_date", date, "the actual finish")
        put("status_code", "TK_Complete", "the status")
        put("remain_drtn_hr_cnt", "0", "the remaining duration")
        if cell("complete_pct_type") != "CP_Drtn":      # by duration the percent follows the remaining, which is now none
            put("phys_complete_pct", "100", "the percent complete", optional=True)
        entry["detail"] = f"{code} finished {date}" + (f" (started {start})" if start != cell("act_start_date") else "")

    elif op == "set_percent_complete":
        try:
            pct = float(str(edit.get("pct")))
        except (TypeError, ValueError):
            raise EditRefused(f"{where}: the percent complete must be a number.")
        if not 0 < pct < 100:
            raise EditRefused(f"{where}: the percent complete must lie between 0 and 100, exclusive: "
                              "record the actual start for 0%, the actual finish for 100%.")
        if status != "TK_Active":
            raise EditRefused(f"{where}: {code} " + ("is complete." if status == "TK_Complete" else
                              "has no actual start, so no progress can be recorded on it; record the actual start first."))
        kind = cell("complete_pct_type") or "CP_Phys"
        if kind == "CP_Units":
            raise EditRefused(f"{where}: {code} measures percent complete by units, which depend on resources this "
                              "writer does not model, so it would be a guess.")
        if kind == "CP_Drtn":
            target = cell("target_drtn_hr_cnt")
            try:
                original = float(target)
            except ValueError:
                raise EditRefused(f"{where}: {code} has no original duration to take the percent of.")
            remain = original * (1 - pct / 100)
            before = cell("remain_drtn_hr_cnt")
            put("remain_drtn_hr_cnt", _fmt_hours(remain), "the remaining duration")
            entry["detail"] = f"{code} {pct:g}% by duration: remaining {before or '0'} h -> {_fmt_hours(remain)} h"
        else:
            before = cell("phys_complete_pct")
            put("phys_complete_pct", _fmt_hours(pct), "the percent complete")
            entry["detail"] = f"{code} {pct:g}% physical (was {before or '0'}%); remaining duration unchanged"

    else:  # set_constraint
        ctype = str(edit.get("type") or "").strip().upper()
        if ctype not in CONSTRAINTS:
            raise EditRefused(f"{where}: unknown constraint type '{ctype}'; use one of {', '.join(CONSTRAINTS)}.")
        if status == "TK_Complete":
            raise EditRefused(f"{where}: {code} is complete; a constraint on finished work means nothing.")
        raw_date = edit.get("date")
        if ctype == "CS_ALAP":
            if raw_date not in (None, ""):
                raise EditRefused(f"{where}: As Late As Possible takes no date.")
            date = ""
        else:
            if raw_date in (None, ""):
                raise EditRefused(f"{where}: {ctype} needs a date.")
            date = _stamp(raw_date, "the constraint date", where)
        before = " ".join(x for x in (cell("cstr_type"), cell("cstr_date")) if x) or "none"
        put("cstr_type", ctype, "the constraint")
        put("cstr_date", date, "the constraint date")
        entry["detail"] = f"{code} constraint {before} -> {ctype}{' ' + date if date else ''}"
        if status == "TK_Active" and ctype in START_CONSTRAINTS:
            warnings.append(f"{where}: {code} has already started, and P6 ignores a start constraint on started work.")
