# PS-02 results — deterministic work budgets, dependency extraction

Base 22829d4 manifest passed 224/224; PS-01 manifest passed 15/15. Existing 165 exposed snapshots only. Fixed P (not T) common prefix, original effect/technique/assumptions/split; bounded twelve policy trials per leaf. No reserved candidates accessed for hint outcomes. D repeats deletion/replay; C greedy transitive dependency closure with alternative reasons; G changes first four ordering policies using closure cost. F is a post-hoc control with canonical reasons and D's same mark order. Greedy closure retains the assumption, uses AND across candidate requirements and OR among prior blockers; selects minimum incremental union locally and validates its witness. No exact shortest proof claim. Complete output Step and evidence check for each configuration. Budget counts state checks including terminal checks, plus separate support comparisons (256×cap); other bounded work and final validation/metrics not charged. Returning the incumbent on exhaustion means incomplete witness cannot be accepted. Work accounting is not an equal-CPU budget. No time-driven stopping.

## Exposed holdout (121)

| Config | Frames | >=25% vs O | Improved vs P | Exhausted | State checks | p95 ms |
|---|---:|---:|---:|---:|---:|---:|
| O | 4525 | 0 | 0 | — | — | — |
| P | 3744 | 19 | 0 | — | — | — |
| D128 | 3710 | 24 | 15 | 121 | 15488 | 0.94 |
| C128 | 3249 | 69 | 103 | 120 | 15484 | 1.74 |
| G128 | 3151 | 78 | 106 | 120 | 15076 | 2.68 |
| D512 | 3621 | 32 | 47 | 117 | 61259 | 1.56 |
| C512 | 3074 | 84 | 111 | 79 | 53878 | 5.55 |
| G512 | 3044 | 83 | 110 | 77 | 53557 | 9.06 |
| D2048 | 3372 | 56 | 99 | 98 | 231150 | 5.48 |
| C2048 | 3020 | 86 | 111 | 0 | 91242 | 11.98 |
| G2048 | 3022 | 85 | 110 | 0 | 88970 | 17.39 |

C512 vs D512: 53,878 vs 61,259 state checks, 29,713 vs 56,752 replay checks; C has 888,023 support comparisons and D has none; C is slower than D at same state cap. C2048 vs D2048: 91,242 vs 231,150 state checks; 52,329 vs 219,861 replay checks, C 1,598,775 support comparisons. PS-01 N's 3,047 frames / 42.60ms p95 / 1,274,564 deletion placement visits were a different seed/prefix and counting definition (not paired speedup). C2048 obtains 3,020; G512 3,044; C512 3,074. No browser end-to-end or low-spec timing. Node 22.16 sequential diagnostic runs in fixed order, no randomized crossover/CI; exclude post-search validation and explanation. Do not infer product gate pass.

F128/512/2048: 3417/3126/3050 frames, 48/80/86 large reductions. C improvements vs F 168/52/30 frames. F same canonical mark+reason propagation as D, so supports extraction value independent of alternate reason choice; work count changes permitted trials. C vs F also affected by budgets; no causal decomposition. G improves under tight cap but costs more support comparisons (G512 3,620,170) and has no aggregate benefit at 2048. Prioritize C and smaller budget vs G as candidates; no final selection.

## Multi-objective (observed nine outputs + P)

| Selection | Frames | >=25% vs O | Hidden | Requirements | Depth p95 | Peak coverage p95 |
|---|---:|---:|---:|---:|---:|---:|
| P | 3744 | 19 | 1325 | 7890 | 24 | 26 |
| C2048 | 3020 | 86 | 1535 | 5849 | 19 | 23 |
| Shortest | 3011 | 86 | 1506 | 5842 | 19 | 24 |
| Hidden guard | 3503 | 44 | 1244 | 7204 | 23 | 24 |
| Joint guard | 3521 | 40 | 1246 | 7257 | 23 | 24 |

87/121 have >1 nondominated distinct score vector; P score vector on frontier 58/121. C2048 hidden increases in 72, depth in 2, peak coverage in 13. Joint guard (per-case hidden/depth/coverage nonincrease) still improves frames in 65, but requirements increase in 2; it is not universal Pareto dominance. No interpretation as human understanding. Choosing among nine outputs is an offline comparison, not a single bounded runtime strategy. Future store candidate diversity during one budgeted run, evaluate fixed human-relevant constraints prospectively. Only later relax root/split, then freeze and evaluate approved unused pool. Human pilot not performed. No release criterion changes.

## Verification
Product replay/effect/technique/evidence checks primary 1815 and F 825 (includes repeated original/P); independent Python set replay and requirements/depth recomputation 1815/1815 + 825/825; 7 targeted controls each run, 7 unique mutation classes. Primary deterministic repeat 165/165 excluding elapsed time (all 9 configurations); F single run. Counter check audits reported bounds, not independently instruments JS work. Primary and F use valid existing technique and preserve P prefix; original proof preservation of units/terminal intentionally not imposed. No product CI or human trial, no product code, main, research branch or PR changes.
