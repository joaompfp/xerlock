"""
Working copies: the writer that edits a .xer's own lines, and the manifest that proves
what changed. The tests are about two properties above all: the only lines that differ
are the ones the journal names, and a refused edit writes no file at all.
"""

from pathlib import Path
import hashlib

import pytest

from backend import xerwrite
from backend.xerwrite import EditRefused, build


TASK_FIELDS = [
    "task_id", "proj_id", "wbs_id", "clndr_id", "phys_complete_pct", "task_type",
    "duration_type", "status_code", "task_code", "task_name", "total_float_hr_cnt",
    "free_float_hr_cnt", "remain_drtn_hr_cnt", "target_drtn_hr_cnt", "cstr_date",
    "act_start_date", "act_end_date", "early_start_date", "early_end_date",
    "restart_date", "reend_date", "target_start_date", "target_end_date", "cstr_type",
    "guid", "cstr_date2", "cstr_type2", "update_date",
]
TASKPRED_FIELDS = ["task_pred_id", "task_id", "pred_task_id", "proj_id", "pred_proj_id",
                   "pred_type", "lag_hr_cnt", "comments", "float_path"]
TASKMEMO_FIELDS = ["memo_id", "task_id", "memo_type_id", "proj_id", "task_memo"]
MEMOTYPE_FIELDS = ["memo_type_id", "seq_num", "eps_flag", "proj_flag", "wbs_flag",
                   "task_flag", "memo_type"]
CALENDAR_FIELDS = ["clndr_id", "default_flag", "clndr_name", "proj_id", "base_clndr_id",
                   "day_hr_cnt", "week_hr_cnt"]
PROJECT_FIELDS = ["proj_id", "proj_short_name", "name_sep_char", "def_complete_pct_type",
                  "clndr_id", "last_recalc_date", "plan_start_date", "plan_end_date",
                  "guid", "export_flag"]


def task_row(tid, code, name, *, status="TK_NotStart", ttype="TT_Task", remain="80",
             target=None, cstr="", cstr_date="", clndr="100", proj="1", pct="0"):
    vals = {f: "" for f in TASK_FIELDS}
    vals.update({
        "task_id": str(tid), "proj_id": proj, "wbs_id": "10", "clndr_id": clndr,
        "phys_complete_pct": pct, "task_type": ttype, "duration_type": "DT_FixedDrtn",
        "status_code": status, "task_code": code, "task_name": name,
        "remain_drtn_hr_cnt": remain,
        "target_drtn_hr_cnt": target if target is not None else remain,
        "cstr_type": cstr, "cstr_date": cstr_date, "update_date": "2026-11-01 08:00",
    })
    return [vals[f] for f in TASK_FIELDS]


def link_row(pred_id, succ_id, *, ltype="PR_FS", lag="0", proj="1", n=1):
    vals = {f: "" for f in TASKPRED_FIELDS}
    vals.update({"task_pred_id": str(n), "task_id": str(succ_id), "pred_task_id": str(pred_id),
                 "proj_id": proj, "pred_proj_id": proj, "pred_type": ltype, "lag_hr_cnt": lag})
    return [vals[f] for f in TASKPRED_FIELDS]


def memo_row(memo_id, task_id, text="<p>existing</p>"):
    return [str(memo_id), str(task_id), "727", "1", text]


def xer_text(*, tasks=None, links=None, memos=None, memo_types=True, eol="\r\n",
             encoding="utf-8", extra_links=False) -> bytes:
    tasks = tasks if tasks is not None else [
        task_row(1, "A100", "Site clearance", remain="80"),
        task_row(2, "A110", "Piling", remain="120", cstr="CS_MSO", cstr_date="2026-12-01 08:00"),
        task_row(3, "A120", "Mobilise", remain="0", ttype="TT_Mile", status="TK_Complete", pct="100"),
    ]
    links = links if links is not None else [link_row(1, 2, n=1)]
    tables = [
        ("CALENDAR", CALENDAR_FIELDS, [
            ["100", "Y", "Standard 5-Day", "", "", "8", "40"],
        ]),
    ]
    if extra_links:
        tables.append(("TASKACTV", ["task_id", "actv_code_type_id", "actv_code_id"],
                       [["1", "1", "1"], ["2", "1", "1"]]))
    tables += [
        ("PROJECT", PROJECT_FIELDS,
         [["1", "T", ".", "CP_Phys", "100", "2026-11-16 08:00", "2026-01-05 08:00",
           "2026-06-30 17:00", "6f1f5f9e-0000-0000-0000-000000000001", "Y"]]),
        ("PROJWBS", ["wbs_id", "proj_id", "wbs_short_name", "wbs_name", "proj_node_flag"],
         [["10", "1", "T", "Test project", "Y"]]),
        ("TASK", TASK_FIELDS, tasks),
        ("TASKPRED", TASKPRED_FIELDS, links),
    ]
    if memo_types:
        tables.append(("MEMOTYPE", MEMOTYPE_FIELDS, [["727", "1", "Y", "Y", "Y", "Y", "General"]]))
        tables.append(("TASKMEMO", TASKMEMO_FIELDS, memos or []))
    lines = ["ERMHDR\t15.2\t2026-11-16\tProject\tADMIN\tdemo\tdbxDatabaseNoName\tProject Management\tEUR"]
    for name, fields, rows in tables:
        lines.append(f"%T\t{name}")
        lines.append("%F\t" + "\t".join(fields))
        for r in rows:
            lines.append("%R\t" + "\t".join(r))
    return (eol.join(lines) + eol).encode(encoding)


PROJECT = {"proj_id": 1, "name": "Test project", "proj_short_name": "T",
           "data_date": "2026-11-16"}


def run(raw, edits, **kw):
    return build(raw, edits, project=kw.pop("project", PROJECT), source_name="in.xer",
                 version="test", generated_at="2026-12-09T10:00:00Z", **kw)


def source_lines(raw):
    return raw.split(b"\n")


def test_an_edit_rewrites_one_line_and_nothing_else():
    raw = xer_text()
    payload, derived = run(raw, [{"op": "set_name", "task_id": 1, "name": "Clear the site"}])
    a, b = source_lines(raw), source_lines(derived)
    assert len(a) == len(b)
    differing = [i for i, (x, y) in enumerate(zip(a, b)) if x != y]
    assert len(differing) == 1
    assert b"Clear the site" in b[differing[0]]
    # Everything else is the source's own bytes, not a re-serialisation.
    assert [x for i, x in enumerate(a) if i not in differing] == [y for i, y in enumerate(b) if i not in differing]
    assert payload["summary"]["cells_changed"] == 1
    assert payload["diff"]["text"].count("@@ -") == 1


def test_the_manifest_hashes_identify_both_files():
    raw = xer_text()
    payload, derived = run(raw, [{"op": "set_name", "task_id": 1, "name": "X"}])
    manifest = payload["manifest"]
    assert manifest["source"]["sha256"] == hashlib.sha256(raw).hexdigest()
    assert manifest["result"]["sha256"] == hashlib.sha256(derived).hexdigest()
    assert payload["summary"]["source_sha256"] == payload["manifest"]["source"]["sha256"]
    assert manifest["source"]["size_bytes"] == len(raw)
    assert manifest["result"]["size_bytes"] == len(derived)
    assert manifest["result"]["filename"] == "in - working copy.xer"


def test_duration_sets_original_and_remaining_on_an_unstarted_activity():
    raw = xer_text()
    payload, derived = run(raw, [{"op": "set_duration", "task_id": 1, "days": 12}])
    cells = {c["field"]: c for c in payload["journal"][0]["cells"]}
    assert cells["remain_drtn_hr_cnt"]["after"] == "96"  # 12 d at 8 h/day
    assert cells["target_drtn_hr_cnt"]["after"] == "96"
    assert cells["remain_drtn_hr_cnt"]["before"] == "80"
    text = derived.decode()
    assert "96\t96" in text or "\t96\t" in text
    # The dates are the source's: a working copy does not reschedule.
    assert payload["warnings"] and "without rescheduling" in payload["warnings"][0]


def test_duration_leaves_the_original_alone_once_started():
    raw = xer_text(tasks=[task_row(1, "A100", "Piling", remain="40", target="80", status="TK_Active")])
    payload, _ = run(raw, [{"op": "set_duration", "task_id": 1, "days": 6}])
    fields = [c["field"] for c in payload["journal"][0]["cells"]]
    assert fields == ["remain_drtn_hr_cnt"]


def test_removing_a_constraint_clears_type_and_date():
    raw = xer_text()
    payload, derived = run(raw, [{"op": "remove_constraint", "task_id": 2}])
    cleared = {c["field"]: c["after"] for c in payload["journal"][0]["cells"]}
    assert cleared == {"cstr_type": "", "cstr_date": "", "cstr_type2": "", "cstr_date2": ""}
    row = [l for l in derived.decode().split("\r\n") if l.startswith("%R\t2\t")][0].split("\t")
    vals = dict(zip(TASK_FIELDS, row[1:]))
    assert vals["cstr_type"] == "" and vals["cstr_date"] == ""


def test_adding_a_relationship_appends_one_row_with_a_unique_id():
    raw = xer_text(links=[link_row(1, 2, n=1)])
    payload, derived = run(raw, [{"op": "add_link", "pred": 3, "succ": 1, "type": "PR_SS",
                                  "lag_days": 2}])
    lines = derived.decode().split("\r\n")
    pred_lines = [l for l in lines if l.startswith("%R\t") and len(l.split("\t")) == 10]
    added = [l for l in pred_lines if l.split("\t")[3] == "3"]
    assert added, "the new relationship row is in the file"
    vals = dict(zip(TASKPRED_FIELDS, added[-1].split("\t")[1:]))
    assert vals["task_id"] == "1" and vals["pred_task_id"] == "3"
    assert vals["pred_type"] == "PR_SS" and vals["lag_hr_cnt"] == "16"
    assert vals["task_pred_id"] == "2"  # one past the file's largest
    assert payload["diff"]["lines_added"] == 1


def test_two_added_relationships_take_different_ids():
    raw = xer_text(tasks=[task_row(1, "A", "One", remain="8"), task_row(2, "B", "Two", remain="8"),
                          task_row(3, "C", "Three", remain="8")], links=[])
    payload, derived = run(raw, [
        {"op": "add_link", "pred": 1, "succ": 2},
        {"op": "add_link", "pred": 2, "succ": 3},
    ])
    rows = [l for l in derived.decode().split("\r\n") if l.startswith("%R\t") and len(l.split("\t")) == 10]
    ids = [l.split("\t")[1] for l in rows]
    assert len(ids) == len(set(ids)) == 2


def test_removing_a_relationship_deletes_exactly_that_row():
    raw = xer_text(links=[link_row(1, 2, n=1), link_row(2, 3, n=2)])
    _, derived = run(raw, [{"op": "remove_link", "pred": 1, "succ": 2}])
    lines = derived.decode().split("\r\n")
    preds = [dict(zip(TASKPRED_FIELDS, l.split("\t")[1:])) for l in lines
             if l.startswith("%R\t") and len(l.split("\t")) == 10]
    assert len(preds) == 1
    assert (preds[0]["task_id"], preds[0]["pred_task_id"]) == ("3", "2")
    assert len(source_lines(raw)) == len(source_lines(derived)) + 1


def test_a_note_becomes_a_notebook_topic():
    raw = xer_text(memos=[memo_row(27554, 1)])
    payload, derived = run(raw, [{"op": "set_note", "task_id": 2, "text": "Confirm the pile\nload case <A>"}])
    rows = [l for l in derived.decode().split("\r\n") if l.startswith("%R\t27555")]
    assert len(rows) == 1
    vals = dict(zip(TASKMEMO_FIELDS, rows[0].split("\t")[1:]))
    assert vals["task_id"] == "2" and vals["memo_type_id"] == "727" and vals["proj_id"] == "1"
    assert "Confirm the pile<br>load case &lt;A&gt;" in vals["task_memo"]
    assert vals["task_memo"].startswith("<!DOCTYPE HTML")
    assert payload["journal"][0]["detail"].startswith("notebook topic added")


def test_a_note_is_refused_when_the_export_has_no_notebook_table():
    raw = xer_text(memo_types=False)
    with pytest.raises(EditRefused) as e:
        run(raw, [{"op": "set_note", "task_id": 1, "text": "hi"}])
    assert "TASKMEMO" in str(e.value)


# ── Refusals: each says what is wrong, and none writes a file ────────────────


@pytest.mark.parametrize("edit,fragment", [
    ({"op": "set_name", "task_id": 99, "name": "X"}, "not in this file"),
    ({"op": "set_name", "task_id": 1, "name": "  "}, "empty"),
    ({"op": "set_duration", "task_id": 3, "days": 2}, "milestone"),
    ({"op": "set_duration", "task_id": 1, "days": -1}, "negative"),
    ({"op": "set_duration", "task_id": 1, "days": "lots"}, "must be a number"),
    ({"op": "remove_constraint", "task_id": 1}, "carries no constraint"),
    ({"op": "add_link", "pred": 1, "succ": 1}, "itself"),
    ({"op": "add_link", "pred": 1, "succ": 2}, "already links"),
    ({"op": "add_link", "pred": 1, "succ": 2, "type": "PR_XX"}, "unknown relationship type"),
    ({"op": "remove_link", "pred": 2, "succ": 1}, "does not link"),
    ({"op": "frobnicate", "task_id": 1}, "unknown operation"),
    ({"op": "set_name", "task_id": 1, "name": "a\tb"}, "tab"),
])
def test_edits_that_cannot_be_written_are_refused(edit, fragment):
    with pytest.raises(EditRefused) as e:
        run(xer_text(), [edit])
    assert fragment in str(e.value)


def test_a_link_that_would_close_a_loop_is_refused():
    # 1 -> 2 exists; 2 -> 1 would close the loop.
    with pytest.raises(EditRefused) as e:
        run(xer_text(), [{"op": "add_link", "pred": 2, "succ": 1}])
    assert "loop" in str(e.value)


def test_one_bad_edit_aborts_the_whole_batch():
    raw = xer_text()
    with pytest.raises(EditRefused):
        run(raw, [{"op": "set_name", "task_id": 1, "name": "Good"},
                  {"op": "set_name", "task_id": 99, "name": "Bad"}])
    # Nothing partial is returned, and the source is untouched.
    assert raw == xer_text()


def test_a_non_xer_file_is_refused():
    with pytest.raises(EditRefused) as e:
        build(b"<?xml version='1.0'?><Project/>", [{"op": "set_name", "task_id": 1, "name": "X"}])
    assert ".xer" in str(e.value)


def test_an_empty_edit_list_is_refused():
    with pytest.raises(EditRefused):
        run(xer_text(), [])


def test_crlf_and_cp1252_files_keep_their_bytes():
    # "Obras - Fase Ição" needs cp1252; a UTF-8 round trip would change those bytes.
    raw = xer_text(encoding="cp1252",
                   tasks=[task_row(1, "A100", "Fundação", remain="8")])
    assert b"\r\n" in raw and b"\xc3\xa7" not in raw  # ç is 0xe7 in cp1252
    payload, derived = run(raw, [{"op": "set_duration", "task_id": 1, "days": 3}])
    assert payload["manifest"]["source"]["encoding"] == "cp1252"
    assert b"\r\n" in derived
    assert b"\xe7" in derived  # still cp1252, not re-encoded
    assert payload["diff"]["lines_replaced"] == 1
    assert payload["diff"]["lines_added"] == 0


def test_a_character_the_file_cannot_store_is_refused():
    # The fixture carries a cp1252-only byte (ç), so the file is cp1252 and a tick mark
    # has nowhere to go: it must be refused, not silently written as '?'.
    raw = xer_text(encoding="cp1252", tasks=[task_row(1, "A100", "Fundação", remain="8")])
    with pytest.raises(EditRefused) as e:
        run(raw, [{"op": "set_name", "task_id": 1, "name": "Piling ✓"}])
    assert "cp1252" in str(e.value)


def test_the_result_parses_back_through_the_reader(tmp_path):
    """The derived file is a real .xer: XERlock's own reader sees the edit."""
    from backend.xer import parse_xer

    source = xer_text()
    _, derived = run(source, [{"op": "set_name", "task_id": 1, "name": "Clear the site"},
                              {"op": "set_duration", "task_id": 2, "days": 4}])
    p = tmp_path / "derived.xer"
    p.write_bytes(derived)
    parsed = parse_xer(str(p))
    by_id = {a["task_id"]: a for a in parsed["activities"]}
    assert by_id[1]["task_name"] == "Clear the site"
    assert by_id[2]["remain_duration_hrs"] == 32


def test_the_sample_schedule_can_be_edited(schedule, sample_path):
    """No synthetic fixture: the file the repo ships, edited and re-read."""
    from backend.xer import parse_xer

    raw = Path(sample_path).read_bytes()
    target = schedule.activities[1]
    payload, derived = run(raw, [{"op": "set_name", "task_id": target["task_id"],
                                  "name": "Renamed by the working copy"}])
    assert payload["summary"]["activities"] == 1
    import tempfile, os
    with tempfile.NamedTemporaryFile(suffix=".xer", delete=False) as fh:
        fh.write(derived)
        path = fh.name
    try:
        parsed = parse_xer(path)
    finally:
        os.unlink(path)
    assert {a["task_id"]: a["task_name"] for a in parsed["activities"]}[target["task_id"]] == "Renamed by the working copy"
    # And the sample carries no notebook table, so a note is refused with that reason.
    with pytest.raises(EditRefused) as e:
        run(raw, [{"op": "set_note", "task_id": target["task_id"], "text": "hi"}])
    assert "TASKMEMO" in str(e.value)


# ── The API route integrations use ──────────────────────────────────────────


def test_the_api_route_returns_the_manifest_and_the_file(sample_path):
    import base64

    from fastapi.testclient import TestClient

    from backend.main import app

    client = TestClient(app)
    raw = Path(sample_path).read_bytes()
    r = client.post("/api/working-copy",
                    files={"file": ("sample-schedule.xer", raw, "application/octet-stream")},
                    data={"edits": '[{"op": "set_name", "task_id": 1, "name": "API rename"}]'})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["schema"] == "xerlock.workingcopy/1"
    derived = base64.b64decode(body["xer_base64"])
    assert body["manifest"]["result"]["sha256"] == hashlib.sha256(derived).hexdigest()
    assert body["manifest"]["source"]["sha256"] == hashlib.sha256(raw).hexdigest()
    assert body["diff"]["lines_replaced"] == 1 and body["diff"]["lines_added"] == 0
    assert body["journal"][0]["detail"].startswith("name ")


def test_the_api_route_refuses_a_bad_edit_with_the_reason(sample_path):
    from fastapi.testclient import TestClient

    from backend.main import app

    client = TestClient(app)
    r = client.post("/api/working-copy",
                    files={"file": ("s.xer", Path(sample_path).read_bytes(), "application/octet-stream")},
                    data={"edits": '[{"op": "set_name", "task_id": 999999, "name": "x"}]'})
    assert r.status_code == 422
    assert "not in this file" in r.json()["detail"]


def test_the_api_route_refuses_a_non_xer_file():
    from fastapi.testclient import TestClient

    from backend.main import app

    client = TestClient(app)
    r = client.post("/api/working-copy",
                    files={"file": ("a.xml", b"<Project/>", "application/xml")},
                    data={"edits": "[]"})
    assert r.status_code == 400


def _preds(derived):
    return [dict(zip(TASKPRED_FIELDS, l.split("\t")[1:])) for l in derived.decode().split("\r\n")
            if l.startswith("%R\t") and len(l.split("\t")) == 10]


def test_replacing_the_only_relationship_keeps_the_new_one():
    # The new row is anchored to the table's last row, which this batch also deletes.
    raw = xer_text(links=[link_row(1, 2, n=1)])
    payload, derived = run(raw, [
        {"op": "remove_link", "pred": 1, "succ": 2},
        {"op": "add_link", "pred": 1, "succ": 2, "type": "PR_SS"},
    ])
    preds = _preds(derived)
    assert [(p["task_id"], p["pred_task_id"], p["pred_type"]) for p in preds] == [("2", "1", "PR_SS")]
    assert payload["diff"]["lines_added"] == 1 and payload["diff"]["lines_removed"] == 1


def test_every_journaled_insertion_reaches_the_file():
    raw = xer_text(links=[link_row(1, 2, n=1), link_row(2, 3, n=2)])
    payload, derived = run(raw, [
        {"op": "remove_link", "pred": 2, "succ": 3},
        {"op": "add_link", "pred": 1, "succ": 3},
    ])
    adds = [e for e in payload["journal"] if e["op"] == "add_link"]
    assert len(_preds(derived)) == 1 + len(adds)


def _two_project_xer():
    raw = xer_text(tasks=[task_row(1, "A", "One", remain="8", proj="2"),
                          task_row(2, "B", "Two", remain="8", proj="2")], links=[]).decode()
    row2 = "%R\t2\tU\t.\tCP_Phys\t100\t2027-03-01 08:00\t2027-01-05 08:00\t2027-06-30 17:00\tguid-2\tY"
    first = [l for l in raw.split("\r\n") if l.startswith("%R\t1\tT")][0]
    return raw.replace(first, first + "\r\n" + row2).encode()


def test_the_manifest_names_the_project_the_edits_touch_when_none_is_given():
    payload, _ = build(_two_project_xer(), [{"op": "set_name", "task_id": 1, "name": "X"}],
                       source_name="in.xer", version="test", generated_at="2026-12-09T10:00:00Z")
    project = payload["manifest"]["source"]["project"]
    assert project["proj_id"] == 2
    assert project["data_date"] == "2027-03-01 08:00"
