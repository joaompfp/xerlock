"""The rescheduled working copy (issue #102, phase 2): a .xer whose stored dates are out of date, written
back with the engine's. The gate is the issue's own: reimporting the copy gives zero differences. Beside
it, the promises a working copy already makes (only the lines the journal names change, the source is
untouched), and the refusals: whatever the engine cannot reproduce is declined, never approximated."""

import json
from datetime import datetime, timedelta
from pathlib import Path

import pytest

from backend import recalculated, xerwrite
from backend.schedule import parse_schedule
from backend.xerwrite import EditRefused, build
from tests.test_recalc import Xer

RESCHEDULE = [{"op": "reschedule"}]


def to_bytes(x: Xer) -> bytes:
    out = list(x.head)
    for name in x.order:
        t = x.tables[name]
        out += [f"%T\t{name}", "%F\t" + "\t".join(t["fields"])] + ["%R\t" + "\t".join(r) for r in t["rows"]]
    return ("\n".join(out + ["%E", ""])).encode("utf-8")


def stale_xer(days=3, codes=("EW-030", "ST-020", "MEP-020")) -> Xer:
    """The sample as a file exported without F9: a few activities' stored dates and float are wrong."""
    x = Xer()
    t = x.tables["TASK"]
    f = t["fields"]
    for row in t["rows"]:
        if row[f.index("task_code")] not in codes or row[f.index("status_code")] == "TK_Complete":
            continue
        for name in ("early_start_date", "early_end_date"):
            i = f.index(name)
            if row[i]:
                row[i] = (datetime.fromisoformat(row[i]) + timedelta(days=days)).isoformat(sep=" ", timespec="minutes")
        j = f.index("total_float_hr_cnt")
        row[j] = str(float(row[j] or 0) + 8 * days)
    return x


def parsed(raw: bytes, tmp_path: Path) -> dict:
    p = tmp_path / "copy.xer"
    p.write_bytes(raw)
    return parse_schedule(str(p))


@pytest.fixture
def source(tmp_path):
    raw = to_bytes(stale_xer())
    assert parsed(raw, tmp_path)["project"]["recalculation"]["differing"] > 0, "the fixture must be stale"
    return raw


def test_the_copy_reimports_with_zero_differences(source, tmp_path):
    """The gate for phase 2, from the issue: what XERlock writes, XERlock reads back as exactly its own."""
    payload, derived = build(source, RESCHEDULE, source_name="stale.xer", version="9.9.9")
    again = parsed(derived, tmp_path)["project"]["recalculation"]
    assert again["supported"] is True and again["differing"] == 0 and again["differences"] == []
    assert payload["manifest"]["rescheduled"]["round_trip"] == {"compared": again["compared"], "differing": 0}


def test_the_copy_holds_the_dates_the_recalculation_gives(source, tmp_path):
    _, derived = build(source, RESCHEDULE, source_name="stale.xer", version="9.9.9")
    want = recalculated.run(parsed(source, tmp_path))["activities"]
    got = {str(a["task_id"]): a for a in parsed(derived, tmp_path)["activities"]}
    assert want
    for tid, r in want.items():
        assert (got[tid]["early_start"][:16], got[tid]["early_end"][:16]) == (r["es"], r["ef"]), tid
        assert got[tid]["total_float_hrs"] == pytest.approx(r["tf"])
        assert got[tid]["is_longest_path"] == r["longest"]


def test_completed_work_is_not_touched_and_only_named_lines_change(source):
    payload, derived = build(source, RESCHEDULE, source_name="stale.xer", version="9.9.9")
    before, after = source.split(b"\n"), derived.split(b"\n")
    assert len(before) == len(after)
    changed = [i for i, (a, b) in enumerate(zip(before, after)) if a != b]
    assert changed and all(before[i].startswith(b"%R\t") for i in changed)
    done = [i for i, l in enumerate(before) if b"\tTK_Complete\t" in l]
    assert done and not set(done) & set(changed)
    assert payload["diff"]["lines_replaced"] == len(changed)
    assert payload["manifest"]["verification"]["unchanged_line_share"] > 0.7


def test_the_journal_lists_every_changed_cell_with_before_and_after(source):
    payload, _ = build(source, RESCHEDULE, source_name="stale.xer", version="9.9.9")
    cells = [c for e in payload["journal"] for c in e["cells"]]
    assert cells and all(c["before"] != c["after"] for c in cells)
    assert {c["field"] for c in cells} >= {"early_start_date", "early_end_date", "total_float_hr_cnt"}
    assert payload["summary"]["cells_changed"] == len(cells)


def test_a_current_file_comes_back_unchanged_when_copied_twice(source):
    """Rescheduling is idempotent: the second pass over its own output has nothing to write."""
    _, once = build(source, RESCHEDULE, source_name="a.xer", version="9.9.9")
    payload, twice = build(once, RESCHEDULE, source_name="b.xer", version="9.9.9")
    assert twice == once
    assert payload["diff"]["lines_changed"] == 0 and payload["manifest"]["rescheduled"]["activities_changed"] == 0


def test_the_manifest_says_who_recalculated_and_on_what(source):
    m = build(source, RESCHEDULE, source_name="stale.xer", version="9.9.9")[0]["manifest"]
    r = m["rescheduled"]
    assert r["engine_version"] == "9.9.9" and r["statement"].startswith("Dates were recalculated by XERlock")
    assert "not by Primavera P6" in r["statement"]
    assert set(r["options"]) >= {"progress_mode", "float_type", "lag_calendar", "critical_basis", "data_date"}
    assert r["activities_changed"] > 0 and r["stored_dates_that_differed"] > 0
    assert isinstance(r["warnings"], list) and isinstance(r["refusals"], list)
    assert not any("Dates are the source's" in n for n in m["notes"])      # that note is true of other copies only
    assert any("recalculated by XERlock" in n for n in m["notes"])


def test_the_project_finish_follows_the_new_dates(source, tmp_path):
    _, derived = build(source, RESCHEDULE, source_name="stale.xer", version="9.9.9")
    got = parsed(derived, tmp_path)
    latest = max(a["early_end"] for a in got["activities"] if a["status"] != "TK_Complete" and a["task_type"] != "TT_WBS")
    from backend import xer
    raw, _ = xer.parse_raw_tables(derived.decode("utf-8"))
    assert xer.table_records(raw, "PROJECT")[0]["scd_end_date"][:16] == latest[:16]


# ── Refusals ──────────────────────────────────────────────────────────────────

def refused(x: Xer):
    with pytest.raises(EditRefused) as e:
        build(to_bytes(x), RESCHEDULE, source_name="x.xer", version="9.9.9")
    return str(e.value)


def test_a_file_the_engine_does_not_model_is_refused_with_the_reason():
    x = stale_xer()
    x.set("TASK", "task_type", "TT_Rsrc", where=("task_code", "EW-030"))
    assert "TT_Rsrc" in refused(x)


def test_float_path_data_is_refused_because_a_copy_would_have_to_carry_it():
    x = stale_xer()
    x.set("TASKPRED", "float_path", "1")
    msg = refused(x)
    assert "float path" in msg and "write" in msg.lower() and "relationships" in msg


def test_float_path_numbers_on_activities_are_refused_too():
    """The engine's float_path_data looks at activities and relationships; so does the writer."""
    x = stale_xer()
    x.set("TASK", "float_path", "2", where=("task_code", "EW-030"))
    assert "activities" in refused(x)


def test_expected_finish_dates_are_refused_because_remaining_durations_would_have_to_move_too():
    x = stale_xer()
    x.set("SCHEDOPTIONS", "sched_use_expect_end_flag", "Y")
    x.set("TASK", "expect_end_date", "2026-04-30 16:00", where=("task_code", "EW-030"))
    assert "expected finish" in refused(x).lower()


def test_a_file_with_no_data_date_is_refused():
    x = stale_xer()
    x.set("PROJECT", "last_recalc_date", "")
    assert "data date" in refused(x)


def test_a_failed_round_trip_writes_no_file(source, monkeypatch):
    """The gate is part of the product: a copy that does not read back as its own is not handed over."""
    monkeypatch.setattr(xerwrite, "_round_trip", lambda derived, project_id: {"compared": 10, "differing": 2})
    with pytest.raises(EditRefused, match="did not read back"):
        build(source, RESCHEDULE, source_name="stale.xer", version="9.9.9")


# ── Warnings ──────────────────────────────────────────────────────────────────

def test_stored_dates_systematically_later_than_the_logic_warn_of_levelling():
    """Resource levelling pushes dates later than logic alone; recalculating drops it. Labelled as a heuristic."""
    x = Xer()
    t = x.tables["TASK"]
    f = t["fields"]
    for row in t["rows"]:
        if row[f.index("status_code")] == "TK_NotStart":
            for name in ("early_start_date", "early_end_date"):
                i = f.index(name)
                if row[i]:
                    row[i] = (datetime.fromisoformat(row[i]) + timedelta(days=10)).isoformat(sep=" ", timespec="minutes")
    w = build(to_bytes(x), RESCHEDULE, source_name="lvl.xer", version="9.9.9")[0]["manifest"]["rescheduled"]["warnings"]
    assert any("levelling" in s and "heuristic" in s for s in w)


def test_a_file_with_a_few_stale_dates_does_not_warn_of_levelling(source):
    w = build(source, RESCHEDULE, source_name="stale.xer", version="9.9.9")[0]["manifest"]["rescheduled"]["warnings"]
    assert not any("levelling" in s for s in w)


def test_the_source_bytes_are_never_modified(source):
    keep = bytes(source)
    build(source, RESCHEDULE, source_name="stale.xer", version="9.9.9")
    assert source == keep


def test_it_can_follow_other_edits_wherever_it_is_listed_and_goes_on_numbering_the_journal(source, tmp_path):
    payload, derived = build(source, RESCHEDULE + [{"op": "set_name", "task_id": 1, "name": "Renamed"}],
                             source_name="x.xer", version="9.9.9")
    ops = [e["op"] for e in payload["journal"]]
    assert ops[0] == "set_name" and set(ops[1:]) == {"reschedule"}
    assert [e["n"] for e in payload["journal"]] == list(range(1, len(ops) + 1))
    assert parsed(derived, tmp_path)["project"]["recalculation"]["differing"] == 0


def test_it_may_be_listed_only_once(source):
    with pytest.raises(EditRefused, match="once"):
        build(source, RESCHEDULE + RESCHEDULE, source_name="x.xer", version="9.9.9")


# ── Suspended work ────────────────────────────────────────────────────────────

def suspended_xer() -> Xer:
    """The sample with an activity in progress suspended and resumed after the data date."""
    x = Xer()
    where = ("task_code", "EW-030")
    x.set("TASK", "suspend_date", "2026-02-27 16:00", where=where)
    x.set("TASK", "resume_date", "2026-03-06 08:00", where=where)
    return x


def test_suspend_and_resume_survive_the_trip_through_the_served_structure(tmp_path):
    """The recalculation the page runs on the served structure and the one the parser runs on the raw
    tables must agree, or a suspended file recalculates one way and reschedules another."""
    served = parsed(to_bytes(suspended_xer()), tmp_path)
    a = next(a for a in served["activities"] if a["task_code"] == "EW-030")
    assert a["suspend_date"].startswith("2026-02-27") and a["resume_date"].startswith("2026-03-06")
    assert not any("suspend_date" in b for b in served["activities"] if b["task_code"] != "EW-030")  # only where set
    placed = recalculated.run(served)["activities"][str(a["task_id"])]
    assert placed["es"] == "2026-03-06 08:00"                               # restarts at the resume date


def test_a_suspended_file_reschedules_and_reads_back_as_its_own(tmp_path):
    payload, derived = build(to_bytes(suspended_xer()), RESCHEDULE, source_name="susp.xer", version="9.9.9")
    assert payload["manifest"]["rescheduled"]["round_trip"]["differing"] == 0
    again = parsed(derived, tmp_path)["project"]["recalculation"]
    assert again["supported"] and again["differing"] == 0
