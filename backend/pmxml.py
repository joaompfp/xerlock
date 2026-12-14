"""
Primavera P6 XML (PMXML, root element APIBusinessObjects): P6's other export format,
the only one some clients send.

The XML carries the same data as a .xer, element by element (Project, WBS, Activity,
Relationship, Calendar, activity codes, resources), with readable enumerations
("Finish to Start", "Task Dependent") and dates in ISO form. This module maps it onto
the tables a .xer has (TASK, TASKPRED, PROJWBS, PROJECT, SCHEDOPTIONS, CALENDAR, ...),
in .xer vocabulary, and hands them to xer.read_tables: one set of rules for both
formats, the recalculation and the Critical Path Test included. The raw-table
inspector shows the XML's own elements, field by field, not the mapped tables.

Embedded baselines (BaselineProject elements) are read as projects of the file, so
they can be opened or compared like any other project.

Standard library only, so it runs in the browser build too.
"""

from typing import Optional

# _fields and _local are the library's private helpers, reused to show the file's own elements; they become public
# there when a second caller needs them.
from opencpm.pmxml import _fields, _local, is_pmxml, read_tables as read_xml_tables  # noqa: F401
from backend import analysis
from backend.model import Intermediate, RawTable
from backend.xer import RAW_TABLE_ROW_CAP, read_tables

def _table(rows: list) -> RawTable:
    """Records as a raw table: fields in order of first appearance, rows aligned, capped."""
    fields = []
    seen = set()
    for r in rows:
        for k in r:
            if k not in seen:
                seen.add(k)
                fields.append(k)
    shown = rows[:RAW_TABLE_ROW_CAP]
    return {
        "fields": fields,
        "rows": [[str(r.get(k, "")) for k in fields] for r in shown],
        "row_count": len(rows),
        "truncated": len(rows) > RAW_TABLE_ROW_CAP,
    }


def _shown_tables(root) -> dict[str, RawTable]:
    """The file's own elements as tables, one per element type, simple fields verbatim:
    what the inspector shows, so a reader can check the mapping against the file."""
    by_type: dict = {}

    def walk(el, depth):
        for c in el:
            name = _local(c.tag)
            if len(c) and any(len(g) == 0 for g in c):
                by_type.setdefault(name, []).append(_fields(c))
            if depth < 3:
                walk(c, depth + 1)

    walk(root, 0)
    return {name: _table(rows) for name, rows in by_type.items() if any(rows)}


def read_pmxml(source, project_id: Optional[int] = None) -> Intermediate:
    """A P6 XML file (path or bytes) into the neutral intermediate (see xer.read_tables). The mapping from the
    XML's elements to the .xer's tables is openCPM's (opencpm.pmxml); this adds what the page shows."""
    read = read_xml_tables(source)
    t = read.tables
    tables = {name: _table(rows) for name, rows in t.items() if rows}
    # Read in full, not capped: the cap only bounds what the inspector is sent.
    for name, rows in t.items():
        if rows:
            tables[name]["rows"] = [[str(r.get(k, "")) for k in tables[name]["fields"]] for r in rows]
    return read_tables(tables, read.calendars, project_id, shown_tables=_shown_tables(read.root),
                       ermhdr={}, source_format="pmxml", trailing_warnings=read.warnings)


def parse_pmxml(source, project_id: Optional[int] = None) -> dict:
    """A P6 XML file into the schedule structure the API serves."""
    return analysis.build(read_pmxml(source, project_id))
