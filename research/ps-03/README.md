# Sudoku PS-03 — Split structure research
Research-only package. Requires original 22829d4 repository archive and PS-02 output/cases.jsonl. Node 22+ and Python 3 standard library. No product changes. No reserved corpus access.

```sh
sha256sum -c MANIFEST.sha256
node search.mjs <repo> output <PS02-cases.jsonl>
python3 verify.py <repo> output <PS02-cases.jsonl>
python3 fixedpoints.py <repo> output
python3 summarize.py output
```

`INPUTS.sha256` records upstream file hashes (paths are labels). The original Phase B manifest and PS-02 manifest were also checked. `search.mjs` reuses the PS-02 C dependency-closure helper functions. `verify.py` independently replays proofs with Python sets and checks scope-specific contracts and work-counter limits. `fixedpoints.py` independently constructs and replays a certificate of a consistent singles-saturated state for each of 106 split nets. `output/cases.jsonl` retains each final proof and four bounded V quality champions. `fixedpoints.jsonl` contains the actual certificate states; `summary.json` and `verification.json` contain aggregates. Repeat search to a different directory and compare rows excluding `ms` and `work.*.qualityMs`: all 165 matched in this experiment. Times vary. See PROTOCOL and REPORT for exact scope and caveats. Neither the outputs nor the 165 historical examples are fresh holdout evidence.
