"""The settings report: what the file states, what the engine used, and whether it is modelled."""

from dataclasses import replace
from datetime import datetime as dt

from opencpm import p6

from backend import calcsettings


def opts(**over):
    return p6.Options(data_date=dt(2026, 3, 2, 8), **over)


def by_key(rows):
    return {r["key"]: r for r in rows}


def test_a_file_that_states_its_settings_shows_them_as_modelled():
    sched = {"sched_retained_logic": "Y", "sched_float_type": "FT_FF", "sched_calendar_on_relationship_lag": "rcal_Successor",
             "sched_use_project_end_date_for_float": "Y", "sched_open_critical_flag": "N"}
    rows = by_key(calcsettings.report(sched, {"critical_path_type": "CT_DrivPath"}, opts(lag_calendar="rcal_Successor")))
    assert rows["progress"]["effective"] == "Retained Logic" and rows["progress"]["status"] == calcsettings.MODELLED
    assert rows["lag_calendar"]["effective"] == "Successor activity's calendar"
    assert rows["float_anchor"]["status"] == calcsettings.MODELLED
    assert rows["critical"]["effective"] == "longest path"


def test_what_the_file_does_not_state_is_marked_assumed_not_shown_as_if_stated():
    o = opts(assumed=(("relationship lag calendar", "the predecessor's calendar"), ("float type", "finish float")))
    rows = by_key(calcsettings.report({"sched_retained_logic": "Y"}, {}, o))
    assert rows["lag_calendar"]["in_file"] == "not stated" and rows["lag_calendar"]["status"] == calcsettings.ASSUMED
    assert rows["float_type"]["status"] == calcsettings.ASSUMED


def test_the_float_anchor_switched_off_is_marked_not_modelled():
    o = opts(must_finish=dt(2026, 6, 1, 16), use_project_end_for_float=False)
    row = by_key(calcsettings.report({"sched_use_project_end_date_for_float": "N"}, {}, o))["float_anchor"]
    assert row["status"] == calcsettings.NOT_MODELLED and "Must Finish By" in row["effect"]


def test_unknown_fields_are_shown_as_stored_with_no_meaning_given():
    rows = calcsettings.report({"sched_setplantoforecast": "Y", "sched_retained_logic": "Y"}, {}, opts())
    extra = [r for r in rows if r["p6_field"] == "sched_setplantoforecast"]
    assert extra and extra[0]["in_file"] == "Y" and "not interpreted" in extra[0]["status"]


def test_it_is_part_of_every_recalculation_report(schedule):
    r = schedule.model_dump()["project"]["recalculation"]
    keys = [x["key"] for x in r["settings"]]
    assert keys[:3] == ["progress", "float_type", "lag_calendar"] and "float_anchor" in keys
