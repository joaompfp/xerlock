"""
Working copies: the same .xer with a listed set of edits, and the record that proves it.

XERlock reads a file by rebuilding it (backend/recalc.py); that is why a review can be
trusted. A working copy is the other direction and takes the opposite approach: it does
not rebuild the file from the model, because a rebuild would silently drop every field
the model does not carry. It edits the file's own text, line by line, one cell at a time.

Every row is kept as the bytes it arrived as. Only the cells an edit names are rewritten,
so every other byte in the exported file is identical to the source: the difference
between the two files is exactly the journal, and the two SHA-256 hashes in the manifest
say which file is which. The diff at the end of the manifest proves it line by line.

What a working copy does not do is reschedule. Durations, relationships and constraints
are file data; the early and late dates next to them are P6's stored results, and P6
recomputes them on open or on F9. Writing dates from this app's engine would put two
different programmes in one file. The manifest says so in `notes`.

Pure Python with no web framework, like backend/xer.py: it runs behind the API and in the
browser under Pyodide, where the file never leaves the machine.
"""

import base64
import hashlib
import os
import tempfile
from datetime import datetime, timezone
from html import escape
from typing import Any, Optional, TypedDict

from backend import xerprogress

# The formats this can edit. A Project XML or .mpp is a different document with a
# different writer; refusing is better than producing a file that only looks right.
EDITABLE = ("xer",)

# Relationship types P6 stores in TASKPRED.pred_type.
LINK_TYPES = ("PR_FS", "PR_SS", "PR_FF", "PR_SF")

# Activity types with no duration to edit, as in backend/whatif.py.
NO_DURATION = ("TT_Mile", "TT_StartMile", "TT_FinMile")

# P6 stores notebook text as an HTML document.
_MEMO_HEAD = (
    '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.0 Transitional//EN">'
    '<HTML><HEAD><META content="text/html; charset=unicode" http-equiv=Content-Type>'
    '</HEAD><BODY>'
)
_MEMO_TAIL = "</BODY></HTML>"

# A value that carries a tab or a newline would split or end its row.
_FORBIDDEN = ("\t", "\n", "\r")

# The diff goes into the manifest; beyond this many changed lines it is summarised.
DIFF_MAX_CHANGED = 400


class EditRefused(ValueError):
    """An edit that cannot be written to this file, with a message written for the user."""


def _is_utf8(raw: bytes) -> bool:
    try:
        raw.decode("utf-8")
        return True
    except UnicodeDecodeError:
        return False


def _split_cr(line: bytes) -> tuple[bytes, bool]:
    if line.endswith(b"\r"):
        return line[:-1], True
    return line, False


def _fmt_hours(h: float) -> str:
    """Hours as P6 writes them: no trailing zeros, no exponent."""
    s = f"{h:.6f}".rstrip("0").rstrip(".")
    return s or "0"


class _RowRequired(TypedDict):
    line: int | None  # None for a row added in this batch: it has no source line
    values: list[bytes]
    cr: bool


class _Row(_RowRequired, total=False):
    """One %R line: where it is, its cells (bytes, as exported) and whether it ends in CR.
    `added` marks a row appended in this batch. (Split in two classes, not NotRequired,
    which needs Python 3.11.)"""
    added: bool


class _Table(TypedDict):
    """One %T table as the document found it."""
    fields: list[str]
    row_list: list[_Row]
    header: int
    field_line: int
    last_row_line: int | None


class _Entry(TypedDict):
    """One line of the edit journal."""
    n: int
    op: Any
    task_id: int | None
    task_code: str | None
    detail: str
    cells: list[Any]


class XerDoc:
    """A .xer held as its own lines, with an index over the tables it contains."""

    def __init__(self, raw: bytes):
        if not raw:
            raise EditRefused("The file is empty.")
        if not raw.lstrip().startswith(b"ERMHDR"):
            raise EditRefused("A working copy can only be made from a Primavera P6 .xer export.")
        self.raw = raw
        self.encoding = "utf-8" if _is_utf8(raw) else "cp1252"
        self.lines = raw.split(b"\n")
        self.tables: "dict[str, _Table]" = {}
        self._replaced: "dict[int, bytes]" = {}
        self._deleted: "set[int]" = set()
        self._insert_after: "dict[int, list[bytes]]" = {}
        self._parse()

    # ── reading ──────────────────────────────────────────────────────────────

    def _parse(self) -> None:
        cur: _Table | None = None
        for idx, line in enumerate(self.lines):
            body, _ = _split_cr(line)
            if body.startswith(b"%T\t"):
                name = body[3:].strip().decode("ascii", "replace")
                cur = {"fields": [], "row_list": [], "header": idx, "field_line": idx,
                       "last_row_line": None}
                self.tables[name] = cur
            elif body.startswith(b"%F\t") and cur is not None:
                cur["fields"] = [f.decode("ascii", "replace") for f in body[3:].split(b"\t")]
                cur["field_line"] = idx
                cur["last_row_line"] = idx
            elif body.startswith(b"%R\t") and cur is not None:
                cur["row_list"].append({
                    "line": idx,
                    "values": body[3:].split(b"\t"),
                    "cr": line.endswith(b"\r"),
                })
                cur["last_row_line"] = idx

    def table(self, name: str) -> _Table:
        t = self.tables.get(name)
        if t is None:
            raise EditRefused(
                f"This export has no {name} table, so there is nowhere to record that change. "
                "It looks like a cut-down export; re-export from P6 with the full data."
            )
        return t

    def has(self, name: str) -> bool:
        return name in self.tables

    def field_index(self, table: str, field: str) -> int:
        t = self.table(table)
        try:
            return t["fields"].index(field)
        except ValueError:
            raise EditRefused(f"This export's {table} table has no '{field}' column.")

    @staticmethod
    def value(row: _Row, i: int) -> str:
        vals = row["values"]
        return vals[i].decode("utf-8", "replace") if i < len(vals) else ""

    def rows_where(self, table: str, field: str, value) -> list:
        i = self.field_index(table, field)
        want = str(value)
        return [r for r in self.table(table)["row_list"] if self.value(r, i) == want]

    def one_row(self, table: str, field: str, value, what: str) -> dict:
        rows = self.rows_where(table, field, value)
        if not rows:
            raise EditRefused(f"{what} is not in this file.")
        if len(rows) > 1:
            raise EditRefused(f"{what} appears {len(rows)} times in this file; the edit is ambiguous.")
        return rows[0]

    def integer_field(self, table: str, field: str, row: _Row) -> Optional[int]:
        raw = self.value(row, self.field_index(table, field)).strip()
        try:
            return int(raw)
        except ValueError:
            return None

    def next_id(self, table: str, field: str) -> int:
        """One past the largest id in use. P6 renumbers its own ids on import, so the only
        requirement is that the ids in the file stay unique."""
        i = self.field_index(table, field)
        top = 0
        for r in self.table(table)["row_list"]:
            try:
                top = max(top, int(self.value(r, i).strip()))
            except ValueError:
                continue
        return top + 1

    # ── writing ──────────────────────────────────────────────────────────────

    def _encode(self, value: str, what: str) -> bytes:
        for bad in _FORBIDDEN:
            if bad in value:
                raise EditRefused(f"{what} contains a tab or a line break, which would break the file's rows.")
        try:
            return value.encode(self.encoding)
        except UnicodeEncodeError:
            raise EditRefused(
                f"{what} has a character this file cannot store: it is {self.encoding} encoded "
                "(the encoding P6 exported it in), and the character is outside it."
            )

    def set_cell(self, table: str, row: _Row, field: str, value: str, what: str) -> dict:
        """Write one cell. Returns the journal entry for it (before/after)."""
        i = self.field_index(table, field)
        before = self.value(row, i)
        vals = list(row["values"])
        while len(vals) < len(self.table(table)["fields"]):
            vals.append(b"")
        vals[i] = self._encode(value, what)
        row["values"] = vals
        if row["line"] is None:
            raise EditRefused(f"{what}: that row was added in this same batch and cannot be edited after it.")
        self._replaced[row["line"]] = b"%R\t" + b"\t".join(vals) + (b"\r" if row["cr"] else b"")
        return {"table": table, "field": field, "before": before, "after": value}

    def add_row(self, table: str, values: dict, what: str) -> dict:
        """Append a row to the end of a table, filling only the named fields."""
        t = self.table(table)
        fields = t["fields"]
        vals = [b""] * len(fields)
        for name, value in values.items():
            if name not in fields:
                raise EditRefused(f"This export's {table} table has no '{name}' column, so {what} cannot be written.")
            vals[fields.index(name)] = self._encode(value, what)
        cr = any(r["cr"] for r in t["row_list"]) or b"\r\n" in self.raw[:4096]
        line = b"%R\t" + b"\t".join(vals) + (b"\r" if cr else b"")
        anchor = t["last_row_line"]
        if anchor is None:
            raise EditRefused(f"This export's {table} table has no field line, so a row cannot be added to it.")
        self._insert_after.setdefault(anchor, []).append(line)
        # Register the row in the table as well, with no source line: later edits in the
        # same batch must see it, or two added relationships would take the same id and
        # the cycle check would run on a network missing the link it is checking.
        added: _Row = {"line": None, "values": vals, "cr": cr, "added": True}
        t["row_list"].append(added)
        return {"table": table, "field": "(new row)", "before": None,
                "after": " | ".join(f"{k}={v}" for k, v in values.items() if v != "")}

    def delete_row(self, row: _Row) -> None:
        line = row["line"]
        if row.get("added") or line is None:
            raise EditRefused("A row added by this working copy cannot also be deleted by it.")
        self._deleted.add(line)

    # ── output ───────────────────────────────────────────────────────────────

    def _records(self):
        """Every output line as (kind, text, source line index or None for an insert)."""
        out = []
        for idx, line in enumerate(self.lines):
            if idx in self._deleted:
                out.append(("-", line, idx))
            elif idx in self._replaced:
                out.append(("-", line, idx))
                out.append(("+", self._replaced[idx], idx))
            else:
                out.append((" ", line, idx))
            # Rows added to a table hang off its last row, which this batch may also have
            # deleted: they are still written.
            for extra in self._insert_after.get(idx, []):
                out.append(("+", extra, None))
        return out

    def render(self) -> bytes:
        return b"\n".join(self._render_lines())

    def _render_lines(self) -> list[bytes]:
        # The '-' side of a replacement is the source line, which the copy does not keep.
        return [text for kind, text, _i in self._records() if kind != "-"]


def _unified(records, context: int = 2) -> tuple[str, bool]:
    """A unified diff of the records (text diff, decoded for reading), grouped into
    hunks with `context` unchanged lines around each change."""
    changed = [i for i, (kind, _t, _o) in enumerate(records) if kind != " "]
    if not changed:
        return "", False
    groups = []
    start = prev = changed[0]
    for i in changed[1:]:
        if i - prev <= 2 * context + 1:
            prev = i
            continue
        groups.append((start, prev))
        start = prev = i
    groups.append((start, prev))

    # Line numbers in the old and new file, up to each record.
    old_no, new_no = [], []
    o = n = 0
    for kind, _t, _i in records:
        old_no.append(o)
        new_no.append(n)
        if kind != "+":
            o += 1
        if kind != "-":
            n += 1
    total_old, total_new = o, n

    lines, shown, truncated = [], 0, False
    for a, b in groups:
        lo, hi = max(0, a - context), min(len(records) - 1, b + context)
        if shown >= DIFF_MAX_CHANGED:
            truncated = True
            break
        block = records[lo:hi + 1]
        old_count = sum(1 for k, _t, _i in block if k != "+")
        new_count = sum(1 for k, _t, _i in block if k != "-")
        lines.append(f"@@ -{old_no[lo] + 1},{old_count} +{new_no[lo] + 1},{new_count} @@")
        for kind, text, _i in block:
            lines.append(kind + text.decode("utf-8", "replace").rstrip("\r"))
            if kind != " ":
                shown += 1
    if len(lines) > 1:
        lines.insert(0, f"--- source ({total_old} lines)")
        lines.insert(1, f"+++ working copy ({total_new} lines)")
    return "\n".join(lines), truncated


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _default_name(source_name: str) -> str:
    stem = source_name.rsplit("/", 1)[-1]
    if stem.lower().endswith(".xer"):
        stem = stem[:-4]
    return f"{stem} - working copy.xer"


def _edit_project(doc: "XerDoc", edits: list) -> Optional[int]:
    """The proj_id of the first activity an edit names: a multi-project .xer holds more
    than one, and the manifest must describe the one that changed."""
    for edit in edits:
        if not isinstance(edit, dict):
            continue
        for key in ("task_id", "succ", "pred"):
            if edit.get(key) is None:
                continue
            rows = doc.rows_where("TASK", "task_id", int(edit[key])) if str(edit[key]).lstrip("-").isdigit() else []
            if rows:
                return doc.integer_field("TASK", "proj_id", rows[0])
    return None


def _project_context(doc: "XerDoc", project_id: Optional[int], overrides: dict) -> dict:
    """The project the manifest names: read from the file's own PROJECT row, since the
    writer is given bytes and nothing else. `overrides` may add a readable name."""
    row = None
    if doc.has("PROJECT"):
        rows = doc.table("PROJECT")["row_list"]
        if project_id is not None:
            rows = [r for r in rows if doc.integer_field("PROJECT", "proj_id", r) == project_id]
        elif rows:
            rows = rows[:1]
        row = rows[0] if rows else None
    ctx: dict[str, Any] = {"proj_id": project_id, "name": None, "short_name": None, "data_date": None}
    if row is not None:
        ctx["proj_id"] = doc.integer_field("PROJECT", "proj_id", row) or project_id
        ctx["short_name"] = doc.value(row, doc.field_index("PROJECT", "proj_short_name")) or None
        if "last_recalc_date" in doc.table("PROJECT")["fields"]:
            ctx["data_date"] = doc.value(row, doc.field_index("PROJECT", "last_recalc_date")) or None
    ctx["name"] = overrides.get("name") or ctx["short_name"]
    return ctx


def build(raw: bytes, edits: list, *, project: Optional[dict] = None, project_id: Optional[int] = None,
          source_name: str = "", version: str = "",
          generated_at: Optional[str] = None) -> tuple[dict, bytes]:
    """Apply `edits` to the .xer in `raw`. Returns (payload, the derived file's bytes).

    Every edit is validated before the file is rendered: one refusal aborts the whole
    batch, so a working copy is either every edit or none. The payload carries the
    manifest (the record that travels with the file), the journal, and the diff.
    """
    if not isinstance(edits, list) or not edits:
        raise EditRefused("A working copy needs at least one edit; list them in 'edits'.")
    if len(edits) > 2000:
        raise EditRefused("Too many edits in one working copy; split them into separate copies.")

    doc = XerDoc(raw)
    project = dict(project or {})
    project = _project_context(doc, project_id or project.get("proj_id") or _edit_project(doc, edits), project)
    proj_name = str(project.get("name") or project.get("short_name") or "")

    journal: list[_Entry] = []
    warnings: list[str] = []
    rescheduled: Optional[dict] = None

    # A reschedule reads the file as the other edits leave it, so it runs after them whatever its place in the list.
    reschedule_wanted = sum(1 for e in edits if isinstance(e, dict) and e.get("op") == "reschedule")
    if reschedule_wanted > 1:
        raise EditRefused("A working copy is rescheduled once; list 'reschedule' once.")
    edits = [e for e in edits if not (isinstance(e, dict) and e.get("op") == "reschedule")]

    for n, edit in enumerate(edits, 1):
        if not isinstance(edit, dict):
            raise EditRefused(f"Edit {n}: expected an object with an 'op'.")
        op = edit.get("op")
        where = f"Edit {n} ({op})" if op else f"Edit {n}"
        entry: _Entry = {"n": n, "op": op, "task_id": None, "task_code": None,
                 "detail": "", "cells": []}

        if op in ("set_name", "set_duration", "remove_constraint", "set_note"):
            task = _task_row(doc, edit.get("task_id"), where)
            entry["task_id"] = doc.integer_field("TASK", "task_id", task)
            entry["task_code"] = doc.value(task, doc.field_index("TASK", "task_code"))

            if op == "set_name":
                name = str(edit.get("name") or "").strip()
                if not name:
                    raise EditRefused(f"{where}: the name is empty.")
                if len(name) > 255:
                    raise EditRefused(f"{where}: the name is longer than P6's 255 characters.")
                before = doc.value(task, doc.field_index("TASK", "task_name"))
                if before == name:
                    raise EditRefused(f"{where}: {entry['task_code']} is already called that.")
                entry["cells"].append(doc.set_cell("TASK", task, "task_name", name, f"{where}: the name"))
                entry["detail"] = f"name '{before}' -> '{name}'"

            elif op == "set_duration":
                _check_duration_target(doc, task, entry["task_code"], where)
                days_raw = edit.get("days")
                if days_raw is None or days_raw == "":
                    raise EditRefused(f"{where}: 'days' is required.")
                try:
                    days = float(days_raw)
                except (TypeError, ValueError):
                    raise EditRefused(f"{where}: 'days' must be a number.")
                if days < 0:
                    raise EditRefused(f"{where}: a duration cannot be negative.")
                per_day = _hrs_per_day(doc, task)
                hrs = days * per_day
                status = doc.value(task, doc.field_index("TASK", "status_code"))
                before_remain = doc.value(task, doc.field_index("TASK", "remain_drtn_hr_cnt"))
                entry["cells"].append(doc.set_cell("TASK", task, "remain_drtn_hr_cnt",
                                                  _fmt_hours(hrs), f"{where}: the remaining duration"))
                detail = f"remaining {before_remain or '0'} h -> {_fmt_hours(hrs)} h ({days:g} d at {per_day:g} h/day)"
                if status == "TK_NotStart":
                    before_target = doc.value(task, doc.field_index("TASK", "target_drtn_hr_cnt"))
                    entry["cells"].append(doc.set_cell("TASK", task, "target_drtn_hr_cnt",
                                                      _fmt_hours(hrs), f"{where}: the original duration"))
                    detail += f"; original duration {before_target or '0'} h -> {_fmt_hours(hrs)} h"
                entry["detail"] = detail

            elif op == "remove_constraint":
                types = [doc.value(task, doc.field_index("TASK", "cstr_type")),
                         doc.value(task, doc.field_index("TASK", "cstr_type2"))]
                if not any(t.strip() for t in types):
                    raise EditRefused(f"{where}: {entry['task_code']} carries no constraint.")
                for f in ("cstr_type", "cstr_date", "cstr_type2", "cstr_date2"):
                    if f in doc.table("TASK")["fields"]:
                        entry["cells"].append(doc.set_cell("TASK", task, f, "", f"{where}: the constraint"))
                entry["detail"] = "removed constraint " + " / ".join(t for t in types if t.strip())

            else:  # set_note
                text = str(edit.get("text") or "").strip()
                if not text:
                    raise EditRefused(f"{where}: the note is empty.")
                memo_id = doc.next_id("TASKMEMO", "memo_id")
                entry["cells"].append(doc.add_row("TASKMEMO", {
                    "memo_id": str(memo_id),
                    "task_id": str(entry["task_id"]),
                    "memo_type_id": _memo_type_id(doc, where),
                    "proj_id": doc.value(task, doc.field_index("TASK", "proj_id")),
                    "task_memo": _memo_html(text, version, generated_at),
                }, f"{where}: the note"))
                entry["detail"] = "notebook topic added: " + _short(text)

        elif op in xerprogress.OPS:
            xerprogress.apply(doc, edit, where, entry, warnings, project)

        elif op in ("add_link", "remove_link"):
            pred_id = _int_id(edit.get("pred"), f"{where}: the predecessor")
            succ_id = _int_id(edit.get("succ"), f"{where}: the successor")
            pred = _task_row(doc, pred_id, f"{where}: the predecessor")
            succ = _task_row(doc, succ_id, f"{where}: the successor")
            entry["task_id"] = succ_id
            entry["task_code"] = doc.value(succ, doc.field_index("TASK", "task_code"))
            pred_code = doc.value(pred, doc.field_index("TASK", "task_code"))
            succ_code = entry["task_code"]

            if op == "add_link":
                if pred_id == succ_id:
                    raise EditRefused(f"{where}: an activity cannot be linked to itself.")
                ltype = str(edit.get("type") or "PR_FS").strip().upper()
                if ltype not in LINK_TYPES:
                    raise EditRefused(f"{where}: unknown relationship type '{ltype}'.")
                try:
                    lag_days = float(edit.get("lag_days") or 0.0)
                except (TypeError, ValueError):
                    raise EditRefused(f"{where}: 'lag_days' must be a number.")
                pred_proj = doc.integer_field("TASK", "proj_id", pred)
                succ_proj = doc.integer_field("TASK", "proj_id", succ)
                if pred_proj != succ_proj:
                    raise EditRefused(
                        f"{where}: {pred_code} and {succ_code} are in different projects; "
                        "external relationships are not written here.")
                if _existing_link(doc, succ_id, pred_id):
                    raise EditRefused(
                        f"{where}: {pred_code} already links to {succ_code}; remove that "
                        "relationship first if it should be replaced.")
                if _reaches(doc, succ_id, pred_id):
                    raise EditRefused(
                        f"{where}: {succ_code} already drives {pred_code}, so this relationship "
                        "would close a loop. P6 would reject the file.")
                per_day = _hrs_per_day(doc, succ)
                lag_hrs = lag_days * per_day
                pred_id_field = doc.next_id("TASKPRED", "task_pred_id")
                entry["cells"].append(doc.add_row("TASKPRED", {
                    "task_pred_id": str(pred_id_field),
                    "task_id": str(succ_id),
                    "pred_task_id": str(pred_id),
                    "proj_id": str(succ_proj),
                    "pred_proj_id": str(pred_proj),
                    "pred_type": ltype,
                    "lag_hr_cnt": _fmt_hours(lag_hrs),
                }, f"{where}: the relationship"))
                entry["detail"] = (f"{pred_code} -> {succ_code} {ltype}"
                                   + (f" with a {lag_days:+g} day lag" if lag_days else ""))

            else:  # remove_link
                row = _existing_link(doc, succ_id, pred_id)
                if row is None:
                    raise EditRefused(f"{where}: {pred_code} does not link to {succ_code}.")
                doc.delete_row(row)
                entry["cells"].append({"table": "TASKPRED", "field": "(row)",
                                       "before": f"{pred_code} -> {succ_code}", "after": None})
                entry["detail"] = f"removed {pred_code} -> {succ_code}"

        else:
            raise EditRefused(f"{where}: unknown operation '{op}'.")

        journal.append(entry)

    if reschedule_wanted:
        rescheduled = _reschedule(doc, project, journal, version)
        warnings.extend(rescheduled["warnings"])

    records = doc._records()
    derived = b"\n".join(text for kind, text, _i in records if kind != "-")

    # What changed, in source-file terms: a replaced line, an inserted row, a deleted row.
    # (The diff text below counts both sides of a replacement, as a diff does.)
    n_replaced = len(doc._replaced)
    n_inserted = sum(len(v) for v in doc._insert_after.values())
    n_deleted = len(doc._deleted)
    n_changed = n_replaced + n_inserted + n_deleted
    diff_text, truncated = _unified(records)

    # The promise, checked rather than asserted: a line is rewritten only when an edit
    # named one of its cells, and every other line is the source's own bytes.
    if len(doc._replaced) + len(doc._deleted) != sum(1 for k, _t, _i in records if k == "-"):
        raise EditRefused(
            "Internal check failed: the working copy would change a line no edit names. "
            "No file was produced.")
    if sum(1 for k, _t, _i in records if k == " ") != len(doc.lines) - len(doc._replaced) - len(doc._deleted):
        raise EditRefused(
            "Internal check failed: the working copy lost a line no edit names. "
            "No file was produced.")

    warnings.extend(_warnings(doc, journal))
    if rescheduled is not None:
        rt = _round_trip(derived, project.get("proj_id"))
        if rt["differing"]:
            raise EditRefused(
                f"The rescheduled copy did not read back as XERlock's own dates ({rt['differing']} differences in "
                f"{rt['compared']} activities), so no file was produced. This is a bug in the writer, not in your file.")
        rescheduled["round_trip"] = rt

    when = generated_at or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    result_name = _default_name(source_name)
    manifest: dict[str, Any] = {
        "schema": "xerlock.workingcopy/1",
        "generated_by": {"app": "XERlock", "version": version, "url": "https://schedule.joao.date"},
        "generated_at": when,
        "source": {
            "filename": source_name,
            "sha256": _sha256(raw),
            "size_bytes": len(raw),
            "format": "xer",
            "encoding": doc.encoding,
            "project": {"proj_id": project.get("proj_id"), "name": proj_name,
                        "short_name": project.get("short_name"),
                        "data_date": project.get("data_date")},
        },
        "result": {
            "filename": result_name,
            "sha256": _sha256(derived),
            "size_bytes": len(derived),
        },
        "edits": journal,
        "diff": {"lines_replaced": n_replaced, "lines_added": n_inserted,
                 "lines_removed": n_deleted, "lines_changed": n_changed,
                 "truncated": truncated, "text": diff_text},
        "verification": {
            "method": "Every line of the working copy is the source's own line, byte for "
                      "byte, except the lines listed in the diff; the two SHA-256 hashes "
                      "identify each file.",
            "unchanged_line_share": round(1 - (n_replaced + n_deleted) / max(1, len(doc.lines)), 6),
        },
        "notes": _notes(rescheduled),
        "warnings": warnings,
    }
    if rescheduled is not None:
        manifest["rescheduled"] = _manifest_block(rescheduled, version)
    payload = {
        "schema": "xerlock.workingcopy/1",
        "manifest": manifest,
        "journal": journal,
        "summary": {
            "edits": len(journal),
            "activities": len({e["task_id"] for e in journal if e["task_id"] is not None}),
            "cells_changed": sum(len(e["cells"]) for e in journal),
            "lines_added": n_inserted,
            "lines_removed": n_deleted,
            "lines_replaced": n_replaced,
            "source_sha256": manifest["source"]["sha256"],
            "result_sha256": manifest["result"]["sha256"],
        },
        "diff": manifest["diff"],
        "warnings": warnings,
        "xer_base64": base64.b64encode(derived).decode("ascii"),
    }
    return payload, derived


# ── Rescheduled copy ─────────────────────────────────────────────────────────


def _notes(rescheduled: Optional[dict]) -> list:
    if rescheduled is None:
        return [
            "Dates are the source's. P6 recalculates when the file is opened with "
            "scheduling or on F9; this working copy changes data, not the schedule.",
            "Nothing about the source file changed: this is a derived file, and the "
            "source's hash above identifies the file it came from.",
        ]
    return [
        "Dates, float and longest-path flags in this copy were recalculated by XERlock, not by Primavera P6. "
        "P6 will recalculate them itself on F9; the two should agree, and if they do not, P6's are the ones to rely on.",
        "Nothing about the source file changed: this is a derived file, and the source's hash above identifies the file it came from.",
    ]


def _manifest_block(r: dict, version: str) -> dict:
    return {
        "engine_version": version,
        "statement": "Dates were recalculated by XERlock, not by Primavera P6. Reimport this file into XERlock to "
                     "see them read back as exactly the engine's own; open it in P6 and press F9 to check them against P6's.",
        "options": r["options"],
        "activities_changed": r["activities_changed"],
        "stored_dates_that_differed": r["stored_dates_that_differed"],
        "wbs_summaries_written": r["wbs_summaries"],
        "warnings": r["warnings"],
        "refusals": r["not_written"],
        "round_trip": r["round_trip"],
    }


def _plan_from(doc: "XerDoc", project: dict, version: str) -> dict:
    """The engine's plan for this file: the file is parsed as the page parses it, the recalculation run,
    and what a copy would write laid out per activity. Refusals are raised here, before a line is touched."""
    from backend import rescheduled
    from backend.scenario import NotSupported
    from backend.schedule import parse_schedule

    # Where the engine's `float_path_data` looks too: the numbers may sit on the activities or on the relationships.
    for table, where in (("TASK", "activities"), ("TASKPRED", "relationships")):
        if doc.has(table) and "float_path" in doc.table(table)["fields"]:
            i = doc.field_index(table, "float_path")
            if any(doc.value(r, i).strip() for r in doc.table(table)["row_list"]):
                raise EditRefused(
                    f"This file has float path numbers stored on its {where} (multiple float path calculation). "
                    "A rescheduled copy would have to carry them, and XERlock cannot write them, so it is not written.")
    fd, path = tempfile.mkstemp(suffix=".xer")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(doc.render())      # the file as the edits before this one leave it
        schedule = parse_schedule(path, project.get("proj_id"))
    except ValueError as e:
        raise EditRefused(f"The file could not be read to reschedule it: {e}")
    finally:
        os.unlink(path)
    opts = schedule["project"].get("schedule_options") or {}
    if opts.get("use_expected_finish") and any(a.get("expect_end") for a in schedule["activities"]
                                                if a.get("status") != "TK_Complete"):
        raise EditRefused(
            "This file schedules with expected finish dates. P6 then rewrites remaining durations to meet them, "
            "which XERlock does not, so a rescheduled copy would disagree with the file's own durations. "
            "Not written.")
    if not schedule["project"].get("data_date"):
        raise EditRefused("The project has no data date (PROJECT.last_recalc_date), so nothing can be rescheduled.")
    try:
        plan = rescheduled.plan(schedule, version)
    except NotSupported as e:
        raise EditRefused(f"This file cannot be rescheduled: {e}")
    return plan


def _reschedule(doc: "XerDoc", project: dict, journal: list, version: str) -> dict:
    """Write the plan into the file's own rows, one cell at a time, only where the value differs, and
    journal each activity. Returns what the manifest records."""
    plan = _plan_from(doc, project, version)
    fields = doc.table("TASK")["fields"]
    code_i = doc.field_index("TASK", "task_code")
    n = len(journal)      # the journal goes on from the edits that came before

    def write(task_id: int, cells: dict, label: str) -> bool:
        rows = doc.rows_where("TASK", "task_id", task_id)
        if len(rows) != 1:
            return False
        row = rows[0]
        done = []
        for field, value in cells.items():
            if field not in fields:
                continue
            if doc.value(row, fields.index(field)) == value:
                continue
            done.append(doc.set_cell("TASK", row, field, value, f"{label}: {field}"))
        if not done:
            return False
        nonlocal n
        n += 1
        shown = ", ".join(f"{c['field']} {c['before'] or '(empty)'} -> {c['after'] or '(empty)'}"
                          for c in done if c["field"] in ("early_start_date", "early_end_date", "total_float_hr_cnt"))
        journal.append({"n": n, "op": "reschedule", "task_id": task_id, "task_code": doc.value(row, code_i),
                        "detail": shown or f"{len(done)} cells", "cells": done})
        return True

    changed = sum(1 for tid, cells in plan["tasks"].items() if write(tid, cells, f"activity {tid}"))
    wbs_written = sum(1 for tid, cells in plan["wbs"].items() if write(tid, cells, f"WBS summary {tid}"))
    if doc.has("PROJECT") and plan["scd_end_date"] and "scd_end_date" in doc.table("PROJECT")["fields"]:
        pid = project.get("proj_id")
        prow = next((r for r in doc.table("PROJECT")["row_list"]
                     if pid is None or doc.integer_field("PROJECT", "proj_id", r) == pid), None)
        if prow is not None and doc.value(prow, doc.field_index("PROJECT", "scd_end_date")) != plan["scd_end_date"]:
            cell = doc.set_cell("PROJECT", prow, "scd_end_date", plan["scd_end_date"], "the project finish")
            n += 1
            journal.append({"n": n, "op": "reschedule", "task_id": None, "task_code": None,
                            "detail": f"project finish {cell['before'] or '(empty)'} -> {cell['after']}", "cells": [cell]})
    return {**plan, "activities_changed": changed, "wbs_summaries": wbs_written}


def _round_trip(derived: bytes, project_id) -> dict:
    """Read the copy back the way the page reads any file: it must reproduce its own dates exactly."""
    from backend.schedule import parse_schedule
    fd, path = tempfile.mkstemp(suffix=".xer")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(derived)
        rec = parse_schedule(path, project_id)["project"].get("recalculation") or {}
    finally:
        os.unlink(path)
    if not rec.get("supported"):
        return {"compared": 0, "differing": 1}
    return {"compared": rec.get("compared", 0), "differing": rec.get("differing", 0)}


# ── helpers ──────────────────────────────────────────────────────────────────


def _short(text: str, limit: int = 80) -> str:
    one = " ".join(text.split())
    return one if len(one) <= limit else one[: limit - 1] + "…"


def _int_id(value, what: str) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        raise EditRefused(f"{what} must be an activity id (the P6 task_id).")


def _task_row(doc: XerDoc, task_id, where: str) -> _Row:
    tid = _int_id(task_id, f"{where}: the activity")
    rows = doc.rows_where("TASK", "task_id", tid)
    if not rows:
        raise EditRefused(f"{where}: activity {tid} is not in this file.")
    return rows[0]


def _check_duration_target(doc: XerDoc, task: _Row, code: str | None, where: str) -> None:
    ttype = doc.value(task, doc.field_index("TASK", "task_type"))
    status = doc.value(task, doc.field_index("TASK", "status_code"))
    if ttype in NO_DURATION:
        raise EditRefused(f"{where}: {code} is a milestone; it has no duration.")
    if status == "TK_Complete":
        raise EditRefused(f"{where}: {code} is complete; it has no remaining duration.")


def _hrs_per_day(doc: XerDoc, task: _Row) -> float:
    """The activity calendar's hours per day, from the file's CALENDAR rows."""
    clndr = doc.integer_field("TASK", "clndr_id", task)
    if clndr is not None and doc.has("CALENDAR"):
        rows = doc.rows_where("CALENDAR", "clndr_id", clndr)
        if rows:
            raw = doc.value(rows[0], doc.field_index("CALENDAR", "day_hr_cnt")).strip()
            try:
                hours = float(raw)
                if hours > 0:
                    return hours
            except ValueError:
                pass
    return 8.0


def _memo_type_id(doc: XerDoc, where: str) -> str:
    """The notebook topic type to file a comment under: the one P6 uses for task
    notebook entries. Prefers 'General' when the export carries several."""
    rows = doc.table("MEMOTYPE")["row_list"]
    usable = []
    for r in rows:
        if doc.value(r, doc.field_index("MEMOTYPE", "task_flag")).strip().upper() not in ("Y", ""):
            continue
        mid = doc.integer_field("MEMOTYPE", "memo_type_id", r)
        if mid is None:
            continue
        name = doc.value(r, doc.field_index("MEMOTYPE", "memo_type"))
        usable.append((mid, name))
    if not usable:
        raise EditRefused(f"{where}: this export has no task notebook type to file a note under.")
    for mid, name in usable:
        if name.strip().lower() == "general":
            return str(mid)
    return str(usable[0][0])


def _memo_html(text: str, version: str, generated_at: Optional[str]) -> str:
    when = (generated_at or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))[:10]
    mark = escape(f"XERlock working copy {version}".strip()) + f", {when}: "
    body = "<br>".join(escape(line) for line in text.split("\n"))
    return _MEMO_HEAD + "<p>" + mark + body + "</p>" + _MEMO_TAIL


def _existing_link(doc: XerDoc, succ_id: int, pred_id: int) -> Optional[_Row]:
    if not doc.has("TASKPRED"):
        return None
    si = doc.field_index("TASKPRED", "task_id")
    pi = doc.field_index("TASKPRED", "pred_task_id")
    for r in doc.table("TASKPRED")["row_list"]:
        if r["line"] in doc._deleted:
            continue
        if doc.value(r, si).strip() == str(succ_id) and doc.value(r, pi).strip() == str(pred_id):
            return r
    return None


def _reaches(doc: XerDoc, start: int, target: int) -> bool:
    """Whether `target` is reachable from `start` following existing relationships
    (pred -> succ), ignoring rows already deleted in this batch."""
    if not doc.has("TASKPRED"):
        return False
    si = doc.field_index("TASKPRED", "task_id")
    pi = doc.field_index("TASKPRED", "pred_task_id")
    adj: "dict[int, set[int]]" = {}
    for r in doc.table("TASKPRED")["row_list"]:
        if r["line"] in doc._deleted:
            continue
        try:
            succ = int(doc.value(r, si).strip())
            pred = int(doc.value(r, pi).strip())
        except ValueError:
            continue
        adj.setdefault(pred, set()).add(succ)
    seen, stack = set(), [start]
    while stack:
        n = stack.pop()
        if n == target:
            return True
        if n in seen:
            continue
        seen.add(n)
        stack.extend(adj.get(n, ()))
    return False


def _warnings(doc: XerDoc, journal: list[_Entry]) -> list:
    out = []
    dates = {"remain_drtn_hr_cnt", "target_drtn_hr_cnt", "cstr_type", "cstr_date",
             "cstr_type2", "cstr_date2"}
    if any(c["field"] in dates for e in journal for c in e["cells"]):
        out.append(
            "This working copy changes durations or constraints without rescheduling: the "
            "early and late dates in the file are still the source's. Open it in P6 and "
            "schedule (F9) before reading them.")
        out.append(
            "Until it is rescheduled, XERlock's own recalculation will report this file as "
            "not reproducing its stored dates. That is the edit showing, not a fault.")
    if any(c["table"] == "TASKPRED" for e in journal for c in e["cells"]):
        out.append(
            "Relationships were added or removed. P6 recalculates the network on open; the "
            "stored dates and floats in this file describe the source's logic.")
    return out
