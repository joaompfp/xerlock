"""
The calculation settings of a P6 file, one row each: the P6 field, what the file states, the value the engine
used, what it changes, and whether the engine models it. Settings are project data, not preferences: identical
logic and activities finish weeks apart on settings alone, so a reviewer must be able to read, in the page, the
export and the print, under which definition the dates were computed.

Nothing here decides anything. The values come from the file's SCHEDOPTIONS and PROJECT rows and from the
engine's own options (opencpm.p6.Options); `status` says whether each is modelled, assumed because the file does
not state it, not modelled (the engine warns), or only changes what P6 reports.
"""

MODELLED = "modelled"
ASSUMED = "assumed: the file does not state it"
NOT_MODELLED = "not modelled: warned"
REPORTING = "changes what P6 reports, not a date"

_PROGRESS = {"retained": "Retained Logic", "override": "Progress Override", "actual": "Actual Dates"}
_FLOAT = {"FT_FF": "Finish float", "FT_SF": "Start float", "FT_SmallestFloat": "Smallest of start and finish float"}
_LAG = {"rcal_Predecessor": "Predecessor activity's calendar", "rcal_Successor": "Successor activity's calendar",
        "rcal_24Hour": "24-hour calendar", "rcal_ProjDefault": "Project default calendar"}


def _yn(v: str) -> str:
    return {"Y": "on", "N": "off"}.get(v, "not stated")


def _row(key, label, in_file, effective, effect, status=MODELLED) -> dict:
    return {"key": key, "p6_field": label, "in_file": in_file, "effective": effective, "effect": effect, "status": status}


def report(sched: dict, project: dict, opts) -> list:
    """The rows for one project: `sched` is its raw SCHEDOPTIONS row ({} when the file has none), `project` its PROJECT row,
    `opts` the engine's Options built from them."""
    assumed = {name for name, _ in opts.assumed}
    stated = lambda f: sched.get(f) or "not stated"  # noqa: E731
    rows = [
        _row("progress", "sched_retained_logic / sched_progress_override",
             "not stated" if not sched else ("Progress Override" if sched.get("sched_progress_override") == "Y"
                                              else "Retained Logic" if sched.get("sched_retained_logic") == "Y" else "Actual Dates"),
             _PROGRESS.get(opts.progress_mode, opts.progress_mode),
             "How work that started out of sequence is scheduled: whether its remaining work still waits for its predecessors.",
             ASSUMED if "progress mode" in assumed else MODELLED),
        _row("float_type", "sched_float_type", stated("sched_float_type"), _FLOAT.get(opts.float_type, opts.float_type),
             "Which float the figures show: start float, finish float or the smaller.",
             ASSUMED if "float type" in assumed else MODELLED),
        _row("lag_calendar", "sched_calendar_on_relationship_lag", stated("sched_calendar_on_relationship_lag"),
             _LAG.get(opts.lag_calendar, opts.lag_calendar),
             "The calendar a relationship's lag is counted on. Sources disagree on P6's default when none is selected.",
             ASSUMED if "relationship lag calendar" in assumed else MODELLED),
        _row("open_ends", "sched_open_critical_flag", _yn(sched.get("sched_open_critical_flag", "")),
             "on" if opts.open_ends_critical else "off", "Whether activities with no successor are critical."),
        _row("expected_finish", "sched_use_expect_end_flag", _yn(sched.get("sched_use_expect_end_flag", "")),
             "on" if opts.use_expected_finish else "off",
             "Whether an activity's Expected Finish date replaces the finish its duration gives."),
        _row("ss_lag", "sched_lag_early_start_flag", _yn(sched.get("sched_lag_early_start_flag", "")),
             "from the actual start" if opts.ss_lag_from_actual_start else "from the early start",
             "Where a start-to-start lag is counted from on work that has started."),
        _row("float_anchor", "sched_use_project_end_date_for_float", _yn(sched.get("sched_use_project_end_date_for_float", "")),
             "late dates anchored on Must Finish By" if (opts.must_finish and opts.use_project_end_for_float is not False)
             else "late dates anchored on the computed finish",
             "Whether float is measured to the project's Must Finish By date when it has one.",
             NOT_MODELLED if (opts.use_project_end_for_float is False and opts.must_finish) else MODELLED),
        _row("multiple_paths", "enable_multiple_longest_path_calc", _yn(sched.get("enable_multiple_longest_path_calc", "")),
             "on" if opts.multiple_float_paths else "off",
             "Which paths P6 reports. No date changes; XERlock numbers the float paths itself.", REPORTING),
        _row("critical", "PROJECT.critical_path_type / critical_drtn_hr_cnt",
             f"{project.get('critical_path_type') or 'not stated'} / {project.get('critical_drtn_hr_cnt') or 'not stated'}",
             f"{'longest path' if project.get('critical_path_type') == 'CT_DrivPath' else 'total float at or below the threshold'}",
             "What makes an activity critical in the file; the page shows the file's flag and its own tests beside it.",
             MODELLED),
        _row("plan_start", "PROJECT.plan_start_date", project.get("plan_start_date") or "not stated",
             str(opts.plan_start) if opts.plan_start else "not used",
             "Work not yet started does not start before the planned start when that is later than the data date."),
        _row("data_date", "PROJECT.last_recalc_date", project.get("last_recalc_date") or "not stated",
             str(opts.data_date) if opts.data_date else "none",
             "The date from which remaining work is scheduled."),
    ]
    # Everything else the file states under SCHEDOPTIONS is shown as it is, with no meaning given to it.
    known = {"sched_retained_logic", "sched_progress_override", "sched_float_type", "sched_calendar_on_relationship_lag",
             "sched_open_critical_flag", "sched_use_expect_end_flag", "sched_lag_early_start_flag",
             "sched_use_project_end_date_for_float", "enable_multiple_longest_path_calc", "proj_id", "schedoptions_id"}
    for field, value in sched.items():
        if field not in known and value not in ("", None):
            rows.append(_row(field, field, str(value), str(value),
                             "Not interpreted: the engine gives it no meaning (levelling and calculation-linkage fields are not modelled).",
                             "not interpreted: shown as stored"))
    return rows
