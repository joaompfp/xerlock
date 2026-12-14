"""
The native document over the API (XERlock#139 section 2): a file in as openCPM's document,
the document edited by logged operations, the document out as a .xer with what it lost.

All the rules are openCPM's (opencpm.model, store, ops, translate); this module only reads
the bytes the readers of this app already know how to decode and shapes the answers.
"""

import copy
from typing import Optional

from opencpm import ops, store, translate
from opencpm.ops import OpError

from backend.xerdoc import _is_utf8


def _text(raw: bytes) -> str:
    """The file's text under the encoding the writer already detects (UTF-8, else the CP1252 P6 exports in)."""
    return raw.decode("utf-8" if _is_utf8(raw) else "cp1252")


def document_of(raw: bytes, project_id: Optional[int] = None, filename: str = "") -> dict:
    """{"document": canonical JSON text, "loss": ...} for a .xer."""
    try:
        doc = translate.from_xer(_text(raw), None if project_id is None else str(project_id))
    except ValueError as e:
        raise OpError(str(e)) from None
    return {"document": store.dumps(doc), "loss": {"dropped_tables": doc.dropped, "notes": []},
            "activities": len(doc.activities), "relationships": len(doc.relationships)}


def apply_ops(document: str, operations: list) -> dict:
    """The document with the operations applied in order, all or none: the first refusal is
    named with its position and nothing is returned changed."""
    try:
        doc = store.loads(document)
    except ValueError as e:
        raise OpError(str(e)) from None
    work = copy.deepcopy(doc)
    for i, op in enumerate(operations):
        try:
            ops.apply(work, op)
        except OpError as e:
            raise OpError(f"operation {i + 1}: {e}") from None
    return {"document": store.dumps(work), "applied": work.log[len(doc.log):]}


def xer_of(document: str) -> dict:
    """{"xer": text, "loss": {...}} for a stored document."""
    try:
        doc = store.loads(document)
    except ValueError as e:
        raise OpError(str(e)) from None
    text, loss = translate.to_xer(doc)
    return {"xer": text, "loss": {"dropped_tables": loss.dropped_tables, "notes": loss.notes}}
