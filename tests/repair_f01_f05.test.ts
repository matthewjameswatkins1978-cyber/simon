import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  check,
  DEFAULT_LIMITS,
  exportGbnf,
  format,
  inspect,
  parse,
  patchNode,
  plan,
  PureLibrary,
  TYPE_BOOL,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
} from "../src/core/index.js";
import { exportBoundedJsonWithBudget } from "../src/core/data.js";
import { CONSOLE_MANIFEST, createExhibitHost, REFERENCE_MANIFEST, run } from "../src/host/index.js";
import { ALL_STD_LIBRARIES, STD_GFX, STD_MATH, STD_MUSIC, STD_RAND, STD_TEXT, STD_TIME } from "../src/stdlib/index.js";

const refCtx = { manifest: REFERENCE_MANIFEST, libraries: ALL_STD_LIBRARIES };

test("F01: pipeline hygiene avoids synthetic variable collisions, preserves inspect metadata, and propagates LHS hole types", () => {
  // 1. Dynamically discover the exact PipeExpr AST id and collide with __pipe_<id>
  const probeTemplate = (varName: string) => `
on go() -> { state: num, actions: list<action> } {
  let ${varName} = 99
  { state: 1 |> max(${varName}), actions: [] }
}
`;
  const parsed = parse(probeTemplate("__pipe_probe"));
  assert.ok(parsed.ast);
  const block = parsed.ast.handlers[0]!.body;
  const pipeExpr = (block.result as Extract<typeof block.result, { kind: "RecordLit" }>).fields[0]!.value;
  assert.equal(pipeExpr.kind, "PipeExpr");
  const collisionName = `__pipe_${pipeExpr.id}`;

  const cPipe = check(probeTemplate(collisionName), refCtx);
  assert.equal(cPipe.status, "valid", JSON.stringify(cPipe.diagnostics));
  const pPipe = plan(cPipe, "go", null, null);
  assert.equal(pPipe.ok, true);
  if (pPipe.ok) assert.equal(pPipe.state, 99);

  // Direct call equivalence
  const directSrc = `
on go() -> { state: num, actions: list<action> } {
  let ${collisionName} = 99
  { state: max(1, ${collisionName}), actions: [] }
}
`;
  const pDirect = plan(check(directSrc, refCtx), "go", null, null);
  assert.equal(pDirect.ok, true);
  if (pDirect.ok && pPipe.ok) assert.equal(pPipe.state, pDirect.state);

  // 2. Inspect metadata on numeric LHS of pipe reports NumLit (not synthetic Ident)
  const cBlock = cPipe.ast!.handlers[0]!.body;
  const cPipeExpr = (cBlock.result as Extract<typeof cBlock.result, { kind: "RecordLit" }>).fields[0]!.value;
  assert.equal(cPipeExpr.kind, "PipeExpr");
  const lhsNode = inspect(cPipe, { kind: "at", offset: cPipeExpr.left.span.start }) as {
    kind: string;
    type: string;
    scope: { name: string }[];
  } | null;
  assert.equal(lhsNode?.kind, "NumLit");
  assert.equal(lhsNode?.type, "num");
  // Only the user-declared __pipe_<id> is in scope; no second synthetic binding exists
  assert.equal(lhsNode?.scope.filter((b) => b.name.startsWith("__pipe_")).length, 1);

  // 3. Expected type propagation to LHS typed hole across user fn, pure lib, and builtins (including combinators)
  const holeCases: [string, string][] = [
    [`fn id(x: num) -> num { x }\nfn f() -> num { ?input |> id() }`, "num"],
    [`fn f() -> num { ?x |> max(5) }`, "num"],
    [`fn f() -> num { ?x |> math.mod(5) }`, "num"],
    [`fn inc(x: num) -> num { x + 1 }\nfn f() -> list<num> { ?xs |> map(inc) }`, "list<num>"],
    [`fn keep(x: num, c: text) -> bool { x > 0 }\nfn f() -> list<num> { ?xs |> filter_ctx("ok", keep) }`, "list<num>"],
    [`fn step(acc: num, x: text) -> num { acc + str_len(x) }\nfn f() -> num { ?xs |> fold(0, step) }`, "list<text>"],
    [`fn f() -> list<num> { ?xs |> rotate(1) }`, "list<num>"],
  ];
  for (const [src, expectedType] of holeCases) {
    const ch = check(src, refCtx);
    assert.equal(ch.status, "incomplete", `Expected incomplete for: ${src}`);
    assert.equal(ch.holes[0]?.expectedType, expectedType, `Wrong expectedType for: ${src}`);
    assert.equal(ch.holes[0]?.scope.some((b) => b.name.startsWith("__pipe_")), false);
  }

  // 4. Holes on both sides of pipe + patchNode under original revision
  const twoHoles = check(`fn add(a: num, b: num) -> num { a + b }\nfn f() -> num { ?lhs |> add(?rhs) }`, refCtx);
  assert.equal(twoHoles.status, "incomplete");
  assert.equal(twoHoles.holes.length, 2);
  assert.equal(twoHoles.holes[0]?.expectedType, "num");
  assert.equal(twoHoles.holes[1]?.expectedType, "num");
  const patched1 = patchNode(twoHoles, twoHoles.revision, twoHoles.holes[0]!.nodeId, "10");
  assert.equal(patched1.ok, true);
  if (patched1.ok) {
    const ch2 = check(patched1.source, refCtx);
    assert.equal(ch2.status, "incomplete");
    const patched2 = patchNode(ch2, ch2.revision, ch2.holes[0]!.nodeId, "32");
    assert.equal(patched2.ok, true);
    if (patched2.ok) {
      const ch3 = check(patched2.source, refCtx);
      assert.equal(ch3.status, "valid");
    }
  }

  // 5. Direct vs piped equivalence across builtins, user functions, and pure library functions
  const equivSrc = `
fn inc(x: num) -> num { x + 1 }
fn add_ctx(x: num, k: num) -> num { x + k }
fn is_pos(x: num) -> bool { x > 0 }
fn is_gt(x: num, k: num) -> bool { x > k }
fn sum2(a: num, b: num) -> num { a + b }
type EquivRow = {
  a: num,
  b: list<num>,
  c: num,
  d: list<num>,
  e: num,
  f: bool,
  g: list<num>,
  h: num
}
on eq() -> {
  state: { piped: EquivRow, direct: EquivRow },
  actions: list<action>
} {
  {
    state: {
      piped: {
        a: -5 |> abs(),
        b: [1, -2, 3] |> filter(is_pos) |> map(inc) |> reverse() |> rotate(1),
        c: [1, 2, 3] |> map_ctx(10, add_ctx) |> filter_ctx(11, is_gt) |> fold(0, sum2),
        d: [1, 2] |> concat([3, 4]) |> slice(1, 3) |> interleave([9, 8]) |> cycle(5),
        e: [10, 20, 30] |> at_or(1, -1),
        f: [10, 20, 30] |> contains(20),
        g: [1, 2] |> zip_with([3, 4], sum2) |> scan(0, sum2),
        h: 7 |> inc() |> math.mod(5)
      },
      direct: {
        a: abs(-5),
        b: rotate(reverse(map(filter([1, -2, 3], is_pos), inc)), 1),
        c: fold(filter_ctx(map_ctx([1, 2, 3], 10, add_ctx), 11, is_gt), 0, sum2),
        d: cycle(interleave(slice(concat([1, 2], [3, 4]), 1, 3), [9, 8]), 5),
        e: at_or([10, 20, 30], 1, -1),
        f: contains([10, 20, 30], 20),
        g: scan(zip_with([1, 2], [3, 4], sum2), 0, sum2),
        h: math.mod(inc(7), 5)
      }
    },
    actions: []
  }
}
`;
  const cEq = check(equivSrc, refCtx);
  assert.equal(cEq.status, "valid", JSON.stringify(cEq.diagnostics));
  const pEq = plan(cEq, "eq", null, null);
  assert.equal(pEq.ok, true);
  if (pEq.ok) {
    const st = pEq.state as { piped: unknown; direct: unknown };
    assert.deepEqual(st.piped, st.direct);
  }
});

test("F02: format() preserves precedence in all contexts, control escapes, and GBNF alignment", () => {
  // Exact probes from Lucy's independent review
  const cases: { src: string; expected: unknown }[] = [
    {
      src: `fn id(x: num) -> num { x }\non go() -> { state: num, actions: list<action> } { { state: (1 |> id()) + 2, actions: [] } }`,
      expected: 3,
    },
    {
      src: `fn box(x: num) -> { v: num } { { v: x } }\non go() -> { state: num, actions: list<action> } { { state: (1 |> box()).v, actions: [] } }`,
      expected: 1,
    },
    {
      src: `fn add1(x: num) -> num { x + 1 }\non go() -> { state: num, actions: list<action> } { { state: -(1 |> add1()), actions: [] } }`,
      expected: -2,
    },
    {
      src: `fn neg(b: bool) -> bool { !b }\non go() -> { state: bool, actions: list<action> } { { state: !(false |> neg()), actions: [] } }`,
      expected: false,
    },
    {
      src: `on go() -> { state: num, actions: list<action> } { { state: -(-1), actions: [] } }`,
      expected: 1,
    },
    {
      src: `on go() -> { state: num, actions: list<action> } { { state: (if true { { v: 7 } } else { { v: 8 } }).v, actions: [] } }`,
      expected: 7,
    },
    {
      src: `fn add(a: num, b: num) -> num { a + b }\non go() -> { state: num, actions: list<action> } { { state: (if true { 2 } else { 3 }) |> add((1 |> add(4))), actions: [] } }`,
      expected: 7,
    },
    {
      // Backspace \u0008, formfeed \u000c, NUL \u0000, DEL \u007f, quotes, backslashes, emoji
      src: `on go() -> { state: text, actions: list<action> } { { state: "\\u0008\\u000c\\u0000\\u007f\\n\\t\\"\\\\\\u{1F3B5}", actions: [] } }`,
      expected: "\u0008\u000c\u0000\u007f\n\t\"\\🎵",
    },
  ];

  for (const tc of cases) {
    const c1 = check(tc.src, refCtx);
    assert.equal(c1.status, "valid", JSON.stringify(c1.diagnostics));
    const p1 = plan(c1, "go", null, null);
    assert.equal(p1.ok, true);
    if (p1.ok) assert.deepEqual(p1.state, tc.expected);

    const fmt1 = format(c1.ast!);
    const c2 = check(fmt1, refCtx);
    assert.equal(c2.status, "valid", `Reparse failed for:\n${fmt1}\n${JSON.stringify(c2.diagnostics)}`);
    const p2 = plan(c2, "go", null, null);
    assert.equal(p2.ok, true);
    if (p2.ok) assert.deepEqual(p2.state, tc.expected);

    // Formatting is idempotent
    assert.equal(format(c2.ast!), fmt1);
  }

  // Round-trip all valid example programs
  for (const file of fs.readdirSync("examples").filter((f) => f.endsWith(".simon") && !f.includes("incomplete"))) {
    const src = fs.readFileSync(`examples/${file}`, "utf8");
    const manifest = file.startsWith("demo_")
      ? CONSOLE_MANIFEST
      : file.includes("exhibit")
        ? createExhibitHost().manifest
        : REFERENCE_MANIFEST;
    const c1 = check(src, { manifest, libraries: ALL_STD_LIBRARIES });
    assert.equal(c1.status, "valid", `${file}: ${JSON.stringify(c1.diagnostics)}`);
    const fmt = format(c1.ast!);
    const c2 = check(fmt, { manifest, libraries: ALL_STD_LIBRARIES });
    assert.equal(c2.status, "valid", `${file} reformat failed: ${JSON.stringify(c2.diagnostics)}`);
  }

  // GBNF structural checks: capability calls excluded from pipe-target, pure calls allowed, empty record update excluded
  const gbnf = exportGbnf(REFERENCE_MANIFEST, [STD_MATH]);
  const pipeTargetLine = gbnf.split("\n").find((l) => l.startsWith("pipe-target ::=")) ?? "";
  assert.equal(pipeTargetLine.includes("cap-call"), false);
  assert.ok(pipeTargetLine.includes("pure-call"));
  const recLitLine = gbnf.split("\n").find((l) => l.startsWith("record-lit ::=")) ?? "";
  assert.ok(recLitLine.includes('".." ident ws "," ws record-fields ws "}"'));
  const gbnfNoLib = exportGbnf(REFERENCE_MANIFEST, []);
  assert.equal(gbnfNoLib.split("\n").find((l) => l.startsWith("pipe-target ::=")), "pipe-target ::= fn-call");
});

test("F03: PureLibrary boundary rejects type mismatches, non-finite nested values, accessors/cycles, metering bypass, and stock overflows", () => {
  // 1. Stock stdlib overflow probes (must fail even if compared or discarded)
  const stockOverflowPrograms = [
    `on go() -> { state: bool, actions: list<action> } { let m = gfx.mat_rotate(1e308)\n { state: m.a != m.a, actions: [] } }`,
    `fn pos(p: { x: num, y: num }) -> bool { p.x > 0 }\non go() -> { state: bool, actions: list<action> } { let pt = gfx.mat_scale(1e308, 1) |> gfx.mat_mul(gfx.mat_scale(1e308, 1)) |> gfx.apply_pt({ x: 1, y: 0 })\n { state: pos(pt), actions: [] } }`,
    `on go() -> { state: num, actions: list<action> } { { state: rand.int(42, -1e308, 1e308).value, actions: [] } }`,
    `on go() -> { state: num, actions: list<action> } { { state: rand.next(1e308).value, actions: [] } }`,
    `on go() -> { state: num, actions: list<action> } { { state: music.step_to_hz(100000, "12-edo"), actions: [] } }`,
    `on go() -> { state: num, actions: list<action> } { { state: music.transpose(0.5, 1), actions: [] } }`,
    `on go() -> { state: num, actions: list<action> } { { state: music.scale_degree(0, [0, 2.5], 1), actions: [] } }`,
  ];
  for (const src of stockOverflowPrograms) {
    const c = check(src, { manifest: REFERENCE_MANIFEST, libraries: [STD_GFX, STD_RAND, STD_MUSIC] });
    assert.equal(c.status, "valid", JSON.stringify(c.diagnostics));
    const p = plan(c, "go", null, null);
    assert.equal(p.ok, false, `Expected failure for stock overflow probe: ${src}`);
  }

  // music.scale_degree_edo wraps at explicit octave_steps
  const cEdo = check(
    `on go() -> { state: num, actions: list<action> } { { state: music.scale_degree_edo(0, [0, 3, 6], 19, 4), actions: [] } }`,
    { manifest: REFERENCE_MANIFEST, libraries: [STD_MUSIC] }
  );
  const pEdo = plan(cEdo, "go", null, null);
  assert.equal(pEdo.ok, true);
  if (pEdo.ok) assert.equal(pEdo.state, 22);

  // 2. Malicious / buggy custom PureLibrary contracts
  const badLib: PureLibrary = {
    id: "bad.lib",
    version: "1",
    functions: [
      { name: "bad.bool", library: "bad.lib", version: "1", params: [], returnType: TYPE_BOOL, summary: "", impl: () => 1 as unknown as boolean },
      {
        name: "bad.getter",
        library: "bad.lib",
        version: "1",
        params: [],
        returnType: typeRecord({ x: TYPE_NUM }),
        summary: "",
        impl: () => Object.defineProperty({}, "x", { enumerable: true, get: () => 1 }) as never,
      },
      {
        name: "bad.cycle",
        library: "bad.lib",
        version: "1",
        params: [],
        returnType: typeList(TYPE_NUM),
        summary: "",
        impl: () => {
          const a: unknown[] = [];
          a.push(a);
          return a as never;
        },
      },
      {
        name: "bad.action",
        library: "bad.lib",
        version: "1",
        params: [],
        returnType: typeRecord({ x: TYPE_NUM }),
        summary: "",
        impl: () => ({ __simon: "action", capability: "turtle.forward", version: "1", effect: "graphics", args: [10] }) as never,
      },
      {
        name: "bad.negfuel",
        library: "bad.lib",
        version: "1",
        params: [],
        returnType: TYPE_NUM,
        summary: "",
        impl: (_args, ctx) => {
          ctx.burnFuel(-100);
          return 1;
        },
      },
      {
        name: "bad.nanalloc",
        library: "bad.lib",
        version: "1",
        params: [],
        returnType: TYPE_NUM,
        summary: "",
        impl: (_args, ctx) => {
          ctx.alloc(Number.NaN);
          return 1;
        },
      },
      {
        name: "bad.dag",
        library: "bad.lib",
        version: "1",
        params: [],
        returnType: typeList(typeList(TYPE_TEXT)),
        summary: "",
        impl: () => {
          const leaf = new Array(200).fill("abcdef");
          return new Array(200).fill(leaf) as never;
        },
      },
    ],
  };
  const badCtx = { manifest: REFERENCE_MANIFEST, libraries: [badLib] };
  const badExpectations: [string, string, string][] = [
    [`on go() -> { state: bool, actions: list<action> } { { state: bad.bool(), actions: [turtle.forward(10)] } }`, "PURE_LIB_CONTRACT_VIOLATION", "bad.bool"],
    [`on go() -> { state: num, actions: list<action> } { { state: bad.getter().x, actions: [] } }`, "ACCESSOR_FORBIDDEN", "bad.getter"],
    [`on go() -> { state: num, actions: list<action> } { { state: len(bad.cycle()), actions: [] } }`, "CYCLIC_INPUT", "bad.cycle"],
    [`on go() -> { state: num, actions: list<action> } { { state: bad.action().x, actions: [] } }`, "NESTED_ACTION_FORBIDDEN", "bad.action"],
    [`on go() -> { state: num, actions: list<action> } { { state: bad.negfuel(), actions: [] } }`, "INVALID_METERING", "bad.negfuel"],
    [`on go() -> { state: num, actions: list<action> } { { state: bad.nanalloc(), actions: [] } }`, "INVALID_METERING", "bad.nanalloc"],
    [`on go() -> { state: num, actions: list<action> } { { state: len(bad.dag()), actions: [] } }`, "PURE_LIB_OUTPUT_TOO_LARGE", "bad.dag"],
  ];
  for (const [src, code, label] of badExpectations) {
    const c = check(src, badCtx);
    assert.equal(c.status, "valid", `${label}: ${JSON.stringify(c.diagnostics)}`);
    const p = plan(c, "go", null, null);
    assert.equal(p.ok, false, `${label} should fail`);
    if (!p.ok) assert.equal(p.error.code, code, `${label} expected ${code}, got ${p.error.code}`);
  }

  // 3. Preflight resource limits & allocation accounting in stdlib
  const cJoin = check(`on go() -> { state: text, actions: list<action> } { { state: text.join(["aaaa", "bbbb"], "--"), actions: [] } }`, {
    manifest: REFERENCE_MANIFEST,
    libraries: [STD_TEXT],
  });
  const pJoin = plan(cJoin, "go", null, null, { maxStringLength: 8 });
  assert.equal(pJoin.ok, false);
  if (!pJoin.ok) assert.equal(pJoin.error.code, "STRING_TOO_LONG");

  const cSplit = check(`on go() -> { state: num, actions: list<action> } { { state: len(text.split("a,b,c,d", ",")), actions: [] } }`, {
    manifest: REFERENCE_MANIFEST,
    libraries: [STD_TEXT],
  });
  const pSplit = plan(cSplit, "go", null, null, { maxListLength: 3 });
  assert.equal(pSplit.ok, false);
  if (!pSplit.ok) assert.equal(pSplit.error.code, "LIST_TOO_LONG");

  const cBez = check(`on go() -> { state: num, actions: list<action> } { { state: len(gfx.bezier_pts({x:0,y:0},{x:1,y:1},{x:2,y:2},{x:3,y:3}, 10)), actions: [] } }`, {
    manifest: REFERENCE_MANIFEST,
    libraries: [STD_GFX],
  });
  const pBez = plan(cBez, "go", null, null, { maxListLength: 5 });
  assert.equal(pBez.ok, false);
  if (!pBez.ok) assert.equal(pBez.error.code, "LIST_TOO_LONG");

  // Constant record constructors charge allocations
  const cConst = check(`on go() -> { state: num, actions: list<action> } { { state: gfx.mat_id().a + time.rat(1, 2).n, actions: [] } }`, {
    manifest: REFERENCE_MANIFEST,
    libraries: [STD_GFX, STD_TIME],
  });
  const pConst = plan(cConst, "go", null, null);
  assert.equal(pConst.ok, true);
  if (pConst.ok) assert.ok(pConst.metrics.allocationsUsed >= 2);

  // Defense-in-depth: exportBoundedJsonWithBudget rejects non-finite numbers
  assert.throws(
    () => exportBoundedJsonWithBudget(Number.NaN, { bytes: 0, maxBytes: 1024, errorCode: "STATE_TOO_LARGE" }, DEFAULT_LIMITS.maxNesting),
    (err: { code?: string }) => err.code === "NON_FINITE_NUMBER"
  );
});

test("F05: exhibit enforces strict #rrggbb hex_color contract at check, plan, host run, and SVG/DOM", () => {
  const host = createExhibitHost();
  const ctx = { manifest: host.manifest, libraries: ALL_STD_LIBRARIES };
  const badColors = ['a" b="c', "<script>", "red", "#fff", "#gggggg", "#1234567"];

  for (const bad of badColors) {
    // 1. Static literal rejected by check() for gfx.segment and anim.keyframe
    const cSeg = check(`on go() -> list<action> { [gfx.segment(0, 0, 10, 10, ${JSON.stringify(bad)}, 2)] }`, ctx);
    assert.equal(cSeg.status, "invalid", `Expected check invalid for segment color ${bad}`);
    assert.ok(
      cSeg.diagnostics[0]?.code === "CAPABILITY_ARG_FORMAT" || cSeg.diagnostics[0]?.code === "CAPABILITY_ARG_TOO_LONG",
      `Unexpected diagnostic code ${cSeg.diagnostics[0]?.code}`
    );

    const cKf = check(`on go() -> list<action> { [anim.keyframe(0, 1, 0, 0, 1, 0, ${JSON.stringify(bad)})] }`, ctx);
    assert.equal(cKf.status, "invalid", `Expected check invalid for keyframe color ${bad}`);
    assert.ok(
      cKf.diagnostics[0]?.code === "CAPABILITY_ARG_FORMAT" || cKf.diagnostics[0]?.code === "CAPABILITY_ARG_TOO_LONG",
      `Unexpected diagnostic code ${cKf.diagnostics[0]?.code}`
    );

    // 2. Dynamic string rejected by plan()
    const cDyn = check(`on go(e: { c: text }) -> list<action> { [gfx.segment(0, 0, 10, 10, e.c, 2)] }`, ctx);
    assert.equal(cDyn.status, "valid");
    const pDyn = plan(cDyn, "go", { c: bad }, null);
    assert.equal(pDyn.ok, false, `Expected plan failure for dynamic color ${bad}`);

    // 3. Forged plan bypassing checker/planner rejected by host run() with zero mutation
    const h2 = createExhibitHost();
    const outcome = run(
      {
        ok: true,
        actions: [{ capability: "gfx.segment", version: "1", args: [0, 0, 10, 10, bad, 2] }],
      },
      h2.manifest,
      h2.grants,
      h2.executors
    );
    assert.equal(outcome.status, "invalid_plan");
    assert.equal(outcome.executedCount, 0);
    assert.equal(h2.segments.length, 0);
  }

  // Valid #rrggbb renders clean SVG containing only svg, rect, and line elements
  const goodHost = createExhibitHost();
  const okOutcome = run(
    {
      ok: true,
      actions: [{ capability: "gfx.segment", version: "1", args: [0, 0, 10, 20, "#33aaFF", 2] }],
    },
    goodHost.manifest,
    goodHost.grants,
    goodHost.executors
  );
  assert.equal(okOutcome.status, "ok");
  const svg = goodHost.toSvg();
  assert.ok(svg.includes('stroke="#33aaFF"'));
  assert.equal(svg.includes('b="c"'), false);

  // Static source safety check: exhibit/demo.ts has zero innerHTML and no duplicated DEFAULT_SOURCE
  const demoSrc = fs.readFileSync("exhibit/demo.ts", "utf8");
  assert.equal(demoSrc.includes("innerHTML"), false);
  assert.equal(demoSrc.includes("DEFAULT_SOURCE"), false);
  assert.ok(demoSrc.includes('from "../examples/exhibit_cross_media.simon"'));

  // Bundle contains authoritative source
  const bundleSrc = fs.readFileSync("exhibit/demo.bundle.js", "utf8");
  assert.ok(bundleSrc.includes("explicit onset/rest"));
});

