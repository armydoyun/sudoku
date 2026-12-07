# DR-01 — Decision review, no new proof search

This archive is the review-only portion of the integrated Phase B through PS-04 handover package. The original upstream research archives remain in their existing locations on this branch. No product code, main, PR or beta changes. No candidate frozen, no release gate changed, no independent 300-case evaluation, no new search.

- Original archive: Sudoku-DR01-v1.0-Decision-Review.zip
- Bytes: 197605
- SHA-256: 1bde7c1dfd39e2adcaa127892993a6bc202d22c2d7315901a62d8675d210f167
- Verified Git blob: 26afa0b96c52c7e3fb2acfa87b2352603d18d885
- Source PS04 archive SHA-256: 2ab5969430dbaad5acb0e21c7685c79257a7811b24feef9fdaac9445f2855c9f

Extract the ZIP and read START-HERE.md, DECISION_REVIEW.md, EVALUATION_CONTRACT_DRAFT.md, NEXT_CHAT_PROMPT.md. The local full handover includes all nine original archives (337 internal manifest entries verified); this remote ZIP contains the new analysis, documents, scripts, outputs, and manifest without duplicating the originals. To reproduce, supply the original PS04 archive, and run analysis/reanalyze.py and analysis/budget_sensitivity.py as documented. Only archived checkpoint candidates were reselected: 165 cases x 12 configurations x 16 constraint masks = 31,680 selections. Replayed stored PS04 proofs with the existing independent checker (7,530 replays, 7 mutation controls). No fresh solver search.

Historical 121 exposed cases, CSA75-1024: 2969 shortest; 3488 H-only; 2969 requirements-only; 2973 depth-only; 3063 coverage-only; 3067 RDK; 3531 all constraints. H-only costs 519 frames, releasing H from strict recovers 464. Hidden count is not a validated human difficulty measure. The original threshold counts exclude neither stage nor global cap reach; these are separately reported as sensitivity, not an approved gate reinterpretation. Do not claim a release pass. Preserve original release requirements; user approval is required before candidate freeze or evaluation.

Do not inspect the reserved PS01 300-candidate data except opaque checksum verification until approved.
