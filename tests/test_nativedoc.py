"""The native document over the API."""

import json
from pathlib import Path

from fastapi.testclient import TestClient

from backend.main import app
from tests.conftest import SAMPLE_XER

client = TestClient(app)


def upload():
    with open(SAMPLE_XER, "rb") as f:
        r = client.post("/api/document", files={"file": ("a.xer", f)})
    assert r.status_code == 200, r.text
    return r.json()


def test_a_file_becomes_a_canonical_document():
    out = upload()
    d = json.loads(out["document"])
    assert d["schema_version"] == 2 and len(d["activities"]) == out["activities"] > 0
    assert d["activities"][0]["source"]["key"] and d["activities"][0]["id"] != d["activities"][0]["source"]["key"]


def test_operations_apply_whole_and_the_document_writes_back_as_xer():
    doc = upload()["document"]
    d = json.loads(doc)
    a, b = d["activities"][0]["id"], d["activities"][1]["id"]
    ops = [{"op": "add_activity", "code": "NEW1", "name": "Inserted", "duration_hrs": 24},
           {"op": "set", "activity": a, "field": "task_name", "value": "Renamed here"}]
    r = client.post("/api/document/ops", json={"document": doc, "operations": ops})
    assert r.status_code == 200 and len(r.json()["applied"]) == 2
    x = client.post("/api/document/xer", json={"document": r.json()["document"]})
    assert x.status_code == 200
    assert "Renamed here" in x.json()["xer"] and "NEW1" in x.json()["xer"]
    assert any("created here" in n for n in x.json()["loss"]["notes"])


def test_a_refusal_names_the_operation_and_changes_nothing():
    doc = upload()["document"]
    ops = [{"op": "add_activity", "code": "OK1", "duration_hrs": 8}, {"op": "set", "activity": "zz", "field": "task_name", "value": "x"}]
    r = client.post("/api/document/ops", json={"document": doc, "operations": ops})
    assert r.status_code == 422 and "operation 2" in r.json()["detail"] and "no such activity" in r.json()["detail"]


def test_what_is_not_a_document_or_a_xer_is_refused():
    assert client.post("/api/document/xer", json={"document": "{}"}).status_code == 422
    assert client.post("/api/document", files={"file": ("a.txt", b"x")}).status_code == 400


def test_the_view_run_opens_edits_and_writes_with_the_basis_stated():
    from backend import nativedoc
    raw = SAMPLE_XER.read_bytes()
    opened = nativedoc.run({"op": "open"}, raw)
    s = opened["summary"]
    assert s["calc"]["ok"] and s["calc"]["basis"] and s["activities"][0]["es"]
    first, last = s["activities"][0], s["activities"][-1]
    out = nativedoc.run({"op": "apply", "document": opened["document"], "operations": [
        {"op": "add_activity", "code": "NEW1", "name": "Inserted", "duration_hrs": 16},
        {"op": "set", "activity": first["id"], "field": "task_name", "value": "Renamed"}]}, None)
    t = out["summary"]
    assert [a["code"] for a in t["activities"]][-1] == "NEW1" and t["activities"][-1]["created_here"]
    assert len(t["log"]) == 2 and t["activities"][0]["name"] == "Renamed"
    again = nativedoc.run({"op": "view", "document": out["document"]})
    assert again["summary"] == t
    assert "NEW1" in nativedoc.run({"op": "xer", "document": out["document"]})["xer"]


def test_the_view_run_names_what_it_cannot_do():
    import pytest
    from backend import nativedoc
    with pytest.raises(nativedoc.OpError, match="no file"):
        nativedoc.run({"op": "open"}, None)
    with pytest.raises(nativedoc.OpError, match="not an openCPM document"):
        nativedoc.run({"op": "view", "document": "x"})
    with pytest.raises(nativedoc.OpError, match="unknown request"):
        nativedoc.run({"op": "nope"})


def test_a_named_project_of_a_multi_project_file_is_the_one_opened(tmp_path):
    from backend import nativedoc
    from tests.test_multiproject import two_project_xer
    path, _ = two_project_xer(tmp_path, kept=10)
    raw = Path(path).read_bytes()
    default = nativedoc.run({"op": "open"}, raw)["summary"]
    other = nativedoc.run({"op": "open", "project": 999}, raw)["summary"]
    assert len(default["activities"]) == 24 and len(other["activities"]) == 10
    assert other["project"]["name"] == "DEMO-BL"


def _opened():
    from backend import nativedoc
    return nativedoc.run({"op": "open"}, SAMPLE_XER.read_bytes())


def test_the_new_operations_go_through_the_same_route():
    from backend import nativedoc
    o = _opened()
    s = o["summary"]
    a = next(x for x in s["activities"] if x["status"] == "TK_NotStart")
    cal = s["calendars"][0]["id"]
    out = nativedoc.run({"op": "apply", "document": o["document"], "operations": [
        {"op": "set_constraint", "activity": a["id"], "type": "CS_MSOA", "date": "2099-01-04 08:00"},
        {"op": "add_exception", "calendar": cal, "date": "2031-05-05"},
        {"op": "add_wbs", "code": "NEW", "name": "New area"}]})
    t = out["summary"]
    assert next(x for x in t["activities"] if x["id"] == a["id"])["constraint"].startswith("CS_MSOA")
    assert t["calendars"][0]["exceptions"] == s["calendars"][0]["exceptions"] + 1 and t["wbs"][-1]["code"] == "NEW"


def test_the_change_since_opening_is_by_identity_and_in_codes():
    from backend import nativedoc
    o = _opened()
    a = o["summary"]["activities"][0]
    out = nativedoc.run({"op": "apply", "document": o["document"], "operations": [
        {"op": "set", "activity": a["id"], "field": "task_name", "value": "Renamed"},
        {"op": "add_activity", "code": "NEW1", "duration_hrs": 8}]})
    d = nativedoc.run({"op": "diff", "base": o["document"], "document": out["document"]})
    assert not d["empty"]
    acts = d["diff"]["activities"]
    assert [x["label"] for x in acts["added"]] == ["NEW1"] and acts["changed"][0]["label"] == a["code"]
    assert acts["changed"][0]["fields"] == [{"field": "task_name", "was": a["name"], "now": "Renamed"}]
    same = nativedoc.run({"op": "diff", "base": o["document"], "document": o["document"]})
    assert same["empty"]


def test_a_diff_of_unrelated_documents_is_refused():
    import pytest
    from backend import nativedoc
    a, b = _opened(), _opened()     # two reads of one file are two documents: their identities are not shared
    with pytest.raises(nativedoc.OpError, match="not states of the same document"):
        nativedoc.run({"op": "diff", "base": a["document"], "document": b["document"]})


def test_csv_in_and_out_and_a_library_between_documents():
    from backend import nativedoc
    r = client.post("/api/document/csv-in", json={
        "activities": "id,code,name,duration_days\n1,A,Alpha,2\n2,B,Beta,1\n", "relationships": "pred,succ\n1,2\n",
        "data_date": "2026-03-02 08:00"})
    assert r.status_code == 200
    doc = r.json()["document"]
    assert nativedoc.run({"op": "view", "document": doc})["summary"]["calc"]["ok"]
    out = client.post("/api/document/csv-out", json={"document": doc}).json()
    assert out["activities"].startswith("id,code,name") and any("calendars" in n for n in out["loss"]["notes"])
    bad = client.post("/api/document/csv-in", json={"activities": "id,duration_days\n1,1\n", "data_date": "soon"})
    assert bad.status_code == 422 and "no data date" in bad.json()["detail"]
    lib = client.post("/api/document/library", json={"document": doc, "library_id": "shop", "version": 1}).json()["library"]
    other = nativedoc.run({"op": "open"}, SAMPLE_XER.read_bytes())
    adopted = nativedoc.run({"op": "apply", "document": other["document"],
                             "operations": [{"op": "adopt_library", "library": lib}]})
    assert adopted["summary"]["libraries"] == {"shop": 1}
    assert any(c["name"].startswith("Mon-Fri") for c in adopted["summary"]["calendars"])
    again = client.post("/api/document/ops", json={"document": adopted["document"], "operations": [{"op": "adopt_library", "library": lib}]})
    assert again.status_code == 422 and "already holds library shop" in again.json()["detail"]


def test_the_diff_route():
    o = upload()
    ops = [{"op": "add_activity", "code": "NEW1", "duration_hrs": 8}]
    after = client.post("/api/document/ops", json={"document": o["document"], "operations": ops}).json()["document"]
    r = client.post("/api/document/diff", json={"base": o["document"], "document": after})
    assert r.status_code == 200 and r.json()["diff"]["activities"]["added"][0]["label"] == "NEW1"


def test_the_mspdi_written_from_a_document_reads_back_in_the_mspdi_reader():
    """The oracle for the writer is the reader this app already has for Microsoft Project files."""
    from backend import mspdi
    o = _opened()
    acts = o["summary"]["activities"]
    # Two activities with no link between them in the sample: a start-to-start link with a lag.
    linked = {(r["pred"], r["succ"]) for r in o["summary"]["relationships"]}
    pred, succ = next((x, y) for x in acts for y in acts if x is not y and (x["id"], y["id"]) not in linked and (y["id"], x["id"]) not in linked)
    edited = client.post("/api/document/ops", json={"document": o["document"], "operations": [
        {"op": "add_activity", "code": "NEW1", "name": "Inserted", "duration_hrs": 24},
        {"op": "link", "pred": pred["id"], "succ": succ["id"], "type": "PR_SS", "lag_hrs": 8}]}).json()["document"]
    r = client.post("/api/document/mspdi", json={"document": edited})
    assert r.status_code == 200
    out = r.json()
    assert any("calculates them when it opens the file" in n for n in out["loss"]["notes"])
    read = mspdi.parse_mspdi(out["mspdi"].encode())
    names = {x["task_name"].split(" ")[0]: x for x in read["activities"]}
    assert len(read["activities"]) == len(acts) + 1 and names["NEW1"]["duration_hrs"] == 24
    assert read["project"]["data_date"].startswith("2026-03-02") and read["project"]["total_milestones"] == 2
    links = [(x["task_name"].split(" ")[0], s["type"], s["lag_hrs"], next(y for y in read["activities"] if y["task_id"] == s["task_id"])["task_name"].split(" ")[0])
             for x in read["activities"] for s in x["successors"]]
    assert len(links) == len(o["summary"]["relationships"]) + 1
    assert (pred["code"], "PR_SS", 8.0, succ["code"]) in links


MSPDI_SAMPLE = SAMPLE_XER.parent / "sample-schedule.xml"


def _without_summary_links(xml: str) -> tuple:
    """The sample with the predecessor links of summary tasks taken out (a summary is a WBS element in the document and
    holds no logic), and how many were taken out."""
    import re
    taken = 0

    def strip(m):
        nonlocal taken
        t = m.group(0)
        if "<Summary>1</Summary>" not in t:
            return t
        taken += t.count("<PredecessorLink>")
        return re.sub(r"<PredecessorLink>.*?</PredecessorLink>\s*", "", t, flags=re.S)

    return re.sub(r"<Task>.*?</Task>", strip, xml, flags=re.S), taken


def test_a_summary_task_with_logic_is_refused_by_name_not_unlinked_in_silence():
    r = client.post("/api/document/mspdi-in", json={"xml": MSPDI_SAMPLE.read_text(encoding="utf-8")})
    assert r.status_code == 422 and "summary task 103 has predecessor links" in r.json()["detail"]


def test_a_ms_project_file_opens_as_a_document_and_agrees_with_the_app_s_own_reader():
    """Two readers of the same format must not drift: the library's (this route) and the app's (backend/mspdi.py)
    agree on what the file holds, and the document says whose rules it schedules under."""
    from backend import mspdi
    xml, taken = _without_summary_links(MSPDI_SAMPLE.read_text(encoding="utf-8"))
    assert taken == 1
    from backend import nativedoc
    assert client.post("/api/document/mspdi-in", json={"xml": xml}).status_code == 200
    out = nativedoc.run({"op": "mspdi_open", "xml": xml})       # what the Document view asks: the document with its summary and loss
    ref = mspdi.parse_mspdi(xml.encode())
    mine = out["summary"]["activities"]
    assert len(mine) == len(ref["activities"])
    by_name = {a["name"]: a for a in mine}
    for a in ref["activities"]:
        got = by_name[a["task_name"]]
        assert float(got["hrs"]) == a["remain_duration_hrs"] or a["status"] == "TK_Complete", a["task_name"]
    assert len(out["summary"]["relationships"]) == sum(len(a["successors"]) for a in ref["activities"])
    assert out["summary"]["project"]["name"]
    assert any("Primavera P6" in n for n in out["loss"]["notes"])


def test_what_the_mspdi_reader_cannot_read_is_refused_as_a_422():
    assert client.post("/api/document/mspdi-in", json={"xml": "<nope/>"}).status_code == 422
    xml = _without_summary_links(MSPDI_SAMPLE.read_text(encoding="utf-8"))[0].replace("<StatusDate>", "<X>").replace("</StatusDate>", "</X>")
    r = client.post("/api/document/mspdi-in", json={"xml": xml})
    assert r.status_code == 422 and "status date" in r.json()["detail"]
    ok = client.post("/api/document/mspdi-in", json={"xml": xml, "data_date": "2026-03-02 08:00"})
    assert ok.status_code == 200
