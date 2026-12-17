import { BlockExpr, Expr, Program, TypeExpr } from "./types.js";

function fmtType(t: TypeExpr): string {
  switch (t.kind) {
    case "NamedType":
      return t.name;
    case "ListType":
      return `list<${fmtType(t.item)}>`;
    case "RecordType":
      return `{ ${t.fields.map((f) => `${f.name}: ${fmtType(f.typeExpr)}`).join(", ")} }`;
  }
}

function fmtExpr(e: Expr, indent: number): string {
  switch (e.kind) {
    case "NumLit":
      return String(e.value);
    case "BoolLit":
      return e.value ? "true" : "false";
    case "TextLit":
      return JSON.stringify(e.value);
    case "UnitLit":
      return "()";
    case "Ident":
      return e.name;
    case "HoleExpr":
      return `?${e.name}`;
    case "ListLit":
      return `[${e.items.map((it) => fmtExpr(it, indent)).join(", ")}]`;
    case "RecordLit":
      return `{ ${e.fields
        .map((f) => (f.shorthand || (f.value.kind === "Ident" && f.value.name === f.name) ? f.name : `${f.name}: ${fmtExpr(f.value, indent)}`))
        .join(", ")} }`;
    case "RecordUpdateExpr":
      return `{ ..${e.base.name}, ${e.fields
        .map((f) => (f.shorthand || (f.value.kind === "Ident" && f.value.name === f.name) ? f.name : `${f.name}: ${fmtExpr(f.value, indent)}`))
        .join(", ")} }`;
    case "PipeExpr":
      return `${fmtExpr(e.left, indent)} |> ${fmtExpr(e.target, indent)}`;
    case "FieldAccess": {
      const needsParens =
        e.target.kind === "IfExpr" || e.target.kind === "BinaryExpr" || e.target.kind === "UnaryExpr";
      const targetStr = fmtExpr(e.target, indent);
      return `${needsParens ? `(${targetStr})` : targetStr}.${e.field}`;
    }
    case "UnaryExpr":
      return `${e.op}${fmtExpr(e.operand, indent)}`;
    case "BinaryExpr":
      return `(${fmtExpr(e.left, indent)} ${e.op} ${fmtExpr(e.right, indent)})`;
    case "IfExpr":
      return `if ${fmtExpr(e.cond, indent)} ${fmtBlock(e.thenBranch, indent)} else ${fmtBlock(e.elseBranch, indent)}`;
    case "CallExpr":
      return `${e.callee}(${e.args.map((a) => fmtExpr(a, indent)).join(", ")})`;
    case "CapCallExpr":
      return `${e.capability}(${e.args.map((a) => fmtExpr(a, indent)).join(", ")})`;
  }
}

function fmtBlock(b: BlockExpr, indent: number): string {
  const pad = "  ".repeat(indent + 1);
  const closePad = "  ".repeat(indent);
  const lines: string[] = ["{"];
  for (const l of b.lets) {
    lines.push(`${pad}let ${l.name} = ${fmtExpr(l.value, indent + 1)}`);
  }
  lines.push(`${pad}${fmtExpr(b.result, indent + 1)}`);
  lines.push(`${closePad}}`);
  return lines.join("\n");
}

export function format(program: Program): string {
  const parts: string[] = [];
  for (const ta of program.typeAliases) {
    parts.push(`type ${ta.name} = ${fmtType(ta.typeExpr)}`);
  }
  for (const fn of program.functions) {
    const params = fn.params.map((p) => `${p.name}: ${fmtType(p.typeExpr)}`).join(", ");
    parts.push(`fn ${fn.name}(${params}) -> ${fmtType(fn.returnType)} ${fmtBlock(fn.body, 0)}`);
  }
  for (const h of program.handlers) {
    const params = h.params.map((p) => `${p.name}: ${fmtType(p.typeExpr)}`).join(", ");
    parts.push(`on ${h.event}(${params}) -> ${fmtType(h.returnType)} ${fmtBlock(h.body, 0)}`);
  }
  return parts.join("\n\n") + "\n";
}
