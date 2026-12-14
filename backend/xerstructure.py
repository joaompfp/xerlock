"""
Structural edits of a working copy: insert, delete and dissolve an activity.

Same contract as the cell edits in backend/xerwrite.py: validated before the file is rendered, one refusal aborts the
whole batch, and the file is the source's own bytes except the rows these edits name. What differs is that an activity
is not one cell but a row in TASK plus rows elsewhere that point at it, so each edit says exactly which rows it adds or
removes, and refuses, by name, anything it cannot carry without leaving the file inconsistent:

* **insert**: a new activity with nothing the caller did not state or the project did not declare. The WBS element and
  the calendar come from the project's own defaults when the edit does not name them, and the journal says which were
  defaults. The flags P6 needs on a row (duration type, percent-complete type, priority) are copied from an existing
  not-started activity of the same project, which the journal names. It carries no dates: P6 (F9) or the rescheduled
  copy computes them.
* **delete**: only an activity that has not started (deleting progress would lose the actuals), and only with its
  relationships named in `drop_links` when it has any. Refused when rows elsewhere in the file reference it that this
  edit does not know how to remove (resource assignments, user-defined fields, ...).
* **dissolve**: remove an activity and join each predecessor to each successor, so the logic through it is kept.
  Only for finish-to-start relationships with no lag on both sides; anything else changes what the logic means and is
  refused rather than approximated.

Pure Python with no web framework: it runs behind the API and in the browser under Pyodide.
"""

import base64
import uuid
from typing import Optional

from backend.xerdoc import (
    EditRefused, XerDoc, _Entry, _Row, _cal_hrs_per_day, _existing_link, _fmt_hours, _int_id, _task_row,
)

STRUCTURAL_OPS = ("insert_activity", "delete_activity", "dissolve_activity")

# Activity types an inserted activity can have, and the duration each must have.
_TYPES = {"task": "TT_Task", "start_milestone": "TT_Mile", "finish_milestone": "TT_FinMile"}
# The row flags copied from a not-started activity of the same project; everything else on the new row is blank or set
# from the edit.
_COPIED = ("duration_type", "complete_pct_type", "priority_type", "rev_fdbk_flag", "lock_plan_flag",
           "auto_compute_act_flag", "est_wt")
# Tables the delete and dissolve edits know how to clean up for an activity. Any other table that points at the
# activity makes the edit refuse.
_CLEANED = ("TASK", "TASKPRED", "TASKMEMO", "TASKACTV")


def _guid() -> str:
    """A P6 GUID: 22 characters of URL-safe base64 of a random UUID."""
    return base64.urlsafe_b64encode(uuid.uuid4().bytes).decode("ascii").rstrip("=")


def _code(doc: XerDoc, task: _Row) -> str:
    return doc.value(task, doc.field_index("TASK", "task_code"))


def _project_row(doc: XerDoc, proj_id: Optional[int], where: str) -> _Row:
    rows = doc.table("PROJECT")["row_list"] if doc.has("PROJECT") else []
    if proj_id is not None:
        rows = [r for r in rows if doc.integer_field("PROJECT", "proj_id", r) == proj_id]
    if len(rows) != 1:
        raise EditRefused(f"{where}: name the project with 'proj_id'; this file holds {len(rows)} that match.")
    return rows[0]


def insert_activity(doc: XerDoc, edit: dict, where: str, entry: _Entry) -> None:
    code = str(edit.get("code") or "").strip()
    name = str(edit.get("name") or "").strip()
    if not code or not name:
        raise EditRefused(f"{where}: an inserted activity needs a 'code' and a 'name'; XERlock does not invent either.")
    if len(name) > 255 or len(code) > 40:
        raise EditRefused(f"{where}: the code is limited to 40 characters and the name to 255.")
    kind = str(edit.get("type") or "task")
    if kind not in _TYPES:
        raise EditRefused(f"{where}: type must be one of {', '.join(_TYPES)}.")
    raw_days = edit.get("days")
    if raw_days in (None, ""):
        if kind == "task":
            raise EditRefused(f"{where}: 'days' is required for a task (0 for a milestone).")
        raw_days = 0
    try:
        days = float(raw_days)
    except (TypeError, ValueError):
        raise EditRefused(f"{where}: 'days' must be a number.")
    if days < 0 or (kind != "task" and days != 0):
        raise EditRefused(f"{where}: a duration cannot be negative, and a milestone has none.")

    if code in doc.inserted:
        raise EditRefused(f"{where}: this batch already inserted an activity coded {code!r}. Later edits name an inserted "
                          "activity by its code, so two would be ambiguous (even in different projects); use another code.")
    proj = _project_row(doc, edit.get("proj_id") if edit.get("proj_id") is None else _int_id(edit.get("proj_id"), f"{where}: the project"), where)
    proj_id = doc.integer_field("PROJECT", "proj_id", proj)
    if any(doc.value(r, doc.field_index("TASK", "task_code")) == code and doc.integer_field("TASK", "proj_id", r) == proj_id
           for r in doc.live_rows("TASK")):
        raise EditRefused(f"{where}: the activity code {code!r} is already used in this project.")

    # The template: an activity of this project that has not started, whose row flags the new one takes.
    template = next((r for r in doc.live_rows("TASK")
                     if doc.integer_field("TASK", "proj_id", r) == proj_id
                     and doc.value(r, doc.field_index("TASK", "status_code")) == "TK_NotStart"
                     and doc.value(r, doc.field_index("TASK", "task_type")) == "TT_Task"), None)
    if template is None:
        raise EditRefused(f"{where}: the project has no not-started task whose row settings the new activity could take; "
                          "nothing is invented in their place.")

    defaults: list = []
    wbs = edit.get("wbs_id")
    if wbs in (None, ""):
        roots = [r for r in doc.live_rows("PROJWBS")
                 if doc.integer_field("PROJWBS", "proj_id", r) == proj_id
                 and doc.value(r, doc.field_index("PROJWBS", "proj_node_flag")) == "Y"] if doc.has("PROJWBS") else []
        if len(roots) != 1:
            raise EditRefused(f"{where}: name the WBS element with 'wbs_id'; the project root cannot be told apart.")
        wbs = doc.integer_field("PROJWBS", "wbs_id", roots[0])
        defaults.append("WBS (the project root)")
    else:
        found = doc.rows_where("PROJWBS", "wbs_id", _int_id(wbs, f"{where}: the WBS")) if doc.has("PROJWBS") else []
        if not found:
            raise EditRefused(f"{where}: WBS element {wbs} is not in this file.")
        if doc.integer_field("PROJWBS", "proj_id", found[0]) != proj_id:
            raise EditRefused(f"{where}: WBS element {wbs} belongs to another project; the activity would sit outside "
                              "its own project's WBS tree.")
    cal = edit.get("clndr_id")
    if cal in (None, ""):
        cal = doc.value(proj, doc.field_index("PROJECT", "clndr_id")).strip() if "clndr_id" in doc.table("PROJECT")["fields"] else ""
        if not cal:
            raise EditRefused(f"{where}: the project names no default calendar; give 'clndr_id'.")
        defaults.append("calendar (the project's default)")
    if not doc.has("CALENDAR") or not doc.rows_where("CALENDAR", "clndr_id", _int_id(cal, f"{where}: the calendar")):
        raise EditRefused(f"{where}: calendar {cal} is not in this file.")

    new_id = doc.next_id("TASK", "task_id")
    row: dict = {f: doc.value(template, doc.field_index("TASK", f)) for f in _COPIED if f in doc.table("TASK")["fields"]}
    row.update({"task_id": str(new_id), "proj_id": str(proj_id), "wbs_id": str(wbs), "clndr_id": str(cal),
             "task_code": code, "task_name": name, "status_code": "TK_NotStart", "task_type": _TYPES[kind],
             "guid": _guid()})
    per_day = _cal_hrs_per_day(doc, int(cal))
    hrs = _fmt_hours(days * per_day)
    row["target_drtn_hr_cnt"] = hrs
    row["remain_drtn_hr_cnt"] = hrs
    doc.inserted[code] = new_id
    entry["task_id"] = new_id
    entry["task_code"] = code
    entry["cells"].append(doc.add_row("TASK", row, f"{where}: the activity"))
    entry["detail"] = (f"inserted {code} '{name}' ({kind}, {days:g} d at {per_day:g} h/day), no dates until the file is "
                       f"recalculated; row settings from {_code(doc, template)}"
                       + (f"; defaults used: {', '.join(defaults)}" if defaults else ""))


def _references(doc: XerDoc, task_id: int) -> dict:
    """{table: row count} for every table but TASK that holds a row pointing at the activity: by `task_id` or
    `pred_task_id`, or, for user-defined field values, by `fk_id` when the field belongs to activities."""
    out: dict = {}

    def add(name: str, n: int) -> None:
        if n:
            out[name] = out.get(name, 0) + n

    for name, table in doc.tables.items():
        if name == "TASK":
            continue
        fields = table["fields"]
        for f in ("task_id", "pred_task_id"):
            if f in fields:
                add(name, len(doc.rows_where(name, f, task_id)))
        if "fk_id" in fields:
            # UDFVALUE.fk_id is the id of whatever object the field is on; the field's type says which table that is.
            # Without that answer the row is counted: leaving a value behind is worse than refusing.
            for r in doc.rows_where(name, "fk_id", task_id):
                owner = ""
                if name == "UDFVALUE" and doc.has("UDFTYPE") and "udf_type_id" in fields:
                    types = doc.rows_where("UDFTYPE", "udf_type_id", doc.value(r, doc.field_index(name, "udf_type_id")))
                    owner = doc.value(types[0], doc.field_index("UDFTYPE", "table_name")) if types and "table_name" in doc.table("UDFTYPE")["fields"] else ""
                if owner in ("", "TASK"):
                    add(name, 1)
    return out


def _links_of(doc: XerDoc, task_id: int) -> tuple:
    """(predecessor links, successor links) of the activity as TASKPRED rows."""
    if not doc.has("TASKPRED"):
        return [], []
    pred = [r for r in doc.rows_where("TASKPRED", "task_id", task_id)]
    succ = [r for r in doc.rows_where("TASKPRED", "pred_task_id", task_id)]
    return pred, succ


def _remove_rows(doc: XerDoc, task_id: int, entry: _Entry) -> None:
    for table, field in (("TASKPRED", "task_id"), ("TASKPRED", "pred_task_id"), ("TASKMEMO", "task_id"), ("TASKACTV", "task_id")):
        if not doc.has(table):
            continue
        for r in doc.rows_where(table, field, task_id):
            if r["line"] in doc._deleted:
                continue
            doc.delete_row(r)
            entry["cells"].append({"table": table, "field": "(row)", "before": f"{field}={task_id}", "after": None})


def _guard_removal(doc: XerDoc, edit: dict, where: str) -> tuple:
    task = _task_row(doc, edit.get("task_id"), where)
    task_id = doc.integer_field("TASK", "task_id", task)
    assert task_id is not None
    code = _code(doc, task)
    status = doc.value(task, doc.field_index("TASK", "status_code"))
    if status != "TK_NotStart":
        raise EditRefused(f"{where}: {code} has started, and removing it would lose its actual dates and progress. "
                          "Only an activity that has not started can be removed.")
    odd = {t: n for t, n in _references(doc, task_id).items() if t not in _CLEANED}
    if odd:
        raise EditRefused(f"{where}: {code} is referenced by " + ", ".join(f"{n} row(s) in {t}" for t, n in sorted(odd.items()))
                          + ", which this edit does not know how to remove without leaving the file inconsistent.")
    return task, task_id, code


def delete_activity(doc: XerDoc, edit: dict, where: str, entry: _Entry) -> None:
    task, task_id, code = _guard_removal(doc, edit, where)
    preds, succs = _links_of(doc, task_id)
    if (preds or succs) and not edit.get("drop_links"):
        raise EditRefused(f"{where}: {code} has {len(preds)} predecessor(s) and {len(succs)} successor(s); deleting it removes "
                          "those relationships and opens the logic around it. Say so with 'drop_links': true, or "
                          "dissolve it to keep the logic through it.")
    entry["task_id"], entry["task_code"] = task_id, code
    _remove_rows(doc, task_id, entry)
    doc.delete_row(task)
    entry["cells"].append({"table": "TASK", "field": "(row)", "before": code, "after": None})
    entry["detail"] = f"deleted {code} with {len(preds)} predecessor and {len(succs)} successor relationship(s)"


def dissolve_activity(doc: XerDoc, edit: dict, where: str, entry: _Entry) -> None:
    task, task_id, code = _guard_removal(doc, edit, where)
    preds, succs = _links_of(doc, task_id)
    if not preds or not succs:
        raise EditRefused(f"{where}: {code} has {len(preds)} predecessor(s) and {len(succs)} successor(s); there is nothing "
                          "to join through it. Delete it instead.")
    ti, ps = doc.field_index("TASKPRED", "task_id"), doc.field_index("TASKPRED", "pred_task_id")
    ty, lg = doc.field_index("TASKPRED", "pred_type"), doc.field_index("TASKPRED", "lag_hr_cnt")
    for r in preds + succs:
        lag = doc.value(r, lg).strip()
        if doc.value(r, ty) != "PR_FS" or (lag not in ("", "0") and float(lag or 0) != 0):
            other = doc.value(r, ps if r in preds else ti)
            raise EditRefused(f"{where}: the relationship between {code} and activity {other} is not finish-to-start with no lag, "
                              "and joining across it would change what the logic means. Edit it first, or delete the activity.")
    pairs = []
    for p in preds:
        for s in succs:
            a, b = doc.integer_field("TASKPRED", "pred_task_id", p), doc.integer_field("TASKPRED", "task_id", s)
            if a is None or b is None:
                raise EditRefused(f"{where}: a relationship around {code} has no readable activity id.")
            pairs.append((a, b))
    entry["task_id"], entry["task_code"] = task_id, code
    _remove_rows(doc, task_id, entry)
    doc.delete_row(task)
    entry["cells"].append({"table": "TASK", "field": "(row)", "before": code, "after": None})
    joined, kept = [], []
    for a, b in pairs:
        pa, pb = _task_row(doc, a, where), _task_row(doc, b, where)
        existing = _existing_link(doc, b, a)
        if existing is not None:
            lag = doc.value(existing, doc.field_index("TASKPRED", "lag_hr_cnt")).strip()
            if doc.value(existing, doc.field_index("TASKPRED", "pred_type")) != "PR_FS" or float(lag or 0) < 0:
                raise EditRefused(f"{where}: {_code(doc, pa)} already links to {_code(doc, pb)}, but not finish to start with a "
                                  "non-negative lag, so it does not hold the logic that passes through "
                                  f"{code}. Change that relationship first.")
            kept.append(f"{_code(doc, pa)} -> {_code(doc, pb)}")
            continue
        doc.add_row("TASKPRED", {
            "task_pred_id": str(doc.next_id("TASKPRED", "task_pred_id")), "task_id": str(b), "pred_task_id": str(a),
            "proj_id": str(doc.integer_field("TASK", "proj_id", pb)), "pred_proj_id": str(doc.integer_field("TASK", "proj_id", pa)),
            "pred_type": "PR_FS", "lag_hr_cnt": "0"}, f"{where}: the joining relationship")
        entry["cells"].append({"table": "TASKPRED", "field": "(new row)", "before": None,
                               "after": f"{_code(doc, pa)} -> {_code(doc, pb)} PR_FS"})
        joined.append(f"{_code(doc, pa)} -> {_code(doc, pb)}")
    entry["detail"] = (f"dissolved {code}: joined {', '.join(joined) or 'nothing new'}"
                       + (f"; already linked: {', '.join(kept)}" if kept else ""))


def apply(op: str, doc: XerDoc, edit: dict, where: str, entry: _Entry) -> None:
    {"insert_activity": insert_activity, "delete_activity": delete_activity, "dissolve_activity": dissolve_activity}[op](
        doc, edit, where, entry)
