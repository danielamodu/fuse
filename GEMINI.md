# GEMINI.md — Standing Operating Rules for Fuse

1. **Always Read Context First:** At the start of every session, read `SPEC.md`, `ARCHITECTURE.md`, and `TASKS.md` (and check `DECISIONS.md`) before proposing or executing any work.
2. **Strict Task Discipline:** Only work on tasks explicitly listed in `TASKS.md`. Work in milestone/task order unless dependencies clearly allow parallel execution.
3. **Log New Work Before Doing It:** If any new work, refactor, or bugfix is discovered during execution, add it as an explicit task in `TASKS.md` (with What to do, Done when, Verification) **before** starting it.
4. **Update Status & Decisions:** Tick tasks off (`- [x]`) in `TASKS.md` only after running and observing their exact Verification step pass. Log every architectural or scope decision and any deviation from the plan in `DECISIONS.md` (`| Date | Decision | Reason |`).
5. **Stop on Spec/Code Disagreement:** If code, SDK reality, or external API behavior disagrees with `SPEC.md` or `ARCHITECTURE.md`, **STOP and ask the user** before improvising past the spec.
6. **Zero Fake Claims or Fake Proofs:** Never fabricate Concordium Testnet transaction hashes, `ccdexplorer.io` links, or mocked test passes presented as live testnet execution. Clearly separate `local-test` verification from `testnet` verification.
