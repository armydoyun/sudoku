# PDA-01 repository archive

All original text files and the summary and controls are preserved byte-for-byte. The 5.6 MB generated output/cases.jsonl is not committed because the execution environment cannot transfer large local files to the GitHub connector. The full original ZIP is separately retained. No analysis scripts or original manifest were modified.

To hydrate the missing generated file, from the repository root:

    node research/proof-dependency-audit/analyze.mjs .
    python3 research/proof-dependency-audit/verify.py .
    python3 research/proof-dependency-audit/counterexamples.py .
    python3 research/proof-dependency-audit/summarize.py
    (cd research/proof-dependency-audit && sha256sum -c MANIFEST.sha256)

The manifest includes the generated file and will pass after hydration. This is research-only and does not authorize a product release or a PR.
