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
    assert d["schema_version"] == 1 and len(d["activities"]) == out["activities"] > 0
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
