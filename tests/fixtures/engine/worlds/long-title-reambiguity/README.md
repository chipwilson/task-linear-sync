# long-title-reambiguity — the ~300-character-title reproduction (feature 028 US3)

Indeterminate-create world (quickstart 2.2, FR-012, data-model §8; drives T034). Sync mode
(one seeded checkpoint for the healthy matched task). Unmatched task `2.1` is hit by the
world.json `createFailures` script (`titleIncludes: "Long title determinism probe segment alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa quebec romeo sierra tango uniform victor whiskey xray yankee zulu alfa bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa qu"`): the
decorated `createIssue` throws `HarnessCreateFailureError` WITHOUT reaching the fake, and the
world is seeded so `findIssuesByAttachmentUrl(canonicalAttachmentUrl(2.1))` reconciles ZERO
matches — no issue or attachment anywhere in the seed mentions the probe task UUID ⇒ the
create intent lands `indeterminate` (terminal for the task; never auto-replayed in-run or on
resume). Child `2.1.1` hangs off `2.1` and must never see a create call (its creation aborts
with the parent). Healthy task `2.2` `[ACME-1]` carries a spec-side drift paragraph so its
`overwrite-linear` updateIssue + page-0 attachment rewrite still LAND, proving the indeterminate
abort stops only its own task (report entry, zero replay creates, run continues).
