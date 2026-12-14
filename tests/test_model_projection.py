"""The shipped sample, through openCPM's native document: the same dates as the direct path."""

from opencpm import model, p6, xer

from tests.conftest import SAMPLE_XER


def test_the_document_gives_the_engine_the_dates_the_file_gives():
    tables = xer.parse_tables(SAMPLE_XER.read_text(encoding="cp1252"))
    direct = xer.recalculate_tables(tables, *xer.calendars_of(tables))
    proj = model.from_tables(tables, project_id=direct.project_id).projection()
    dates = p6.schedule(proj.tasks, proj.links, proj.calendars, proj.default_calendar, proj.options)
    assert dates == direct.dates and len(proj.by_uuid(dates)) == len(dates)
