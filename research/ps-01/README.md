# Sudoku PS-01 — Proof Search research

Research-only; input is the extracted `22829d4155aa595cd0ad5973e0917c403a3d2288` archive. No edits to product or GitHub. Node 22+, Python 3 with NumPy/SciPy for independent MILP verification. Other scripts use standard library except `summarize.py`/`ablation.py` importing the verifier. Run from this directory:

```sh
node search.mjs <repo>
python verify.py <repo>
python summarize.py <repo>
node search.mjs <repo> /tmp/ps01-ablation --ablation
python ablation.py <repo> /tmp/ps01-ablation
node select-candidates.mjs <repo>
```

`output/cases.jsonl` has one row per exposed case, with proofs M/T/R/N, per-variant frames and work counts. O/P come from source. Timing is one sequential diagnostic measurement and will vary across reruns. All other primary fields were reproduced exactly. `summary.json` includes dependency depth derived from first blocker + branch-control dependencies; `blockers` counts evidence requirements, not distinct displayed cells. `peakCoverage` counts union of directly emphasized cells/candidates and unit cells. `output/ablation-cases.jsonl` is a separate post-hoc U contrast. `verification.json` records 990 replays and 309 MILPs. `ablation-summary.json` records 165 more replays. `reserved-candidates.json` is a provisional selection of new candidate puzzles, not an evaluated holdout; do not use for parameter tuning or inspect hint outcomes until a prospective contract is approved. SHA-256 manifest protects the supplied snapshots; elapsed-time results will not reproduce byte-for-byte. No external runtime dependencies introduced in product.
