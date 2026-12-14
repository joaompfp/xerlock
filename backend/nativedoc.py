"""
The native document over the API (XERlock#139 section 2): a file in as openCPM's document,
the document edited by logged operations, the document out as a .xer with what it lost.

All the rules are openCPM's (opencpm.model, store, ops, translate); this module only reads
the bytes the readers of this app already know how to decode and shapes the answers.
"""

import copy
from typing import Optional

from opencpm import model, ops, p6, store, translate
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


# ── The in-browser view of a document (no server involved) ───────────────────

CALC_BASIS = ("Dates are the ones XERlock's engine calculates from the document's logic, constraints and data date; "
              "its float rules are not verified against a P6 export.")


def _calc(doc: model.Document) -> dict:
    """The engine's dates for the document: per activity uuid {es, ef}, or the named reason there are none."""
    proj = doc.projection()
    if proj.options.data_date is None:
        return {"ok": False, "reason": "the project has no data date (PROJECT.last_recalc_date)", "dates": {}}
    reason = p6.refusal_reason(proj.tasks, proj.links, proj.options)
    if reason:
        return {"ok": False, "reason": reason, "dates": {}}
    try:
        dates = p6.schedule(proj.tasks, proj.links, proj.calendars, proj.default_calendar, proj.options)
    except p6.LogicLoop as e:
        return {"ok": False, "reason": str(e), "dates": {}}
    by = proj.by_uuid(dates)
    finish = max((d.ef for d in by.values() if d.ef is not None), default=None)
    return {"ok": True, "reason": None, "finish": finish.isoformat(sep=" ", timespec="minutes") if finish else None,
            "dates": {u: {"es": d.es.isoformat(sep=" ", timespec="minutes") if d.es else None,
                          "ef": d.ef.isoformat(sep=" ", timespec="minutes") if d.ef else None} for u, d in by.items()}}


def summary(doc: model.Document) -> dict:
    """What a person sees of the document: its activities and relationships by code, the engine's
    dates under their basis, the operations applied and what the document does not hold."""
    calc = _calc(doc)
    code = {a.id: a.code for a in doc.activities}
    rows = []
    for a in doc.activities:
        d = calc["dates"].get(a.id, {})
        rows.append({"id": a.id, "code": a.code, "name": a.name, "type": a.fields.get("task_type", ""),
                     "status": a.fields.get("status_code", ""), "hrs": a.fields.get("remain_drtn_hr_cnt", ""),
                     "created_here": a.source.format == "native", "es": d.get("es"), "ef": d.get("ef")})
    return {
        "project": {"id": doc.project.id, "name": doc.project.name},
        "activities": rows,
        "relationships": [{"id": r.id, "pred": r.pred, "succ": r.succ, "pred_code": code.get(r.pred, ""),
                           "succ_code": code.get(r.succ, ""), "type": r.type, "lag_hrs": r.lag_hrs}
                          for r in doc.relationships],
        "log": doc.log, "dropped": doc.dropped,
        "calc": {"ok": calc["ok"], "reason": calc["reason"], "finish": calc.get("finish"), "basis": CALC_BASIS},
    }


def run(req: dict, raw: Optional[bytes] = None) -> dict:
    """One request of the Document view: open (a file's bytes), view (a stored document), apply (operations
    to a stored document) or xer (write the document as a .xer). Every answer carries the document text
    and its summary, except xer, which carries the text and the loss."""
    kind = req.get("op")
    try:
        if kind == "open":
            if raw is None:
                raise OpError("no file to open")
            text = document_of(raw, req.get("project"))["document"]
        elif kind in ("view", "apply", "xer"):
            text = req.get("document") or ""
            if kind == "apply":
                text = apply_ops(text, req.get("operations") or [])["document"]
            elif kind == "xer":
                return xer_of(text)
        else:
            raise OpError(f"unknown request {kind!r}")
        doc = store.loads(text)
    except ValueError as e:
        raise OpError(str(e)) from None
    return {"document": text, "summary": summary(doc)}
