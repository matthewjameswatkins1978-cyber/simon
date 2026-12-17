# Held-out oracle correction 001 — `heldout3-exact-pattern-variation`

Date: 2026-12-17
Lane: `research/logic/round3` (separate correction commit)
Commission: SIMON-LOGIC-004

## Finding

Round 3's held-out task `heldout3-exact-pattern-variation` expected hole `?motif` to
have type `list<Rat>`, encoded as `list<{ n: num, d: num }>`. That expectation was wrong.

The task source is:

```simon
type Rat = { n: num, d: num }
type Segment = { value: num, duration: Rat }
...
fn motif() -> list<Segment> = ?motif
```

`?motif` is the right-hand side of a function declared to return `list<Segment>`, so its
expected type is `list<Segment>`; `Segment` is the closed record
`{ value: num, duration: Rat }` (canonically expanded to
`list<{ value: num, duration: { n: num, d: num } }>`). `list<Rat>` conflated the list element
alias (`Segment`) with the duration alias (`Rat`). The reference completion continues to be
`[1 @ 1/3r, 2 @ 1/3r, 3 @ 1/3r]`, whose reverse+rotate(1) variation is `[2@1/3r,3@1/3r,1@1/3r]`
with exact total duration `1/1`; that expectation is unchanged and was already correct.

Independent probe against pinned SIMON-005 implementation
`00b07a5251da0d899c933e354dc53fec038ade62` (git archive + local esbuild, no edits to that
worktree) before this correction reported:

- actual inferred hole type: `list<{ duration: { d: num, n: num }, value: num }>`
  (definitionally equal to `list<Segment>`, field order canonicalised);
- `referenceCompletion` status `valid`;
- plan value: variation `[2@1/3r,3@1/3r,1@1/3r]`, total `{ n: 1, d: 1 }` (matches oracle);
- only failure was the stale `expectedType` comparison (`origOk: false`).

## Correction

- `lib/corpus.mjs`: `oracle.hole.expectedType` changed from `list<{ n: num, d: num }>`
  (`list<Rat>`) to `list<Segment>`, with `expectedTypeExpansion` and `provenance` metadata.
- `lib/oracle.mjs`: `extractTypeAliases` and alias-aware `canonicalTypeString` /
  `holeTypeMatches` compare declared type aliases definitionally against SUT expanded type
  strings (record field order insensitive). No existing fixture expectations were weakened;
  the same comparison is used only for hole type matching.
- `fixtures/heldout-tasks.json` and `results.json` regenerated; `round2` fixtures untouched.

## Verification

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round3/run.mjs --sha 00b07a5251da0d899c933e354dc53fec038ade62 --out "$env:TEMP\round3-correction-00b07a5.json"
```

After correction at `00b07a5`: **83 actual fixtures: 79 pass / 4 fail** (unchanged: the two
Round 3 implementation defects `holes3-at-value`, `prec3-at-equals-parenthesised`,
`prec3-timed-eq-parenthesised`, `fmt3-simonp-precedence`), **2/2 patch protocol**,
**55/55 proposal actual**, **10/10 matched pairs**, **19/19 held-out SUT** (was 18/19),
zero harness errors. No actual failing test was relaxed; only the wrong held-out
expectation was corrected with provenance.
