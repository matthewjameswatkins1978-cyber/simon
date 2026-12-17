/**
 * Structured semantic operations workflow (SIMON-003 Section 9).
 * Built strictly on top of check(), inspect(), patchNode(), plan(), and run().
 */

import { check, isCheckedProgramAuthentic } from "../core/checker.js";
import { utf8ByteLength } from "../core/data.js";
import { describe } from "../core/describe.js";
import { plan } from "../core/eval.js";
import { inspect, patchNode } from "../core/inspect.js";
import { CheckedProgram, Context, typeToString } from "../core/types.js";
import { createCombinedReferenceHost, run } from "../host/index.js";

export function inspectComponents(checked: CheckedProgram) {
  return {
    status: checked.status,
    revision: checked.revision,
    summary: inspect(checked, { kind: "summary" }),
    holes: checked.holes.map((h) => ({
      nodeId: h.nodeId,
      name: h.name,
      expectedType: h.expectedType,
      span: h.span,
    })),
    functions: Array.from(checked.functions.values()).map((f) => ({
      name: f.name,
      returnType: typeToString(f.returnType),
      span: f.decl.span,
    })),
    handlers: Array.from(checked.handlers.values()).map((h) => ({
      event: h.event,
      mode: h.mode,
      span: h.decl.span,
    })),
  };
}

export function fillHole(
  checked: CheckedProgram,
  revision: string,
  holeName: string,
  replacementExpr: string,
  context: Context
) {
  const hole = checked.holes.find((h) => h.name === holeName);
  if (!hole) {
    return { ok: false as const, code: "UNKNOWN_HOLE", message: `No hole '?${holeName}' found` };
  }
  const patched = patchNode(checked, revision, hole.nodeId, replacementExpr);
  if (!patched.ok) return patched;
  const rechecked = check(patched.source, context);
  return {
    ok: true as const,
    patchChars: replacementExpr.length,
    fullSourceChars: patched.source.length,
    source: patched.source,
    checked: rechecked,
  };
}

export function replaceFunction(
  checked: CheckedProgram,
  revision: string,
  fnName: string,
  newFnSource: string,
  context: Context
) {
  if (!isCheckedProgramAuthentic(checked)) {
    return { ok: false as const, code: "UNVERIFIED_PROGRAM", message: "CheckedProgram not authentic" };
  }
  if (checked.revision !== revision) {
    return { ok: false as const, code: "STALE_REVISION", message: "Revision mismatch" };
  }
  const fn = checked.functions.get(fnName);
  if (!fn) {
    return { ok: false as const, code: "UNKNOWN_FUNCTION", message: `No function '${fnName}'` };
  }
  const span = fn.decl.span;
  const updated = checked.source.slice(0, span.start) + newFnSource + checked.source.slice(span.end);
  if (utf8ByteLength(updated) > checked.limits.maxSourceBytes) {
    return { ok: false as const, code: "SOURCE_TOO_LARGE", message: "Updated source exceeds maxSourceBytes" };
  }
  const rechecked = check(updated, context);
  return {
    ok: true as const,
    patchChars: newFnSource.length,
    fullSourceChars: updated.length,
    source: updated,
    checked: rechecked,
  };
}

export function runSemanticWorkflowDemo() {
  const host = createCombinedReferenceHost();
  const context: Context = { manifest: host.manifest };

  // 1. Discover language & capabilities
  const reference = describe(context);

  // 2. Construct incomplete program with typed hole
  const initialSource = `fn star_step(i: num) -> list<action> {
  let dist = 40 + (i % 4) * 15
  [turtle.forward(dist), turtle.turn(?angle)]
}

on draw(e: { steps: num }) -> list<action> {
  concat([turtle.pen(true), turtle.color("ink")], flatten(map(range(0, e.steps), star_step)))
}
`;
  const c1 = check(initialSource, context);

  // 3. Inspect semantic components
  const components = inspectComponents(c1);

  // 4. Modify specific semantic component (fill ?angle)
  const filled = fillHole(c1, c1.revision, "angle", "170", context);
  if (!filled.ok) throw new Error(filled.message);

  // 5. Verify modification & 6. Plan + Execute
  const proposed = plan(filled.checked, "draw", { steps: 4 }, null);
  const outcome = run(proposed, host.manifest, host.grants, host.executors);

  return {
    referenceChars: reference.length,
    initialStatus: c1.status,
    holeCount: components.holes.length,
    repairedStatus: filled.checked.status,
    patchChars: filled.patchChars,
    fullSourceChars: filled.fullSourceChars,
    planOk: proposed.ok,
    hostStatus: outcome.status,
    executedCount: outcome.executedCount,
  };
}
