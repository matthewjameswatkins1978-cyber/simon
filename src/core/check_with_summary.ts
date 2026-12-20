import { checkAstCore, checkCore } from "./checker.js";
import { computeFunctionSummaries } from "./summary.js";
import { CheckedProgram, Context, Program } from "./types.js";

export function check(source: string, context: Context): CheckedProgram {
  return checkCore(source, context, computeFunctionSummaries);
}

export function checkAst(
  ast: Program,
  source: string,
  syntax: "canonical" | "compact",
  context: Context,
  precomputedRevision?: string
): CheckedProgram {
  return checkAstCore(ast, source, syntax, context, precomputedRevision, computeFunctionSummaries);
}
