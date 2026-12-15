"""
The native document over the API (XERlock#139 section 2): a file in as openCPM's document,
the document edited by logged operations, the document out as a .xer with what it lost.

All the rules are openCPM's (opencpm.model, store, ops, translate); this module only reads
the bytes the readers of this app already know how to decode and shapes the answers.
"""

import copy
from typing import Optional

from opencpm import lineage, library, model, ops, p6, store, translate, translate_csv, translate_mspdi, translate_mspdi_in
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


def _load(text: str) -> model.Document:
    try:
        return store.loads(text)
    except ValueError as e:
        raise OpError(str(e)) from None


def csv_open(activities: str, relationships: str, data_date: str, hours_per_day: float = 8.0, name: str = "CSV import") -> dict:
    """Two CSV tables as a document: the data date and the working day are the caller's, since two tables carry neither."""
    try:
        doc = translate_csv.from_csv(activities, relationships, data_date, float(hours_per_day), name or "CSV import")
    except (TypeError, ValueError) as e:
        raise OpError(str(e)) from None
    return {"document": store.dumps(doc)}


def mspdi_open(xml: str, data_date: Optional[str] = None) -> dict:
    """An MS Project XML file as a document, with what the document is not (its Loss). The data date is the file's
    status date; a file without one needs the caller's."""
    doc, loss = translate_mspdi_in.from_mspdi(xml, data_date or None)
    return {"document": store.dumps(doc), "loss": {"dropped_tables": loss.dropped_tables, "notes": loss.notes}}


def csv_of(document: str, hours_per_day: float = 8.0) -> dict:
    a, r, loss = translate_csv.to_csv(_load(document), float(hours_per_day))
    return {"activities": a, "relationships": r, "loss": {"dropped_tables": loss.dropped_tables, "notes": loss.notes}}


def mspdi_of(document: str) -> dict:
    """The document as MSPDI, the XML Microsoft Project opens, with what that file does not claim."""
    xml, loss = translate_mspdi.to_mspdi(_load(document))
    return {"mspdi": xml, "loss": {"dropped_tables": loss.dropped_tables, "notes": loss.notes}}


def library_of(document: str, library_id: str, version: int, names: Optional[list] = None) -> dict:
    """The document's calendars (or the named ones) as a library, to adopt elsewhere with the `adopt_library` operation."""
    return {"library": library.publish(_load(document), library_id, version, names)}


def _label(doc: model.Document, kind: str, uid: str) -> str:
    o = next((o for o in getattr(doc, kind) if o.id == uid), None)
    if o is None:
        return uid
    if kind == "relationships":
        code = {a.id: a.code for a in doc.activities}
        return f"{code.get(o.pred, '?')} -> {code.get(o.succ, '?')}"
    return getattr(o, "code", "") or getattr(o, "name", "") or uid


def diff_of(base: str, current: str) -> dict:
    """What changed between two states of one document, by identity, in the codes people read."""
    a, b = _load(base), _load(current)
    d = lineage.diff(a, b)
    out = {}
    for kind in lineage.KINDS:
        out[kind] = {
            "added": [{"id": u, "label": _label(b, kind, u)} for u in d.added[kind]],
            "removed": [{"id": u, "label": _label(a, kind, u)} for u in d.removed[kind]],
            "changed": [{"id": u, "label": _label(b, kind, u), "fields": [{"field": k, "was": v[0], "now": v[1]} for k, v in f.items()]}
                        for u, f in d.changed[kind].items()],
        }
    return {"diff": out, "settings": [{"field": k, "was": v[0], "now": v[1]} for k, v in d.settings.items()],
            "project": [{"field": k, "was": v[0], "now": v[1]} for k, v in d.project.items()], "empty": not d}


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
                     "created_here": a.source.format == "native", "es": d.get("es"), "ef": d.get("ef"),
                     "actual_start": a.fields.get("act_start_date", ""), "actual_finish": a.fields.get("act_end_date", ""),
                     "constraint": " ".join(x for x in (a.fields.get("cstr_type", ""), a.fields.get("cstr_date", "")) if x)})
    return {
        "project": {"id": doc.project.id, "name": doc.project.name},
        "activities": rows,
        "relationships": [{"id": r.id, "pred": r.pred, "succ": r.succ, "pred_code": code.get(r.pred, ""),
                           "succ_code": code.get(r.succ, ""), "type": r.type, "lag_hrs": r.lag_hrs}
                          for r in doc.relationships],
        "log": doc.log, "dropped": doc.dropped, "libraries": doc.libraries,
        "data_date": doc.project.fields.get("last_recalc_date", ""),
        "calendars": [{"id": c.id, "name": c.name, "default": c.default, "exceptions": len(c.exceptions)} for c in doc.calendars],
        "wbs": [{"id": w.id, "code": w.code, "name": w.name} for w in doc.wbs],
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
        elif kind == "csv_open":
            text = csv_open(req.get("activities") or "", req.get("relationships") or "", req.get("data_date") or "",
                            req.get("hours_per_day") or 8.0, req.get("name") or "CSV import")["document"]
        elif kind == "mspdi_open":
            opened = mspdi_open(req.get("xml") or "", req.get("data_date") or None)
            doc = store.loads(opened["document"])
            return {"document": opened["document"], "summary": summary(doc), "loss": opened["loss"]}
        elif kind == "csv":
            return csv_of(req.get("document") or "", req.get("hours_per_day") or 8.0)
        elif kind == "mspdi":
            return mspdi_of(req.get("document") or "")
        elif kind == "diff":
            return diff_of(req.get("base") or "", req.get("document") or "")
        elif kind == "library":
            return library_of(req.get("document") or "", req.get("library_id") or "", req.get("version") or 0, req.get("names"))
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
