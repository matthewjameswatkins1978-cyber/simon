# Simon Language Guide (0.x Provisional Canonical A+)

Simon is a small, pure, deterministic, statically typed, AI-first multimedia language. Programs compute immutable state transitions and ordered `action` values; the host application validates and executes actions.

## 1. Quick Start

```simon
type State = { count: num, limit: num }
type Click = { delta: num }
type Result = { state: State, actions: list<action> }

fn next_count(s: State, e: Click) -> num {
  s.count + e.delta |> clamp(0, s.limit)
}

on click(s: State, e: Click) -> Result {
  let state = { ..s, count: next_count(s, e) }
  let actions = [ui.text("count", num_to_text(state.count))]
  { state, actions }
}
```

Run from the CLI without granting host side effects:

```bash
npm run simon -- check examples/exhibit_cross_media.simon --std
npm run simon -- plan examples/w1_turtle_star.simon --event draw --payload '{"steps":4}'
```

## 2. Operators & Precedence (Lowest to Highest)

| Precedence | Operators | Meaning |
|---:|---|---|
| 0 | `\|>` | Pipeline: `x \|> f(a, b)` -> `f(x, a, b)` (left-associative; named/pure fn only) |
| 1 | `\|\|` | Logical OR (short-circuit `bool`) |
| 2 | `&&` | Logical AND (short-circuit `bool`) |
| 3 | `==`, `!=` | Structural equality (same compatible type) |
| 4 | `<`, `<=`, `>`, `>=` | Numeric comparison |
| 5 | `+`, `-`, `++` | Numeric add/sub; `++` is `text` concatenation |
| 6 | `*`, `/`, `%` | Numeric mul/div/remainder (`/0` and `%0` fail) |
| Unary | `-`, `!` | Numeric negation, boolean NOT |
| Postfix | `.field`, `f(...)`, `ns.verb(...)` | Record field access, function call, pure-lib or capability call |

## 3. Records & Updates

- **Record literal**: `{ x: 10, y: 20 }`
- **Shorthand**: `{ state, actions }` is equivalent to `{ state: state, actions: actions }`. Mixed `{ name, count: n }` is valid.
- **Closed-record update**: `{ ..s, count: next }` clones `s` and updates only named fields already declared on `s`'s closed record type.

## 4. Pure Libraries vs Host Capabilities

- **Pure libraries** (`simon-lang/std/*`): `std.text`, `std.math`, `std.time`, `std.rand`, `std.gfx`, `std.music`. Selected by the host via `Context.libraries`, fuel/allocation metered, zero side effects.
- **Capabilities** (`Context.manifest`): `turtle.*`, `music.*`, `ui.*`, `data.*`, `gfx.segment`, `music.tone`, `anim.keyframe`. Calling a capability constructs an immutable `action` value; the host validates and executes the plan in `run()`.

## 5. Testing Pure Calculations Without a Renderer

Use a stateless or transition handler returning `{ state: result, actions: [] }` and invoke `plan(checked, "test", payload, state)` or `npm run simon -- plan file.simon --event test --std`.

## 6. Intentional Exclusions (And What to Use Instead)

- **No closures**: pass named pure functions (`map_ctx`, `filter_ctx`, `fold`) with explicit context records.
- **No recursion or unbounded loops**: use bounded combinators (`range`, `repeat`, `map`, `filter`, `fold`, `scan`, `cycle`, `euclid`).
- **No mutation**: use `let` bindings and `{ ..s, field: val }`.
- **No `eval` / ambient I/O / dynamic dictionaries**: use closed records and explicit host-granted capabilities.

## 7. Common Diagnostics

- `TYPE_MISMATCH`: incompatible types (e.g. `num` vs `text`, or non-`bool` in `if`).
- `PIPE_CAPABILITY_FORBIDDEN`: `|>` cannot target a capability constructor.
- `UNKNOWN_FIELD` / `NOT_A_RECORD`: invalid field access or `{ ..s, ... }` on unknown field.
- `RECURSION_FORBIDDEN`: direct, mutual, or combinator-mediated call cycle.
- `UNRESOLVED_HOLE` / `PROGRAM_INCOMPLETE`: `?hole` must be filled before `plan()`.
