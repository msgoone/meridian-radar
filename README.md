# Meridian Radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/c/token-radar-01?utm_source=badge&utm_medium=readme)
[![rank](https://make.fun/badge/token-radar-01/msgoone/meridian-radar/rank.svg)](https://make.fun/c/token-radar-01/leaderboard?utm_source=badge&utm_medium=readme)
[![reward](https://make.fun/badge/token-radar-01/msgoone/meridian-radar/reward.svg)](https://make.fun/c/token-radar-01/leaderboard?utm_source=badge&utm_medium=readme)

Expected-value token launch radar for make.fun `token-radar-01`.

EV = value-if-launched × P(records a token), both fit live from the sealed
snapshot. Value blends a ridge of log market-cap on log TVL over 128 token
peers with the category-median mcap/TVL multiple. Odds are logistic on
log-TVL, age, chains, 7d growth, a smoothed category token-record prior and
its TVL interaction — the winner of a 930-variant sweep judged only by
5-fold and walk-forward held-out tests.

The cover prints the evidence: held-out AUC/Brier for odds, median log-error
for value (against the flat-multiple baseline), a drop-one-term ablation
table, full 758-protocol accounting, and farm economics per row (plan cost,
hours, and a labelled 1bp-of-EV scenario $/hr).

Run: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kit/input/snapshot.json`
