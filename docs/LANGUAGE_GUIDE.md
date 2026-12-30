# Simon Language Guide (0.x Provisional A+ & Simon-P)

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

### Trying expressions in the terminal

After `npm run build`, run `node dist/src/cli.js repl`. Enter each line in turn.

```text
fn beat(speed: num) -> num = speed * 2
:type beat(speed: 3)
beat(sped: 3)
beat(speed: 3)
```

The type check returns `num` without evaluating the call. The misspelt argument
produces a suggestion at line 1, column 6 of the expression. The corrected
call returns `6`. The function stays available after the failed call.

Continue unfinished brackets on another line. Use `:cancel` to discard pending
input while keeping your definitions, or `:quit` to exit. A `//` comment lasts
to the end of its line. Quotes and brackets in comments do not affect the prompt.

For session clients, a successful `check` request with `arguments.expr` includes
`typeString` when inferred. Diagnostic offsets inside that expression are
zero-based and relative to the supplied text. Line and column numbers start at 1.

## 2. Operators & Precedence (Lowest to Highest)

| Precedence | Operators | Meaning |
|---:|---|---|
| 0 | `\|>` | Pipeline: `x \|> f(a, b)` -> `f(x, a, b)` (left-associative; named/pure fn only) |
| 1 | `\|\|` | Logical OR (short-circuit `bool`) |
| 2 | `&&` | Logical AND (short-circuit `bool`) |
| 3 | `==`, `!=` | Structural equality (same compatible type) |
| 4 | `<`, `<=`, `>`, `>=` | Numeric comparison |
| 5 | `@` | Timed segment `value @ duration` -> `hold(value, duration)` (non-assoc; positive rational duration) |
| 6 | `..` | Half-open integer range `start..end` -> `range(start, end)` (non-assoc) |
| 7 | `+`, `-`, `++` | Numeric add/sub; `++` is `text` concatenation |
| 8 | `*`, `/`, `%` | Numeric mul/div/remainder (`/0` and `%0` fail; `1/4` is division) |
| Unary | `-`, `!` | Numeric negation (`-1/4r` unsupported; use `rat(-1, 4)`), boolean NOT |
| Postfix | `.field`, `f(...)`, `ns.verb(...)` | Record field access, function call, pure-lib or capability call |

## 2a. Simon-P Additions (Experimental)

- **Expression-bodied declarations**: `fn square(x: num) -> num = x * x` (brace `{ ... }` bodies remain valid). Newline continuations are allowed after `=` and after infix operators, or before `|>`.
- **Exact rationals**: `1/4r` is a contiguous unsigned rational literal equivalent to `rat(1, 4)` -> `{ n: 1, d: 4 }` (safe integers, canonical `d > 0`, `0/d` -> `0/1`). Signed rationals use `rat(-1, 4)`. No implicit `num <-> rat` conversion.
- **Timed segments**: `v @ 1/4r` is equivalent to `hold(v, 1/4r)` -> `{ value: v, duration: { n: 1, d: 4 } }`. Durations must be strictly positive exact rationals; `action` values cannot be nested inside `hold`.
- **Half-open ranges**: `0..8` is equivalent to `range(0, 8)` (`[0, 1, ..., 7]`); descending/empty ranges return `[]`.

## 3. Records & Updates

- **Record literal**: `{ x: 10, y: 20 }`
- **Shorthand**: `{ state, actions }` is equivalent to `{ state: state, actions: actions }`. Mixed `{ name, count: n }` is valid.
- **Closed-record update**: `{ ..s, count: next }` clones `s` and updates only named fields already declared on `s`'s closed record type.

## 4. Pure Libraries vs Host Capabilities

- **Pure libraries** (`simon-lang/std/*`): `std.text`, `std.math`, `std.time`, `std.rand`, `std.gfx`, `std.music` (including `music.scale_chord`, `music.voice_lead`), `std.pattern` (including `pattern.chord`, `pattern.track`, `pattern.arrange`), `std.scene` (pure bounded SVG scene constructors & transforms). Selected by the host via `Context.libraries`, fuel/allocation metered, zero side effects.
- **Capabilities** (`Context.manifest`): `turtle.*`, `music.*`, `ui.*`, `data.*`, `gfx.segment`, `music.tone`, `anim.keyframe`, `console.*` (`console.draw_circle`, `console.draw_rect`, `console.draw_line`, `console.play_tone`, `console.clear`). Calling a capability constructs an immutable `action` value; the host validates and executes the plan in `run()`.

## 4a. Native Simon Modules (`SIMON-LIBRARY-002`)

Simon programs can author and import reusable libraries written in Simon itself:

- **Module header (optional)**: `module geom.shapes version "1.0"` (must appear first).
- **Private by default**: `type` and `fn` definitions are module-private unless marked `export type ...` or `export fn ...`. Event handlers (`on`) cannot be exported or declared in imported modules.
- **Offline imports**:
  - Namespace import: `import geom.shapes` (qualified as `shapes.Point`, `shapes.translate(...)`) or `import geom.shapes as g` (`g.Point`, `g.translate(...)`).
  - Selective import: `import geom.shapes { Point, translate as move }`.
  - Optional digest pin: `import geom.shapes @ "sha256:..." as g`.
  - Remote URLs and filesystem paths (`"https://..."`, `./...`, `/...`) are forbidden (`REMOTE_IMPORT_FORBIDDEN`). Modules are resolved strictly via the host-supplied offline `ModuleResolver`.
- **CLI usage**: `npm run simon -- check file.simon --module-dir examples/modules` (or `--module id=path.simon`), `npm run simon -- inspect file.simon --modules --module-dir examples/modules`, `npm run simon -- doctor`.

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
- `NON_EXHAUSTIVE_MATCH` / `UNREACHABLE_MATCH_CASE` / `BRANCH_TYPE_MISMATCH` / `MATCH_ANALYSIS_LIMIT`: `match` arms must cover every possible value of the scrutinee, avoid redundant arms, return a unified type, and stay within `maxPatternWork` (add `_ => ...` or simplify wide/nested patterns if `MATCH_ANALYSIS_LIMIT` is reported).
- `MISSING_TYPE_CONTEXT` / `AMBIGUOUS_CONSTRUCTOR` / `UNKNOWN_CONSTRUCTOR`: `Option<T>`/`Outcome<T>` nullary or generic constructors require expected type context, and unqualified constructor tags must be unambiguous.
- `RECURSIVE_VARIANT_TYPE` / `USER_GENERICS_UNSUPPORTED`: closed variant types must be non-recursive and non-generic in `SIMON-LANGUAGE-001`.

## 8. Closed Variants, Built-in `Option`/`Outcome`, `match`, and Record Destructuring (`SIMON-LANGUAGE-001`)

- **Closed discriminated variants**:
  ```simon
  type MusicEvent =
    | Note { pitch: num, start: num, duration: num, velocity: num }
    | Rest { duration: num }
    | Control { name: text, value: num }
  ```
  Constructors with 0 fields are written bare (`Rest` / `Idle`), record-payload constructors use `{ field: expr }` or `{ field }` shorthand, and single-field constructors also accept positional sugar (`Note` vs `Some(x)` / `Ok(x)` / `Err(m)`).
- **Built-in absence & error types**: `Option<T>` (`Some(v)` / `None`) and `Outcome<T>` (`Ok(v)` / `Err(msg)`) are built-in generic variants. Nullary/generic constructors like `None` require an explicit or inferred type context (`-> Option<num>`).
- **Exhaustive `match` expressions**:
  ```simon
  match ev {
    Note { pitch, start, duration, velocity } => [music.note(pitch, start, duration, velocity)],
    Rest { duration } => [ui.text("rest", "rest")],
    Control { name, value } => [ui.text(name, "control")]
  }
  ```
  Scrutinees are evaluated once. Patterns support `_`, variable binders, literals (`num`, `text`, `bool`), record patterns `{ a, b: x }`, nullary/positional/record constructors (including qualified `ns.Tag`), and nested combinations. The checker verifies exhaustiveness via pattern-matrix usefulness and rejects unreachable arms.
- **Record destructuring**: `let { a, b: localName } = expr` binds closed record fields cleanly at `let` sites.
- **Cross-module variants**: `export type Shape = | Square { side: num } | Dot` exports both the variant type and its constructors for qualified (`g.Square { side: 5 }`) or selective import.

## 9. Named & Default Arguments and Ergonomic Helpers (`SIMON-LANGUAGE-002`)

- **Default parameters**: `fn draw_rect(width: num, height: num, color: text = "ink") -> list<action>`. Required parameters must precede parameters with defaults (`REQUIRED_PARAM_AFTER_DEFAULT`). Event handlers cannot declare default values (`HANDLER_DEFAULT_FORBIDDEN`).
- **Pure empty-scope defaults**: Default expressions are type-checked and evaluated in an empty local scope (they cannot reference earlier parameters, ambient state, or host capabilities: `DEFAULT_VALUE_EFFECT_FORBIDDEN`) inside the callee's defining module, and are evaluated only when omitted at the call site.
- **Named arguments & pipelines**: Positional arguments precede named arguments (`POSITIONAL_AFTER_NAMED`). Named arguments work uniformly across user functions, imported native module functions, pure libraries, core built-ins, and host capability constructors:
  - `draw_rect(height: 30, width: 60, color: "blue")`
  - `10 |> add_scaled(bias: 4)` and `math.lerp(b: 100, a: 0, t: 0.25)`
  - `clamp(hi: 100, lo: 0, x: val)` and `music.note(pitch: 60, start: 0, duration: 0.5, velocity: 0.8)`
  - Positional variant constructors (`Some(v)`, `Ok(v)`, `Err(m)`) and malformed manifests with duplicate/invalid parameter names remain positional (`NAMED_ARGS_UNSUPPORTED`).
- **Option / Outcome / List ergonomics (`SIMON-ERGONOMICS-001`)**:
  - `at_opt(xs, idx) -> Option<T>`, `ok_or(opt, msg) -> Outcome<T>`, `unwrap_or(val, fallback) -> T` (eager fallback).
  - `map(val, f)` and `map_ctx(val, ctx, f)` transform `Some`/`Ok` payloads and short-circuit `None`/`Err`.
  - `and_then(val, f)`, `map_err(val, f)`, `or_else(val, f)`, and `unwrap_or_else(val, f)` compose and recover from `Option<T>`/`Outcome<T>` pipelines with short-circuiting semantics (callbacks are skipped when not needed).
  - Nested record destructuring (`let { pos: { x, y }, tag } = obj`).
