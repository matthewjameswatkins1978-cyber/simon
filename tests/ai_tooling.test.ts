import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { encode as encodeCl100k } from "gpt-tokenizer/encoding/cl100k_base";
import { encode as encodeO200k } from "gpt-tokenizer/encoding/o200k_base";
import { BUILTINS, check, describe, exportGbnf, inspect } from "../src/core/index.js";
import { CONSOLE_MANIFEST, createExhibitHost, createManifest, REFERENCE_MANIFEST, TURTLE_CAPABILITIES } from "../src/host/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

test("describe() includes all built-ins, only active capabilities, and fits < 1500 tokens", () => {
  const turtleManifest = createManifest(TURTLE_CAPABILITIES);
  const turtleRef = describe({ manifest: turtleManifest });

  for (const b of BUILTINS) {
    assert.ok(turtleRef.includes(b.name), `describe() missing builtin ${b.name}`);
  }
  assert.ok(turtleRef.includes("turtle.forward"));
  assert.equal(turtleRef.includes("music.note"), false, "describe() leaked inactive capability");

  const fullRef = describe({ manifest: REFERENCE_MANIFEST });
  assert.ok(encodeO200k(fullRef).length < 1500);
  assert.ok(encodeCl100k(fullRef).length < 1500);

  // Verify inline example inside describe() checks and executes cleanly
  const match = turtleRef.match(/```simon\n([\s\S]*?)\n```/);
  assert.ok(match && match[1], "describe() must include a ```simon example");
  const cEx = check(match[1], { manifest: turtleManifest });
  assert.equal(cEx.status, "valid");
});

test("inspect() returns summary, capabilities, and offset-based node info", () => {
  const src = fs.readFileSync("examples/w1_turtle_star.simon", "utf8");
  const c = check(src, { manifest: REFERENCE_MANIFEST });
  const summary = inspect(c, { kind: "summary" }) as { status: string; functions: unknown[]; handlers: unknown[] };
  assert.equal(summary.status, "valid");
  assert.equal(summary.functions.length, 1);
  assert.equal(summary.handlers.length, 1);

  const caps = inspect(c, { kind: "capabilities" }) as { name: string }[];
  assert.deepEqual(
    caps.map((x) => x.name).sort(),
    ["turtle.color", "turtle.forward", "turtle.pen", "turtle.turn"]
  );

  const offset = src.indexOf("turtle.forward");
  const at = inspect(c, { kind: "at", offset }) as { type: string; scope: unknown[] } | null;
  assert.ok(at !== null);
  assert.equal(at.type, "action");
});

test("exportGbnf() dynamically includes active capabilities and grammar validity != semantic validity", () => {
  const turtleManifest = createManifest(TURTLE_CAPABILITIES);
  const gbnf = exportGbnf(turtleManifest);
  assert.ok(gbnf.includes('"turtle.forward"'));
  assert.equal(gbnf.includes('"music.note"'), false);

  // Syntactically valid (matches grammar) but semantically invalid (wrong arg type)
  const typeBroken = check(`on draw() -> list<action> { [turtle.turn("bad")] }`, { manifest: turtleManifest });
  assert.ok(typeBroken.ast !== null);
  assert.equal(typeBroken.status, "invalid");
  assert.equal(typeBroken.diagnostics[0]?.code, "TYPE_MISMATCH");
});

test("all example programs in examples/ check cleanly as expected", () => {
  const files = fs.readdirSync("examples").filter((f) => f.endsWith(".simon")).sort();
  assert.equal(files.length, 15);
  const exhibitHost = createExhibitHost();
  for (const f of files) {
    const src = fs.readFileSync(path.join("examples", f), "utf8");
    const c = f.includes("exhibit")
      ? check(src, { manifest: exhibitHost.manifest, libraries: ALL_STD_LIBRARIES })
      : f.startsWith("demo_")
        ? check(src, { manifest: CONSOLE_MANIFEST, libraries: ALL_STD_LIBRARIES })
        : check(src, { manifest: REFERENCE_MANIFEST });
    if (f.includes("incomplete")) {
      assert.equal(c.status, "incomplete", `${f} should be incomplete`);
    } else {
      assert.equal(c.status, "valid", `${f} failed: ${JSON.stringify(c.diagnostics)}`);
    }
  }
});
