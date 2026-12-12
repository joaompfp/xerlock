"""A file that cannot be read says where it is broken: the table, the row, the field and
the value found. Rows that are skipped are reported too, never dropped without a word."""

from pathlib import Path

import pytest

from backend.xer import parse_xer

SAMPLE = Path(__file__).resolve().parent.parent / "examples" / "sample-schedule.xer"


def corrupted(tmp_path, table, row, field, value):
    """The sample with one cell of one table replaced. `row` counts the table's %R lines from 1."""
    out, cur, fields, n = [], None, [], 0
    for line in SAMPLE.read_text(encoding="utf-8").split("\n"):
        p = line.split("\t")
        if p[0] == "%T":
            cur, n = p[1], 0
        elif p[0] == "%F":
            fields = p[1:]
        elif p[0] == "%R" and cur == table:
            n += 1
            if n == row:
                p[1 + fields.index(field)] = value
                line = "\t".join(p)
        out.append(line)
    path = tmp_path / "broken.xer"
    path.write_text("\n".join(out), encoding="utf-8")
    return str(path)


def test_a_bad_date_names_its_table_row_field_and_value(tmp_path):
    path = corrupted(tmp_path, "TASK", 3, "target_start_date", "2026-13-45 08:00")
    with pytest.raises(ValueError) as e:
        parse_xer(path)
    msg = str(e.value)
    assert "TASK" in msg and "row 3" in msg and "target_start_date" in msg and "2026-13-45 08:00" in msg


def test_a_bad_number_names_its_table_row_field_and_value(tmp_path):
    path = corrupted(tmp_path, "TASK", 2, "target_drtn_hr_cnt", "eight")
    with pytest.raises(ValueError) as e:
        parse_xer(path)
    msg = str(e.value)
    assert "TASK" in msg and "row 2" in msg and "target_drtn_hr_cnt" in msg and "eight" in msg


def test_a_relationship_row_that_cannot_be_read_is_reported_not_dropped(tmp_path):
    path = corrupted(tmp_path, "TASKPRED", 1, "pred_task_id", "n/a")
    warnings = parse_xer(path)["warnings"]
    hit = [w for w in warnings if "TASKPRED" in w]
    assert hit, warnings
    assert "row 1" in hit[0] and "pred_task_id" in hit[0] and "n/a" in hit[0]


def test_a_clean_file_has_no_row_warnings():
    assert not [w for w in parse_xer(str(SAMPLE))["warnings"] if "TASKPRED" in w or "row " in w]


@pytest.mark.parametrize("value", ["--123", "+-5", "1 2", "12.5"])
def test_every_rejected_relationship_id_is_reported(tmp_path, value):
    """The warning must use the same reading as the parser: whatever int() rejects is listed."""
    path = corrupted(tmp_path, "TASKPRED", 1, "pred_task_id", value)
    hit = [w for w in parse_xer(path)["warnings"] if "TASKPRED" in w]
    assert hit, value
    assert "pred_task_id" in hit[0]
