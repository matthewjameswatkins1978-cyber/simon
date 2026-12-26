# SIMON 0.2 development snapshot — main verification

Date: 2026-12-26. Matthew Watkins requested that public main reflect the current integrated work.

Source candidate: `aca0da667c527c6e9a889aaa49745a85bac5fd82` (acceptance/simon-02-release-squash), a direct child of the prior main `97940851e41d95d380c350f68196e0b6664bdaec`. Its tree is identical to release repair `17a56b0`, including the WinMM request-correlation/timeout, bridge packaging and overlapping-note ownership fixes. It excludes the unlicensed research prototype source; see tests/fixtures/PROVENANCE.md.

Independent verification from a fresh detached worktree on Windows x64, using the exact candidate; only README/evidence documentation changes were added for publication:

- npm ci --no-audit --no-fund: completed.
- SIMON_STRICT_BROWSER=1 npm test: 1128/1128 passed; 0 failed, cancelled, skipped or todo; 71.1 s test duration.
- Genuine headless Chromium AudioContext + AudioWorklet live qualification: passed (4.52 s).
- node scripts/qualify-suite.mjs: 19/19 passed; 0 failures. Core-only bundle excludes Baby frameworks and optional module selections match their declared boundaries. Zero mandatory runtime dependencies.
- node dist/src/cli.js doctor: 14 modules, 164 symbols checked, no issues.
- node dist/src/cli.js test examples/tests/creative_suite.json --seed 42: 5/5 passed.
- Tests generated line-ending-only noise in example JSON on Windows; Git diff confirmed no tracked source or example content change. Staged changes restricted to documentation.

This is a main-branch development snapshot, not a tagged or packaged 0.2 release. Physical audio/MIDI, Raspberry Pi performance, wired A/V latency and the broader browser/device matrix remain unqualified. POST Studio remains on its separate experimental branch. No package version or release tag was changed.
