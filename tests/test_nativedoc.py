"""The native document over the API."""

import json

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
