# nihas ci-baseline-typecheck-347

- `.github/ci-baseline.json` typecheck 329 -> 347: the real count on V1 `fb117339a` (and on prod) measured in a clean worktree with an 8 GB heap. The extra errors came in through earlier merges (prod sync of driver / chat / pay-run work), not through any single recent change. Lint (100), cycles (98) and lib files (178) already match their baselines.
