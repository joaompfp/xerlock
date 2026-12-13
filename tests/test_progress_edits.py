"""Progress edits in a working copy (issue #102, phase 3): the data date, actual dates, percent complete
and constraints, each probed on the smallest change that shows it, and each combinable with the
rescheduling that makes the dates follow. A refusal writes no file at all."""

import pytest

from backend.schedule import parse_schedule
from backend.xerwrite import EditRefused, build
from tests.test_recalc import Xer
from tests.test_rescheduled import parsed, to_bytes

V = "9.9.9"


def run(edits, x=None):
    payload, derived = build(to_bytes(x or Xer()), edits, source_name="p.xer", version=V)
    return payload, derived


def task(x, code):
    t = x.tables["TASK"]
    f = t["fields"]
    row = next(r for r in t["rows"] if r[f.index("task_code")] == code)
    return {k: row[i] for i, k in enumerate(f)}


def tid(code):
    return int(task(Xer(), code)["task_id"])


def cells(payload):
    return {(c["table"], c["field"]): c["after"] for e in payload["journal"] for c in e["cells"]}


def after(derived, tmp_path, code):
    return next(a for a in parsed(derived, tmp_path)["activities"] if a["task_code"] == code)


# ── The data date ─────────────────────────────────────────────────────────────

def test_the_data_date_is_written_to_the_project():
    p, _ = run([{"op": "set_data_date", "date": "2026-03-09 08:00"}])
    assert cells(p) == {("PROJECT", "last_recalc_date"): "2026-03-09 08:00"}


@pytest.mark.parametrize("bad", ["", "2026-03-09", "09/03/2026", "2026-13-40 08:00", None])
def test_a_data_date_must_be_a_full_date_and_time(bad):
    with pytest.raises(EditRefused, match="data date"):
        run([{"op": "set_data_date", "date": bad}])


def test_a_data_date_earlier_than_recorded_actuals_is_warned_not_refused():
    p, _ = run([{"op": "set_data_date", "date": "2026-01-01 08:00"}])
    assert any("actual" in w and "data date" in w for w in p["warnings"])


# ── Actual start ──────────────────────────────────────────────────────────────

def test_an_actual_start_puts_the_activity_in_progress():
    p, _ = run([{"op": "set_actual_start", "task_id": tid("ST-020"), "date": "2026-03-02 08:00"}])
    assert cells(p) == {("TASK", "act_start_date"): "2026-03-02 08:00", ("TASK", "status_code"): "TK_Active"}


def test_an_actual_start_after_the_data_date_is_refused():
    with pytest.raises(EditRefused, match="after the data date"):
        run([{"op": "set_actual_start", "task_id": tid("ST-020"), "date": "2026-03-03 08:00"}])


def test_an_actual_start_on_a_completed_activity_cannot_pass_its_finish():
    assert task(Xer(), "EW-010")["act_end_date"] == "2026-02-03 16:00"
    with pytest.raises(EditRefused, match="after its actual finish"):
        run([{"op": "set_actual_start", "task_id": tid("EW-010"), "date": "2026-02-10 08:00"}])


# ── Actual finish ─────────────────────────────────────────────────────────────

def test_an_actual_finish_completes_the_activity_and_clears_what_remains():
    p, _ = run([{"op": "set_actual_finish", "task_id": tid("EW-030"), "date": "2026-03-02 08:00"}])
    c = cells(p)
    assert c[("TASK", "status_code")] == "TK_Complete" and c[("TASK", "act_end_date")] == "2026-03-02 08:00"
    assert c[("TASK", "remain_drtn_hr_cnt")] == "0" and c[("TASK", "phys_complete_pct")] == "100"


def test_a_not_started_activity_needs_its_start_to_be_finished_and_takes_it_from_the_edit():
    with pytest.raises(EditRefused, match="actual start"):
        run([{"op": "set_actual_finish", "task_id": tid("ST-020"), "date": "2026-03-02 08:00"}])
    p, _ = run([{"op": "set_actual_finish", "task_id": tid("ST-020"), "date": "2026-03-02 08:00", "start": "2026-02-27 08:00"}])
    c = cells(p)
    assert c[("TASK", "act_start_date")] == "2026-02-27 08:00" and c[("TASK", "status_code")] == "TK_Complete"


def test_a_finish_before_the_start_is_refused():
    with pytest.raises(EditRefused, match="before its actual start"):
        run([{"op": "set_actual_finish", "task_id": tid("EW-030"), "date": "2026-02-01 08:00"}])


# ── Percent complete ──────────────────────────────────────────────────────────

def test_physical_percent_is_recorded_and_remaining_duration_is_left_alone():
    p, _ = run([{"op": "set_percent_complete", "task_id": tid("EW-030"), "pct": 75}])
    assert cells(p) == {("TASK", "phys_complete_pct"): "75"}


def test_duration_percent_derives_the_remaining_duration_from_the_original():
    x = Xer().set("TASK", "complete_pct_type", "CP_Drtn", where=("task_code", "EW-030"))
    p, _ = run([{"op": "set_percent_complete", "task_id": tid("EW-030"), "pct": 75}], x)
    target = float(task(x, "EW-030")["target_drtn_hr_cnt"])
    assert cells(p) == {("TASK", "remain_drtn_hr_cnt"): f"{target * 0.25:g}"}


def test_percent_by_units_is_refused_because_units_are_not_modelled():
    x = Xer().set("TASK", "complete_pct_type", "CP_Units", where=("task_code", "EW-030"))
    with pytest.raises(EditRefused, match="units"):
        run([{"op": "set_percent_complete", "task_id": tid("EW-030"), "pct": 50}], x)


@pytest.mark.parametrize("pct", [0, 100, -5, 101, "x", None])
def test_percent_must_lie_strictly_between_none_and_all(pct):
    with pytest.raises(EditRefused, match="percent|%"):
        run([{"op": "set_percent_complete", "task_id": tid("EW-030"), "pct": pct}])


def test_percent_needs_the_activity_to_have_started():
    with pytest.raises(EditRefused, match="actual start"):
        run([{"op": "set_percent_complete", "task_id": tid("ST-020"), "pct": 10}])


# ── Constraints ───────────────────────────────────────────────────────────────

def test_a_constraint_is_written_with_its_date():
    p, _ = run([{"op": "set_constraint", "task_id": tid("ST-020"), "type": "CS_MSO", "date": "2026-04-01 08:00"}])
    assert cells(p) == {("TASK", "cstr_type"): "CS_MSO", ("TASK", "cstr_date"): "2026-04-01 08:00"}


def test_as_late_as_possible_takes_no_date():
    p, _ = run([{"op": "set_constraint", "task_id": tid("ST-020"), "type": "CS_ALAP"}])
    assert cells(p).get(("TASK", "cstr_type")) == "CS_ALAP"


@pytest.mark.parametrize("edit, match", [
    ({"type": "CS_NOPE", "date": "2026-04-01 08:00"}, "constraint type"),
    ({"type": "CS_MSO"}, "needs a date"),
    ({"type": "CS_ALAP", "date": "2026-04-01 08:00"}, "takes no date"),
    ({"type": "CS_MSO", "date": "April"}, "date and time"),
])
def test_a_malformed_constraint_is_refused(edit, match):
    with pytest.raises(EditRefused, match=match):
        run([{"op": "set_constraint", "task_id": tid("ST-020"), **edit}])


def test_a_start_constraint_on_started_work_is_warned_because_p6_ignores_it():
    p, _ = run([{"op": "set_constraint", "task_id": tid("EW-030"), "type": "CS_MSO", "date": "2026-04-01 08:00"}])
    assert any("already started" in w for w in p["warnings"])


def test_a_completed_activity_takes_no_constraint():
    with pytest.raises(EditRefused, match="complete"):
        run([{"op": "set_constraint", "task_id": tid("EW-010"), "type": "CS_MSO", "date": "2026-04-01 08:00"}])


# ── Edit, then recalculate ────────────────────────────────────────────────────

def test_the_edit_and_the_reschedule_can_be_made_in_one_copy_and_the_copy_reads_back_as_its_own(tmp_path):
    """The use case: edit the progress, and have the dates follow. The copy must still be the engine's."""
    edits = [{"op": "set_actual_start", "task_id": tid("ST-020"), "date": "2026-03-02 08:00"}, {"op": "reschedule"}]
    p, derived = run(edits)
    assert p["manifest"]["rescheduled"]["round_trip"]["differing"] == 0
    a = after(derived, tmp_path, "ST-020")
    assert a["status"] == "TK_Active" and a["act_start"].startswith("2026-03-02")
    assert any(e["op"] == "set_actual_start" for e in p["journal"]) and any(e["op"] == "reschedule" for e in p["journal"])
    assert [e["n"] for e in p["journal"]] == list(range(1, len(p["journal"]) + 1))


def test_moving_the_data_date_moves_the_dates_that_follow_it(tmp_path):
    base = {a["task_code"]: a for a in parsed(run([{"op": "reschedule"}])[1], tmp_path)["activities"]}
    p, derived = run([{"op": "set_data_date", "date": "2026-03-16 08:00"}, {"op": "reschedule"}])
    moved = {a["task_code"]: a for a in parsed(derived, tmp_path)["activities"]}
    assert p["manifest"]["rescheduled"]["round_trip"]["differing"] == 0
    assert moved["EW-030"]["early_end"] > base["EW-030"]["early_end"]


def test_a_constraint_moves_its_activity_in_the_rescheduled_copy(tmp_path):
    _, derived = run([{"op": "set_constraint", "task_id": tid("ST-020"), "type": "CS_MSO", "date": "2026-05-04 08:00"}, {"op": "reschedule"}])
    assert after(derived, tmp_path, "ST-020")["early_start"].startswith("2026-05-04")


def test_the_edits_alone_leave_the_dates_the_files_and_say_so():
    p, _ = run([{"op": "set_actual_start", "task_id": tid("ST-020"), "date": "2026-03-02 08:00"}])
    assert "rescheduled" not in p["manifest"]
    assert any("Dates are the source's" in n for n in p["manifest"]["notes"])


def test_a_refused_edit_in_the_batch_writes_no_file():
    with pytest.raises(EditRefused):
        run([{"op": "set_actual_start", "task_id": tid("ST-020"), "date": "2026-03-02 08:00"},
             {"op": "set_percent_complete", "task_id": tid("EW-030"), "pct": 100}, {"op": "reschedule"}])


# ── Cut-down exports ──────────────────────────────────────────────────────────

def without_column(table, field):
    x = Xer()
    t = x.tables[table]
    i = t["fields"].index(field)
    t["fields"].pop(i)
    for r in t["rows"]:
        r.pop(i)
    return x


@pytest.mark.parametrize("edit, missing", [
    ({"op": "set_actual_start", "date": "2026-03-02 08:00"}, "act_start_date"),
    ({"op": "set_actual_start", "date": "2026-03-02 08:00"}, "status_code"),
    ({"op": "set_actual_finish", "date": "2026-03-02 08:00", "start": "2026-02-27 08:00"}, "act_end_date"),
    ({"op": "set_constraint", "type": "CS_MSO", "date": "2026-04-01 08:00"}, "cstr_date"),
    ({"op": "set_percent_complete", "pct": 50}, "phys_complete_pct"),
])
def test_an_edit_that_needs_a_column_the_export_lacks_is_refused_by_name_and_writes_nothing(edit, missing):
    x = without_column("TASK", missing)
    code = "ST-020" if edit["op"] != "set_percent_complete" else "EW-030"
    edit = {**edit, "task_id": int(task(x, code)["task_id"])}
    with pytest.raises(EditRefused, match=missing):
        run([edit], x)


def test_a_column_that_only_decorates_an_edit_may_be_absent():
    x = without_column("TASK", "phys_complete_pct")
    p, _ = run([{"op": "set_actual_finish", "task_id": tid("EW-030"), "date": "2026-03-02 08:00"}], x)
    assert ("TASK", "status_code") in cells(p) and ("TASK", "phys_complete_pct") not in cells(p)
