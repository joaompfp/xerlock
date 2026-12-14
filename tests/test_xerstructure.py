"""Insert, delete and dissolve an activity in a working copy: the rows added or removed are exactly the ones the journal
names, and everything this cannot carry without leaving the file inconsistent is refused by name, writing no file."""

import pytest

from backend.xerwrite import EditRefused
from tests.test_xerwrite import link_row, run, source_lines, task_row, xer_text


def chain(*, status_b="TK_NotStart"):
    """1 -> 2 -> 3, finish-to-start, no lag; the middle activity is the one the tests remove."""
    return xer_text(tasks=[
        task_row(1, "A100", "Start", remain="80"),
        task_row(2, "A110", "Middle", remain="40", status=status_b),
        task_row(3, "A120", "End", remain="80"),
    ], links=[link_row(1, 2, n=1), link_row(2, 3, n=2)])


def lines(derived):
    return [l.decode("utf-8").rstrip("\r") for l in source_lines(derived)]


# ── insert ────────────────────────────────────────────────────────────────────

def test_an_inserted_activity_is_one_new_task_row_and_names_what_was_defaulted():
    raw = xer_text()
    payload, derived = run(raw, [{"op": "insert_activity", "code": "A999", "name": "Commissioning", "days": 5}])
    new = [l for l in lines(derived) if "A999" in l]
    assert len(new) == 1 and "Commissioning" in new[0]
    detail = payload["journal"][0]["detail"]
    assert "inserted A999" in detail and "5 d at 8 h/day" in detail
    assert "WBS (the project root)" in detail and "calendar (the project's default)" in detail
    assert "no dates until" in detail and "row settings from A100" in detail
    # Only an added row: every source line survives byte for byte.
    assert len(lines(derived)) == len(lines(raw)) + 1
    row = dict(zip(["task_id", "proj_id", "wbs_id", "clndr_id"], new[0].split("\t")[1:5]))
    assert row == {"task_id": "4", "proj_id": "1", "wbs_id": "10", "clndr_id": "100"}


def test_the_new_row_carries_hours_status_type_and_no_dates():
    _, derived = run(xer_text(), [{"op": "insert_activity", "code": "A999", "name": "N", "days": 2}])
    from backend.xerdoc import XerDoc
    d = XerDoc(derived)
    row = d.rows_where("TASK", "task_code", "A999")[0]
    v = lambda f: d.value(row, d.field_index("TASK", f))  # noqa: E731
    assert (v("status_code"), v("task_type"), v("remain_drtn_hr_cnt"), v("target_drtn_hr_cnt")) == ("TK_NotStart", "TT_Task", "16", "16")
    assert v("early_start_date") == v("early_end_date") == v("act_start_date") == "" and v("guid")
    assert v("duration_type") == "DT_FixedDrtn"            # copied from A100, not invented


def test_an_inserted_activity_can_be_linked_in_the_same_batch():
    payload, derived = run(xer_text(), [
        {"op": "insert_activity", "code": "A999", "name": "N", "days": 1},
        {"op": "add_link", "pred": 2, "succ": 4},
    ])
    assert any(l.startswith("%R\t") and l.split("\t")[2:4] == ["4", "2"] for l in lines(derived) if "PR_FS" in l)


@pytest.mark.parametrize("edit, message", [
    ({"code": "", "name": "x", "days": 1}, "needs a 'code' and a 'name'"),
    ({"code": "A100", "name": "x", "days": 1}, "already used"),
    ({"code": "B1", "name": "x"}, "'days' is required"),
    ({"code": "B1", "name": "x", "days": -1}, "cannot be negative"),
    ({"code": "B1", "name": "x", "days": 2, "type": "start_milestone"}, "milestone has none"),
    ({"code": "B1", "name": "x", "days": 1, "type": "wbs"}, "type must be one of"),
    ({"code": "B1", "name": "x", "days": 1, "wbs_id": 99}, "WBS element 99 is not in this file"),
    ({"code": "B1", "name": "x", "days": 1, "clndr_id": 99}, "calendar 99 is not in this file"),
])
def test_an_insert_that_invents_or_breaks_something_is_refused_by_name(edit, message):
    with pytest.raises(EditRefused, match=message):
        run(xer_text(), [{"op": "insert_activity", **edit}])


def test_a_project_with_no_not_started_task_gives_nothing_to_copy_row_settings_from():
    only_done = xer_text(tasks=[task_row(1, "A100", "Done", status="TK_Complete", remain="0")], links=[])
    with pytest.raises(EditRefused, match="nothing is invented"):
        run(only_done, [{"op": "insert_activity", "code": "B1", "name": "x", "days": 1}])


# ── delete ────────────────────────────────────────────────────────────────────

def test_deleting_removes_the_row_and_its_relationships_when_told_to_drop_them():
    raw = chain()
    payload, derived = run(raw, [{"op": "delete_activity", "task_id": 2, "drop_links": True}])
    assert not any("A110" in l for l in lines(derived))
    assert len(lines(derived)) == len(lines(raw)) - 3          # the task and both links
    assert "deleted A110 with 1 predecessor and 1 successor" in payload["journal"][0]["detail"]


def test_deleting_an_activity_with_logic_needs_drop_links_to_say_so():
    with pytest.raises(EditRefused, match="drop_links"):
        run(chain(), [{"op": "delete_activity", "task_id": 2}])


def test_an_activity_that_has_started_cannot_be_removed():
    with pytest.raises(EditRefused, match="has started"):
        run(chain(status_b="TK_Active"), [{"op": "delete_activity", "task_id": 2, "drop_links": True}])
    with pytest.raises(EditRefused, match="has started"):
        run(chain(status_b="TK_Active"), [{"op": "dissolve_activity", "task_id": 2}])


def test_rows_elsewhere_that_point_at_the_activity_are_named_not_orphaned():
    from backend.xerdoc import XerDoc
    raw = chain().replace(b"%T\tPROJECT", b"%T\tTASKRSRC\r\n%F\ttaskrsrc_id\ttask_id\r\n%R\t1\t2\r\n%T\tPROJECT", 1)
    assert XerDoc(raw).has("TASKRSRC")
    with pytest.raises(EditRefused, match=r"1 row\(s\) in TASKRSRC"):
        run(raw, [{"op": "delete_activity", "task_id": 2, "drop_links": True}])


# ── dissolve ──────────────────────────────────────────────────────────────────

def test_dissolving_joins_the_predecessor_to_the_successor():
    raw = chain()
    payload, derived = run(raw, [{"op": "dissolve_activity", "task_id": 2}])
    out = lines(derived)
    assert not any("A110" in l for l in out)
    joined = [l for l in out if l.startswith("%R") and "PR_FS" in l]
    assert len(joined) == 1 and joined[0].split("\t")[2:4] == ["3", "1"]          # succ 3, pred 1
    assert "dissolved A110: joined A100 -> A120" in payload["journal"][0]["detail"]


def test_a_join_that_already_exists_is_kept_not_duplicated():
    raw = xer_text(tasks=[task_row(1, "A100", "S"), task_row(2, "A110", "M"), task_row(3, "A120", "E")],
                   links=[link_row(1, 2, n=1), link_row(2, 3, n=2), link_row(1, 3, n=3)])
    payload, derived = run(raw, [{"op": "dissolve_activity", "task_id": 2}])
    assert "already linked: A100 -> A120" in payload["journal"][0]["detail"]
    assert sum(1 for l in lines(derived) if l.startswith("%R") and l.split("\t")[2:4] == ["3", "1"]) == 1


@pytest.mark.parametrize("links, message", [
    ([link_row(1, 2, ltype="PR_SS", n=1), link_row(2, 3, n=2)], "not finish-to-start with no lag"),
    ([link_row(1, 2, lag="16", n=1), link_row(2, 3, n=2)], "not finish-to-start with no lag"),
    ([link_row(2, 3, n=1)], "nothing to join through it"),
])
def test_a_dissolve_that_would_change_the_logic_is_refused_not_approximated(links, message):
    raw = xer_text(tasks=[task_row(1, "A100", "S"), task_row(2, "A110", "M"), task_row(3, "A120", "E")], links=links)
    with pytest.raises(EditRefused, match=message):
        run(raw, [{"op": "dissolve_activity", "task_id": 2}])


def test_a_refused_batch_writes_nothing():
    with pytest.raises(EditRefused):
        run(chain(), [{"op": "insert_activity", "code": "B1", "name": "x", "days": 1},
                      {"op": "delete_activity", "task_id": 2}])


# ── With the rest of the working copy, on a real-shaped file ──────────────────

def test_an_inserted_activity_can_be_linked_and_given_dates_by_the_rescheduled_copy():
    """The sample, a file the engine reproduces exactly: insert an activity, hang it after another and reschedule. The
    copy must read back as the engine's own dates for every activity, the new one included."""
    from pathlib import Path
    from backend.schedule import parse_schedule
    raw = (Path(__file__).resolve().parent.parent / "examples" / "sample-schedule.xer").read_bytes()
    base = parse_schedule(str(Path(__file__).resolve().parent.parent / "examples" / "sample-schedule.xer"))
    pred = next(a for a in base["activities"] if a["status"] == "TK_NotStart" and a["successors"])
    new_id = max(a["task_id"] for a in base["activities"]) + 1
    payload, derived = run(raw, [
        {"op": "insert_activity", "code": "ZZ-NEW", "name": "Inserted", "days": 3},
        {"op": "add_link", "pred": pred["task_id"], "succ": new_id},
        {"op": "reschedule"},
    ], project={"proj_id": base["project"]["proj_id"], "name": "sample"})
    assert payload["manifest"]["rescheduled"]["round_trip"]["differing"] == 0
    import tempfile
    with tempfile.NamedTemporaryFile(suffix=".xer") as f:
        f.write(derived)
        f.flush()
        after = parse_schedule(f.name)
    new = next(a for a in after["activities"] if a["task_code"] == "ZZ-NEW")
    assert new["early_start"] and new["early_end"] and after["project"]["recalculation"]["differing"] == 0


def test_a_later_edit_can_name_an_inserted_activity_by_its_code():
    payload, derived = run(xer_text(), [
        {"op": "insert_activity", "code": "A999", "name": "N", "days": 1},
        {"op": "add_link", "pred": 2, "succ_code": "A999"},
    ])
    assert "A999" in payload["journal"][1]["detail"]
    with pytest.raises(EditRefused, match="no activity coded 'A999' has been inserted"):
        run(xer_text(), [{"op": "add_link", "pred": 2, "succ_code": "A999"}])


# ── Review findings: what an earlier edit removed is gone for the later ones ──

def test_an_activity_deleted_earlier_in_the_batch_cannot_be_linked_to_later():
    with pytest.raises(EditRefused, match="is not in this file"):
        run(chain(), [{"op": "delete_activity", "task_id": 2, "drop_links": True},
                      {"op": "add_link", "pred": 1, "succ": 2}])


def test_nor_renamed_nor_given_a_note_nor_deleted_twice():
    for later in ({"op": "set_name", "task_id": 2, "name": "x"}, {"op": "delete_activity", "task_id": 2, "drop_links": True}):
        with pytest.raises(EditRefused, match="is not in this file"):
            run(chain(), [{"op": "delete_activity", "task_id": 2, "drop_links": True}, later])


def test_a_code_freed_by_a_delete_can_be_inserted_again_in_the_same_batch():
    payload, derived = run(chain(), [{"op": "delete_activity", "task_id": 2, "drop_links": True},
                                     {"op": "insert_activity", "code": "A110", "name": "Again", "days": 1}])
    assert any("A110" in l and "Again" in l for l in lines(derived))


def test_an_existing_weaker_join_is_not_mistaken_for_the_one_the_dissolve_needs():
    raw = xer_text(tasks=[task_row(1, "A100", "S"), task_row(2, "A110", "M"), task_row(3, "A120", "E")],
                   links=[link_row(1, 2, n=1), link_row(2, 3, n=2), link_row(1, 3, ltype="PR_SS", n=3)])
    with pytest.raises(EditRefused, match="not finish to start"):
        run(raw, [{"op": "dissolve_activity", "task_id": 2}])


def test_an_existing_stronger_join_is_kept():
    raw = xer_text(tasks=[task_row(1, "A100", "S"), task_row(2, "A110", "M"), task_row(3, "A120", "E")],
                   links=[link_row(1, 2, n=1), link_row(2, 3, n=2), link_row(1, 3, lag="16", n=3)])
    payload, _ = run(raw, [{"op": "dissolve_activity", "task_id": 2}])
    assert "already linked: A100 -> A120" in payload["journal"][0]["detail"]


def test_a_wbs_element_of_another_project_is_refused():
    raw = xer_text().replace(b"%R\t10\t1\tT\tTest project\tY", b"%R\t10\t1\tT\tTest project\tY\r\n%R\t20\t2\tU\tOther project\tY", 1)
    with pytest.raises(EditRefused, match="belongs to another project"):
        run(raw, [{"op": "insert_activity", "code": "B1", "name": "x", "days": 1, "wbs_id": 20}])


# ── Review findings, round two ────────────────────────────────────────────────

def _four():
    return xer_text(tasks=[task_row(i, f"A{i}00", f"T{i}") for i in (1, 2, 3, 4)],
                    links=[link_row(1, 2, n=1), link_row(2, 3, n=2), link_row(3, 4, n=3)])


def test_two_neighbours_can_be_dissolved_in_one_batch():
    """The second dissolve removes the join the first one added."""
    payload, derived = run(_four(), [{"op": "dissolve_activity", "task_id": 2}, {"op": "dissolve_activity", "task_id": 3}])
    out = lines(derived)
    assert not any("A200" in l or "A300" in l for l in out)
    joins = [l for l in out if l.startswith("%R") and "PR_FS" in l]
    assert len(joins) == 1 and joins[0].split("\t")[2:4] == ["4", "1"]        # only 1 -> 4 is left
    assert payload["summary"]["lines_added"] == 1                              # the row taken back is not counted


def test_an_activity_inserted_and_deleted_in_one_batch_leaves_no_trace():
    raw = xer_text()
    payload, derived = run(raw, [{"op": "insert_activity", "code": "B1", "name": "x", "days": 1},
                                 {"op": "delete_activity", "task_id": 4}])
    assert derived == raw and payload["summary"]["lines_added"] == 0


def test_a_row_added_before_one_taken_back_keeps_its_place():
    """Two inserts, the first deleted: the second's later cell edit must still land on its own line."""
    _, derived = run(xer_text(), [
        {"op": "insert_activity", "code": "B1", "name": "first", "days": 1},
        {"op": "insert_activity", "code": "B2", "name": "second", "days": 1},
        {"op": "delete_activity", "task_id": 4},
        {"op": "set_name", "task_id": 5, "name": "second, renamed"},
    ])
    out = lines(derived)
    assert not any("first" in l for l in out) and sum(1 for l in out if "second, renamed" in l) == 1


def test_an_insert_into_a_multi_project_file_names_its_project():
    # A second PROJECT row makes the project ambiguous unless the edit names it.
    two = xer_text().replace(b"%R\t1\tT\t.\t", b"%R\t2\tU\t.\t1\t100\t2026-11-16 08:00\t\t\tg2\tY\r\n%R\t1\tT\t.\t", 1)
    with pytest.raises(EditRefused, match="name the project"):
        run(two, [{"op": "insert_activity", "code": "B1", "name": "x", "days": 1}])
    payload, _ = run(two, [{"op": "insert_activity", "proj_id": 1, "code": "B1", "name": "x", "days": 1}])
    assert "inserted B1" in payload["journal"][0]["detail"]


# ── Review findings, round three ──────────────────────────────────────────────

def test_an_activity_edited_earlier_in_the_batch_can_be_deleted_or_dissolved_after():
    for removal in ({"op": "delete_activity", "task_id": 2, "drop_links": True}, {"op": "dissolve_activity", "task_id": 2}):
        payload, derived = run(chain(), [{"op": "set_name", "task_id": 2, "name": "Renamed first"}, removal])
        assert not any("A110" in l or "Renamed first" in l for l in lines(derived))
        assert payload["summary"]["lines_replaced"] == 0          # the row is deleted as the source had it


def test_a_code_of_a_deleted_insert_does_not_resolve_to_whatever_takes_its_id_next():
    with pytest.raises(EditRefused, match="no activity coded 'B1' has been inserted"):
        run(xer_text(), [
            {"op": "insert_activity", "code": "B1", "name": "first", "days": 1},
            {"op": "delete_activity", "task_id": 4},
            {"op": "insert_activity", "code": "B2", "name": "second", "days": 1},
            {"op": "add_link", "pred": 2, "succ_code": "B1"},
        ])
    payload, _ = run(xer_text(), [
        {"op": "insert_activity", "code": "B1", "name": "first", "days": 1},
        {"op": "delete_activity", "task_id": 4},
        {"op": "insert_activity", "code": "B2", "name": "second", "days": 1},
        {"op": "add_link", "pred": 2, "succ_code": "B2"},
    ])
    assert "B2" in payload["journal"][3]["detail"]


# ── Round four: the file's own encoding ───────────────────────────────────────

def _cp1252(code="Café"):
    return xer_text(tasks=[task_row(1, code, "Café name"), task_row(2, "A110", "Other")], links=[], encoding="cp1252")


def test_a_duplicate_code_is_found_in_a_cp1252_file_too():
    with pytest.raises(EditRefused, match="already used"):
        run(_cp1252(), [{"op": "insert_activity", "code": "Café", "name": "x", "days": 1}])


def test_the_journal_reads_a_cp1252_name_as_it_is_written():
    payload, _ = run(_cp1252(), [{"op": "set_name", "task_id": 1, "name": "New"}])
    assert "Café name" in payload["journal"][0]["detail"]
    with pytest.raises(EditRefused, match="already called that"):
        run(_cp1252(), [{"op": "set_name", "task_id": 1, "name": "Café name"}])


# ── Round five: a code names one inserted activity in a batch ─────────────────

def test_the_same_code_cannot_be_inserted_twice_in_one_batch_even_in_two_projects():
    two = xer_text().replace(b"%R\t1\tT\t.\t", b"%R\t2\tU\t.\t1\t100\t2026-11-16 08:00\t\t\tg2\tY\r\n%R\t1\tT\t.\t", 1)
    two = two.replace(b"%R\t10\t1\tT\tTest project\tY", b"%R\t10\t1\tT\tTest project\tY\r\n%R\t20\t2\tU\tOther\tY", 1)
    two = two.replace(b"%R\t1\t1\t10\t100", b"%R\t1\t1\t10\t100", 1)
    with pytest.raises(EditRefused, match="already inserted an activity coded 'NEW'"):
        run(two, [{"op": "insert_activity", "proj_id": 1, "code": "NEW", "name": "a", "days": 1},
                  {"op": "insert_activity", "proj_id": 2, "code": "NEW", "name": "b", "days": 1}])


# ── Round six: user-defined field values point at an activity by fk_id ────────

def _with_udf(table_name="TASK", fk=2):
    raw = chain().replace(
        b"%T\tPROJECT",
        b"%T\tUDFTYPE\r\n%F\tudf_type_id\ttable_name\tudf_type_label\r\n%R\t5\t" + table_name.encode() + b"\tOwner\r\n"
        b"%T\tUDFVALUE\r\n%F\tudf_type_id\tfk_id\tudf_text\r\n%R\t5\t" + str(fk).encode() + b"\tvalue\r\n%T\tPROJECT", 1)
    return raw


@pytest.mark.parametrize("op", ["delete_activity", "dissolve_activity"])
def test_a_user_defined_field_value_on_the_activity_stops_its_removal(op):
    with pytest.raises(EditRefused, match=r"1 row\(s\) in UDFVALUE"):
        run(_with_udf(), [{"op": op, "task_id": 2, "drop_links": True}])


def test_a_user_defined_field_value_on_something_else_with_the_same_id_does_not():
    payload, _ = run(_with_udf(table_name="PROJECT"), [{"op": "delete_activity", "task_id": 2, "drop_links": True}])
    assert "deleted A110" in payload["journal"][0]["detail"]


# ── Round seven: an id is never a code ────────────────────────────────────────

def test_a_numeric_code_is_never_taken_for_an_activity_id():
    """Task 3 exists. A relationship to the code '3' of an activity that was never inserted must not land on task 3."""
    with pytest.raises(EditRefused, match="no activity coded '3' has been inserted"):
        run(chain(), [{"op": "add_link", "pred": 1, "succ_code": "3"}])
    payload, derived = run(chain(), [{"op": "insert_activity", "code": "3", "name": "numeric code", "days": 1},
                                     {"op": "add_link", "pred": 1, "succ_code": "3"}])
    assert "numeric code" in "".join(lines(derived)) and "A100 -> 3" in payload["journal"][1]["detail"]


def test_an_endpoint_is_an_id_or_a_code_not_both():
    with pytest.raises(EditRefused, match="not both"):
        run(chain(), [{"op": "insert_activity", "code": "B1", "name": "x", "days": 1},
                      {"op": "add_link", "pred": 1, "succ": 2, "succ_code": "B1"}])
