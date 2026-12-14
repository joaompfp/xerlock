"""
The .xer as an editable document: its lines kept as the bytes they arrived as, with a cell-level edit API.

This is the part of the working-copy writer (backend/xerwrite.py) that knows the file's layout and nothing about
which edits to make: encoding, line endings, tables and their rows, rewriting one cell, adding a row, and rendering the
file back with every untouched byte identical to the source. Kept apart so the edits (xerwrite) and the document they
act on have one reason each to change.

Pure Python with no web framework: it runs behind the API and in the browser under Pyodide.
"""

from typing import Any, Optional, TypedDict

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
    # Where an added row's line sits among the lines inserted after its table's last row: (anchor line, position).
    slot: tuple[int, int]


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
        # Activity codes inserted in this batch, by the id the new row took, so a later edit can name them.
        self.inserted: "dict[str, int]" = {}
        self._replaced: "dict[int, bytes]" = {}
        self._deleted: "set[int]" = set()
        # A removed added row leaves None in its place, so the slots of the rows after it stay valid.
        self._insert_after: "dict[int, list[bytes | None]]" = {}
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

    def value(self, row: _Row, i: int) -> str:
        """A cell as text, decoded in the file's own encoding (P6 exports are mostly CP1252, not UTF-8)."""
        vals = row["values"]
        return vals[i].decode(self.encoding, "replace") if i < len(vals) else ""

    def live_rows(self, table: str) -> list:
        """The table's rows as the batch stands: those an earlier edit deleted are gone, those it added are there."""
        return [r for r in self.table(table)["row_list"] if r["line"] not in self._deleted]

    def rows_where(self, table: str, field: str, value) -> list:
        i = self.field_index(table, field)
        want = str(value)
        return [r for r in self.live_rows(table) if self.value(r, i) == want]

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
        text = b"%R\t" + b"\t".join(vals) + (b"\r" if row["cr"] else b"")
        if row["line"] is None:
            # A row added in this batch has no source line to replace; its own inserted line is rewritten.
            if "slot" not in row:
                raise EditRefused(f"{what}: that row was added in this same batch and cannot be edited after it.")
            anchor, position = row["slot"]
            self._insert_after[anchor][position] = text
        else:
            self._replaced[row["line"]] = text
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
        added: _Row = {"line": None, "values": vals, "cr": cr, "added": True,
                       "slot": (anchor, len(self._insert_after[anchor]) - 1)}
        t["row_list"].append(added)
        return {"table": table, "field": "(new row)", "before": None,
                "after": " | ".join(f"{k}={v}" for k, v in values.items() if v != "")}

    def delete_row(self, row: _Row) -> None:
        line = row["line"]
        if row.get("added"):
            # A row this batch added is taken back: its line is never written, and later edits no longer see it.
            anchor, position = row["slot"]
            self._insert_after[anchor][position] = None
            for name, t in self.tables.items():
                if any(r is row for r in t["row_list"]):
                    t["row_list"][:] = [r for r in t["row_list"] if r is not row]
                    if name == "TASK":
                        # The activity is gone: a code that named it must not resolve to whatever takes its id next.
                        gone = self.integer_field("TASK", "task_id", row)
                        self.inserted = {code: tid for code, tid in self.inserted.items() if tid != gone}
            return
        if line is None:
            raise EditRefused("A row without a source line cannot be deleted.")
        # An earlier edit in this batch may have rewritten a cell of the row; it is deleted as the source had it.
        self._replaced.pop(line, None)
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
                if extra is not None:
                    out.append(("+", extra, None))
        return out

    def render(self) -> bytes:
        return b"\n".join(self._render_lines())

    def _render_lines(self) -> list[bytes]:
        # The '-' side of a replacement is the source line, which the copy does not keep.
        return [text for kind, text, _i in self._records() if kind != "-"]


def _int_id(value, what: str) -> int:
    """An activity id (the P6 task_id). Never a code: a code is a different thing and has its own key, so a code that
    looks like a number cannot be taken for an id."""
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


def _cal_hrs_per_day(doc: XerDoc, clndr: Optional[int]) -> float:
    """A calendar's hours per day, from the file's CALENDAR rows (8 when it states none)."""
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


def _hrs_per_day(doc: XerDoc, task: _Row) -> float:
    """The activity calendar's hours per day, from the file's CALENDAR rows."""
    return _cal_hrs_per_day(doc, doc.integer_field("TASK", "clndr_id", task))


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


def _endpoint(doc: XerDoc, edit: dict, key: str, what: str) -> int:
    """One end of a relationship: `key` is an activity id; `key`_code names an activity inserted earlier in this batch
    by its code. An id and a code are different keys, so the one can never be read as the other."""
    code = edit.get(f"{key}_code")
    if code is not None:
        if edit.get(key) is not None:
            raise EditRefused(f"{what}: give '{key}' or '{key}_code', not both.")
        if code not in doc.inserted:
            raise EditRefused(f"{what}: no activity coded {code!r} has been inserted before this edit in this batch.")
        return doc.inserted[code]
    return _int_id(edit.get(key), what)
