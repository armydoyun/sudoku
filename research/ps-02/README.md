# Sudoku PS-02 — bounded dependency-based proof search
Research only. Requires extracted original 22829d4 archive, Node 22+, Python 3 standard library. No product code or remote changes. Use only `research/phase-b/data/samples.jsonl`; no reserved pool evaluation.

From this directory:

```sh
node search.mjs <repo>
python3 verify.py <repo>
python3 summarize.py
node search.mjs <repo> output/fixed-reasons --fixed-reasons
python3 verify.py <repo> output/fixed-reasons --fixed-reasons
python3 summarize.py output/fixed-reasons
```

For deterministic replay, run `node search.mjs <repo> <other-directory>` and compare each JSONL row excluding `ms`; likewise use `--fixed-reasons` for the separate ablation. Node timers are diagnostics and not byte-reproducible. Verify supplied archive with `sha256sum -c MANIFEST.sha256` before regeneration. Product base manifest should pass independently. See PROTOCOL and REPORT for constraints, work definition and limitations. `cases.jsonl` includes complete output proofs and work counters; `metrics.jsonl` adds independently computed depth and checks evidence requirements; `frontiers.jsonl` stores observed score vectors via references to configurations, with equal vectors collapsed; `summary.json` is grouped by prior cohort. `fixed-reasons/` is post-hoc and not part of the prospective primary experiment.
