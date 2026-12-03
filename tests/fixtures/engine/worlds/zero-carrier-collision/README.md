# zero-carrier-collision

Feature 029 fixture (quickstart Scenarios 1-2; specs/029-zero-carrier-remediation).
Derived from `indeterminate-create` plus a colliding sibling task `2.3` whose title
differs from `2.1` by case only — the normalized derived titles collide. The scripted
first-create failure (world.json `createFailures`) plus a harness-armed second failure
drive `2.1` to the frozen `contained-reambiguated` terminal WITH a non-empty collision
snapshot (`2.1` + `2.3` titles); healthy `2.2` still lands its update. Used by the
escalation (T006), convergence (T016), and re-collision (T017) integration tests.
