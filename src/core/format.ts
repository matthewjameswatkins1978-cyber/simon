import { BlockExpr, Expr, Pattern, Program, TypeExpr } from "./types.js";

function fmtType(t: TypeExpr): string {
  switch (t.kind) {
    case "NamedType":
      return t.name;
    case "ListType":
      return `list<${fmtType(t.item)}>`;
    case "GenericType":
      return `${t.name}<${t.args.map(fmtType).join(", ")}>`;
    case "RecordType":
      return `{ ${t.fields.map((f) => `${f.name}: ${fmtType(f.typeExpr)}`).join(", ")} }`;
  }
}

function fmtPattern(p: Pattern): string {
  switch (p.kind) {
    case "WildcardPat":
      return "_";
    case "IdentPat":
      return p.name;
    case "LitPat":
      return typeof p.value === "string" ? formatTextLit(p.value) : String(p.value);
    case "RecordPat":
      if (p.fields.length === 0) return "{}";
      return `{ ${p.fields
        .map((f) =>
          f.shorthand || (f.pattern.kind === "IdentPat" && f.pattern.name === f.name)
            ? f.name
            : `${f.name}: ${fmtPattern(f.pattern)}`
        )
        .join(", ")} }`;
    case "VariantPat": {
      const head = p.qualifier ? `${p.qualifier}.${p.tag}` : p.tag;
      if (p.positional) return `${head}(${fmtPattern(p.positional)})`;
      if (p.fields.length === 0) return head;
      return `${head} { ${p.fields
        .map((f) =>
          f.shorthand || (f.pattern.kind === "IdentPat" && f.pattern.name === f.name)
            ? f.name
            : `${f.name}: ${fmtPattern(f.pattern)}`
        )
        .join(", ")} }`;
    }
  }
}

function formatTextLit(s: string): string {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    const code = s.charCodeAt(i);
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (code < 0x20 || code === 0x7f) {
      out += `\\u${code.toString(16).padStart(4, "0")}`;
    } else {
      out += ch;
    }
  }
  return out + '"';
}

function wrapIf(e: Expr, indent: number, cond: boolean): string {
  const s = fmtExpr(e, indent);
  return cond ? `(${s})` : s;
}

export function formatExpr(e: Expr): string {
  return fmtExpr(e, 0);
}

function fmtExpr(e: Expr, indent: number): string {
  switch (e.kind) {
    case "NumLit":
      return String(e.value);
    case "RatLit":
      return e.raw;
    case "RangeExpr": {
      const needs = (x: Expr) =>
        x.kind === "IfExpr" ||
        x.kind === "PipeExpr" ||
        x.kind === "RangeExpr" ||
        x.kind === "TimedExpr" ||
        (x.kind === "BinaryExpr" &&
          (x.op === "==" || x.op === "!=" || x.op === "<" || x.op === "<=" || x.op === ">" || x.op === ">=" || x.op === "&&" || x.op === "||"));
      return `${wrapIf(e.start, indent, needs(e.start))}..${wrapIf(e.end, indent, needs(e.end))}`;
    }
    case "TimedExpr": {
      const needs = (x: Expr) =>
        x.kind === "IfExpr" ||
        x.kind === "PipeExpr" ||
        x.kind === "TimedExpr" ||
        (x.kind === "BinaryExpr" &&
          (x.op === "==" || x.op === "!=" || x.op === "<" || x.op === "<=" || x.op === ">" || x.op === ">=" || x.op === "&&" || x.op === "||"));
      return `${wrapIf(e.value, indent, needs(e.value))} @ ${wrapIf(e.duration, indent, needs(e.duration))}`;
    }
    case "BoolLit":
      return e.value ? "true" : "false";
    case "TextLit":
      return formatTextLit(e.value);
    case "UnitLit":
      return "()";
    case "Ident":
      return e.name;
    case "HoleExpr":
      return `?${e.name}`;
    case "ListLit":
      return `[${e.items.map((it) => fmtExpr(it, indent)).join(", ")}]`;
    case "RecordLit":
      if (e.fields.length === 0) return "{}";
      return `{ ${e.fields
        .map((f) => (f.shorthand || (f.value.kind === "Ident" && f.value.name === f.name) ? f.name : `${f.name}: ${fmtExpr(f.value, indent)}`))
        .join(", ")} }`;
    case "RecordUpdateExpr":
      return `{ ..${e.base.name}, ${e.fields
        .map((f) => (f.shorthand || (f.value.kind === "Ident" && f.value.name === f.name) ? f.name : `${f.name}: ${fmtExpr(f.value, indent)}`))
        .join(", ")} }`;
    case "PipeExpr": {
      const left = wrapIf(e.left, indent, e.left.kind === "IfExpr");
      const target = wrapIf(e.target, indent, e.target.kind === "PipeExpr" || e.target.kind === "IfExpr");
      return `${left} |> ${target}`;
    }
    case "FieldAccess": {
      const needsParens =
        e.target.kind === "IfExpr" ||
        e.target.kind === "BinaryExpr" ||
        e.target.kind === "UnaryExpr" ||
        e.target.kind === "PipeExpr" ||
        e.target.kind === "RangeExpr" ||
        e.target.kind === "TimedExpr";
      return `${wrapIf(e.target, indent, needsParens)}.${e.field}`;
    }
    case "UnaryExpr": {
      const needsParens =
        e.operand.kind === "PipeExpr" ||
        e.operand.kind === "IfExpr" ||
        e.operand.kind === "UnaryExpr" ||
        e.operand.kind === "RangeExpr" ||
        e.operand.kind === "TimedExpr";
      return `${e.op}${wrapIf(e.operand, indent, needsParens)}`;
    }
    case "BinaryExpr": {
      const left = wrapIf(e.left, indent, e.left.kind === "PipeExpr" || e.left.kind === "IfExpr");
      const right = wrapIf(e.right, indent, e.right.kind === "PipeExpr" || e.right.kind === "IfExpr");
      return `(${left} ${e.op} ${right})`;
    }
    case "IfExpr":
      return `if ${fmtExpr(e.cond, indent)} ${fmtBlock(e.thenBranch, indent)} else ${fmtBlock(e.elseBranch, indent)}`;
    case "CallExpr": {
      const allArgs = [
        ...e.args.map((a) => fmtExpr(a, indent)),
        ...(e.namedArgs ?? []).map((na) => `${na.name}: ${fmtExpr(na.value, indent)}`),
      ];
      return `${e.callee}(${allArgs.join(", ")})`;
    }
    case "CapCallExpr": {
      const allArgs = [
        ...e.args.map((a) => fmtExpr(a, indent)),
        ...(e.namedArgs ?? []).map((na) => `${na.name}: ${fmtExpr(na.value, indent)}`),
      ];
      return `${e.capability}(${allArgs.join(", ")})`;
    }
    case "VariantCtorExpr": {
      const head = e.qualifier ? `${e.qualifier}.${e.tag}` : e.tag;
      if (e.fields.length === 0) return `${head} {}`;
      return `${head} { ${e.fields
        .map((f) => (f.shorthand || (f.value.kind === "Ident" && f.value.name === f.name) ? f.name : `${f.name}: ${fmtExpr(f.value, indent)}`))
        .join(", ")} }`;
    }
    case "MatchExpr": {
      const pad = "  ".repeat(indent + 1);
      const closePad = "  ".repeat(indent);
      const scrut = wrapIf(e.scrutinee, indent, e.scrutinee.kind === "VariantCtorExpr");
      const arms = e.arms.map((a) => {
        const bodyStr = a.exprBody && a.body.lets.length === 0 ? fmtExpr(a.body.result, indent + 1) : fmtBlock(a.body, indent + 1);
        return `${pad}${fmtPattern(a.pattern)} => ${bodyStr}`;
      });
      return `match ${scrut} {\n${arms.join("\n")}\n${closePad}}`;
    }
  }
}

function fmtBlock(b: BlockExpr, indent: number): string {
  const pad = "  ".repeat(indent + 1);
  const closePad = "  ".repeat(indent);
  const lines: string[] = ["{"];
  for (const l of b.lets) {
    const lhs = l.pattern ? fmtPattern(l.pattern) : l.name;
    lines.push(`${pad}let ${lhs} = ${fmtExpr(l.value, indent + 1)}`);
  }
  lines.push(`${pad}${fmtExpr(b.result, indent + 1)}`);
  lines.push(`${closePad}}`);
  return lines.join("\n");
}

export function format(program: Program): string {
  const parts: string[] = [];
  if (program.moduleDecl) {
    const ver = program.moduleDecl.version !== undefined ? ` version ${formatTextLit(program.moduleDecl.version)}` : "";
    parts.push(`module ${program.moduleDecl.moduleId}${ver}`);
  }
  if (program.imports && program.imports.length > 0) {
    const impLines = program.imports.map((imp) => {
      let line = `import ${imp.moduleId}`;
      if (imp.hashPin !== undefined) line += ` @ ${formatTextLit(imp.hashPin)}`;
      if (imp.alias !== undefined) line += ` as ${imp.alias}`;
      if (imp.items && imp.items.length > 0) {
        const itemsStr = imp.items
          .map((it) => (it.alias !== undefined ? `${it.name} as ${it.alias}` : it.name))
          .join(", ");
        line += ` { ${itemsStr} }`;
      }
      return line;
    });
    parts.push(impLines.join("\n"));
  }
  for (const ta of program.typeAliases) {
    const exp = ta.exported ? "export " : "";
    parts.push(`${exp}type ${ta.name} = ${fmtType(ta.typeExpr)}`);
  }
  for (const vd of program.variants ?? []) {
    const exp = vd.exported ? "export " : "";
    const ctors = vd.constructors
      .map((c) => (c.fields.length === 0 ? c.tag : `${c.tag} { ${c.fields.map((f) => `${f.name}: ${fmtType(f.typeExpr)}`).join(", ")} }`))
      .join(" | ");
    parts.push(`${exp}type ${vd.name} = ${ctors}`);
  }
  for (const fn of program.functions) {
    const exp = fn.exported ? "export " : "";
    const params = fn.params
      .map((p) => `${p.name}: ${fmtType(p.typeExpr)}${p.defaultValue ? ` = ${fmtExpr(p.defaultValue, 0)}` : ""}`)
      .join(", ");
    const bodyStr = fn.exprBody && fn.body.lets.length === 0 ? `= ${fmtExpr(fn.body.result, 0)}` : fmtBlock(fn.body, 0);
    parts.push(`${exp}fn ${fn.name}(${params}) -> ${fmtType(fn.returnType)} ${bodyStr}`);
  }
  for (const h of program.handlers) {
    const params = h.params.map((p) => `${p.name}: ${fmtType(p.typeExpr)}`).join(", ");
    const bodyStr = h.exprBody && h.body.lets.length === 0 ? `= ${fmtExpr(h.body.result, 0)}` : fmtBlock(h.body, 0);
    parts.push(`on ${h.event}(${params}) -> ${fmtType(h.returnType)} ${bodyStr}`);
  }
  return parts.join("\n\n") + "\n";
}
