# Property test tier (feature 029, T001)

Determinism properties over compiled `.js` (`node scripts/run-tests.mjs property`):
pure-function invariances (permutation/clock independence, byte-identical repeated
runs) asserted over generated inputs. Hermetic — the same zero-network,
fake-port, injected-clock posture as every other tier (constitution VI).

- `uncontainment-determinism.test.ts` — C14.1.4 / C13.5.3 (feature 029 T015)
- `report-decomposition.test.ts` — C13.3.1 / C13.1.1 (feature 029 T027)
