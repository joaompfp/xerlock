// The Python files the standalone build ships under py/backend/: the readers, the analysis,
// the CPM engine and the scenario tools, exactly the files the server runs (mpp.py needs
// Java and isolate.py is the server's process wrapper, so both stay on the server). The CPM
// engine is not among them: it is the openCPM library, fetched at the tag pinned in
// requirements.txt (opencpm-source.mjs). One list each, read by prepare-standalone.mjs and
// by the test that parses the sample through Pyodide.
export const STANDALONE_PYTHON_FILES = [
  'model.py', 'schedule.py', 'xer.py', 'pmxml.py', 'mspdi.py', 'analysis.py', 'calcsettings.py',
  'recalc.py', 'recalc_msp.py',
  'scenario.py', 'fragnet.py', 'activitystats.py', 'redundantlogic.py', 'halfstepanalysis.py', 'halfstepseq.py', 'qsra.py', 'whatif.py', 'recalculated.py', 'rescheduled.py', 'xerprogress.py', 'xerdoc.py', 'xerstructure.py', 'xerwrite.py', 'nativedoc.py',
]

// The openCPM modules the browser needs (xer.py there is its own .xer reader, not used here).
export const STANDALONE_LIBRARY_FILES = ['__init__.py', 'worktime.py', 'core.py', 'p6.py', 'msp.py', 'paths.py', 'drag.py', 'montecarlo.py', 'redundant.py', 'halfstep.py', 'xer.py', 'pmxml.py', 'model.py', 'store.py', 'ops.py', 'translate.py',
  'opbase.py', 'ops_progress.py', 'ops_structure.py', 'lineage.py', 'library.py', 'csvin.py', 'translate_csv.py', 'translate_mspdi.py', 'translate_mspdi_in.py']
