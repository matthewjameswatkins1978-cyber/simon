# SIMON-LOGIC-003 — Sources and provenance

## Contract and prior evidence

| Item | Commit | Path |
|---|---|---|
| SIMON-005 packet | `d6f92137cc1a67c7ed0158e208ed611c2508c0e4` | `docs/SIMON-005-PATTERN-LANGUAGE-PACKET.md` |
| Simon-P syntax delta base | `9a8b2b691576fe2292d0befe44b431bda87f0a1c` | `docs/SIMON-004-SIMON-P-SYNTAX-DELTA.md` |
| Round 2 research oracle/receipt | `f9cd9dd2ec5c5951fe3499e62be32b1b8be365fb` | `research/logic/round2/` |
| Pinned SUT (latest available) | `a470c61c83a75af0ee17cce4e0e03974058cca86` | `simon-004/language-foundation` |
| Prior Round 2 SUT (for receipt context) | `cd758327052e43ca1e51fd3f4ccf82c36b9495c0` | `simon-004/language-foundation` parent |

## Round 2 files preserved read-only

Hashes recorded in `results.json.round2Provenance` (SHA-256):

- `lib/proposal.mjs`: `58662b37dc464450bb69899270486371b467c6612d9c62baa620cafa855a2ab3`
- `lib/oracle.mjs`: `97875d42ac6e1643a813e053b52604058f480bcd813712c89661245832c3129d`
- `run.mjs`: `0cf98edf7288bb665edaad67550af004b6c3608653e60761cd35d1cf2aa4bd46`
- `fixtures/repair-tasks.json`: `252d6e842e0bc83cdc4d8781f8a8e54cddc943a450a34227f6721963c22cb122`
- `fixtures/heldout-tasks.json`: `d30b00ad8b154f8f30556efe66d01445b19bbe558582b15ecd9181614c4e1d3a`

## Independent derivation

Expectations are derived from the packet, syntax delta, Round 2 README/RECOMMENDATIONS/
EXPERIMENTS, and plain JS/BigInt reference arithmetic (`lib/oracle.mjs`). No Simon core code
is imported into the oracle; the pinned bundle is imported only as the system under test.
No external network, paid API, or model calls were used.
