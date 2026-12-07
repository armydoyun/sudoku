# Sudoku PC-03 — pilot study kit

Open Pilot.html locally in a modern browser. For a dry run, use an anonymous code and a slot such as 1-1-6. Complete three tasks or stop, then save the JSON. Do not use actual names. This is an exploratory pilot instrument, not a validated test, product release, or a human-study result. Participants should receive Pilot.html only; keep answer keys and assignment/mapping files with the coordinator. The HTML embeds proof data and is not cheating-resistant. No internet or external runtime libraries.

Rebuild from the original Phase B root plus PDA-01/PC-01/PC-02 packages:

    python3 build.py <repo> <PDA01/output/cases.jsonl> <PC01/output/plans.jsonl> <PC02/output/cases.jsonl>
    python3 verify.py <repo> <PDA01/output/cases.jsonl> <PC01/output/plans.jsonl> <PC02/output/cases.jsonl>
    python3 browser_check.py /usr/bin/chromium
    python3 prepare_scoring.py output/synthetic-fixture.json --out output/synthetic-grading --synthetic
    sha256sum -c MANIFEST.sha256

Python standard library except browser check (Playwright + Chromium). The PDA01 verifier is imported from its original package. Browser logs and synthetic records may differ by time/environment. For real exported records, omit --synthetic and pass a new private output directory. Do not mix real and synthetic data. The grader packets are unscored; two humans must grade using the separate scoring key and protocol. Do not distribute restricted mapping to raters. No product code was modified.
