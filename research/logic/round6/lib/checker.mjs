// SIMON-LOGIC-006 prototype checker/linker for native modules, closed variants, match and typed holes.
// Independent research oracle; no production Simon imports.
import { createHash } from "node:crypto";
import { parseModule, countAstNodes } from "./syntax.mjs";

export const PRIMITIVES = {
  num: { kind: "num" },
  bool: { kind: "bool" },
  text: { kind: "text" },
  unit: { kind: "unit" },
  action: { kind: "action" },
  never: { kind: "never" },
  hole: { kind: "hole" },
};
export const T_NUM = PRIMITIVES.num;
export const T_TEXT = PRIMITIVES.text;
export const T_BOOL = PRIMITIVES.bool;
export const T_ACTION = PRIMITIVES.action;
export const T_HOLE = PRIMITIVES.hole;

export function sha256Text(text) {
  return "sha256:" + createHash("sha256").update(text, "utf8").digest("hex");
}
export function typeKey(t) {
  if (!t) return "hole";
  switch (t.kind) {
    case "list": return `list<${typeKey(t.item)}>`;
    case "record": return `{${Object.keys(t.fields).sort().map((k) => `${k}:${typeKey(t.fields[k])}`).join(",")}}`;
    case "variant": return `${t.builtin ? "builtin" : t.moduleId}#${t.name}${t.args?.length ? `<${t.args.map(typeKey).join(",")}>` : ""}`;
    default: return t.kind;
  }
}
export function typeToString(t) {
  if (!t) return "unknown";
  switch (t.kind) {
    case "list": return `list<${typeToString(t.item)}>`;
    case "record": return `{ ${Object.keys(t.fields).sort().map((k) => `${k}: ${typeToString(t.fields[k])}`).join(", ")} }`;
    case "variant":
      if (t.builtin) return `${t.name}<${t.args.map(typeToString).join(", ")}>`;
      return t.name;
    default: return t.kind;
  }
}
function isAssignable(from, to) {
  if (!from || !to) return true;
  if (from.kind === "hole" || to.kind === "hole" || from.kind === "never" || to.kind === "never") return true;
  if (from.kind !== to.kind) return false;
  if (from.kind === "list") return isAssignable(from.item, to.item);
  if (from.kind === "record") {
    const ak = Object.keys(from.fields), bk = Object.keys(to.fields);
    return ak.length === bk.length && bk.every((k) => k in from.fields && isAssignable(from.fields[k], to.fields[k]));
  }
  if (from.kind === "variant") return typeKey(from) === typeKey(to);
  return true;
}
function unify(a, b) {
  if (!a || a.kind === "hole" || a.kind === "never") return b;
  if (!b || b.kind === "hole" || b.kind === "never") return a;
  if (a.kind !== b.kind) return null;
  if (a.kind === "list") { const u = unify(a.item, b.item); return u ? { kind: "list", item: u } : null; }
  if (a.kind === "record") {
    const ak = Object.keys(a.fields), bk = Object.keys(b.fields);
    if (ak.length !== bk.length) return null;
    const fields = {};
    for (const k of ak) { if (!(k in b.fields)) return null; const u = unify(a.fields[k], b.fields[k]); if (!u) return null; fields[k] = u; }
    return { kind: "record", fields };
  }
  if (a.kind === "variant") return typeKey(a) === typeKey(b) ? a : null;
  return a;
}
function listType(item) { return { kind: "list", item }; }
function recordType(fields) { return { kind: "record", fields }; }
function builtinVariant(name, arg) {
  if (name === "Option") {
    return {
      kind: "variant", builtin: true, moduleId: "<builtin>", name: "Option", args: [arg],
      constructors: [
        { tag: "Some", fields: [{ name: "value", type: arg }] },
        { tag: "None", fields: [] },
      ],
    };
  }
  if (name === "Outcome") {
    return {
      kind: "variant", builtin: true, moduleId: "<builtin>", name: "Outcome", args: [arg],
      constructors: [
        { tag: "Ok", fields: [{ name: "value", type: arg }] },
        { tag: "Err", fields: [{ name: "message", type: T_TEXT }] },
      ],
    };
  }
  return null;
}
const DEFAULT_CAPABILITIES = {
  "ui.text": { params: [T_TEXT, T_TEXT], returnType: T_ACTION, effect: "ui" },
  "ui.badge": { params: [T_TEXT, T_TEXT, T_TEXT], returnType: T_ACTION, effect: "ui" },
  "ui.enable": { params: [T_TEXT, T_BOOL], returnType: T_ACTION, effect: "ui" },
  "turtle.turn": { params: [T_NUM], returnType: T_ACTION, effect: "graphics" },
  "turtle.forward": { params: [T_NUM], returnType: T_ACTION, effect: "graphics" },
  "music.tone": { params: [T_NUM, T_NUM, T_NUM], returnType: T_ACTION, effect: "audio" },
};
const BUILTINS = new Set(["len", "at", "concat", "abs", "num_to_text", "bool_to_text"]);

// ---------------- Pattern matrix usefulness/exhaustiveness ----------------
const WILD = { p: "wild" };
function patternFields(p, ctor) {
  return ctor.fields.map((f) => (p.fields && p.fields[f.name]) ? p.fields[f.name] : WILD);
}
function specialize(rows, ctor) {
  const out = [];
  for (const row of rows) {
    const head = row[0];
    if (head.p === "wild") {
      out.push([...ctor.fields.map(() => WILD), ...row.slice(1)]);
    } else if (head.p === "ctor" && head.tag === ctor.tag) {
      out.push([...patternFields(head, ctor), ...row.slice(1)]);
    }
  }
  return out;
}
export function isUseful(rows, types, q) {
  if (types.length === 0) return rows.length === 0;
  const t = types[0];
  const head = q[0];
  if (t.kind === "variant") {
    if (head.p === "wild") {
      for (const ctor of t.constructors) {
        const spec = specialize(rows, ctor);
        const fieldTypes = ctor.fields.map((f) => f.type);
        const qSpec = [...ctor.fields.map(() => WILD), ...q.slice(1)];
        if (isUseful(spec, [...fieldTypes, ...types.slice(1)], qSpec)) return true;
      }
      return false;
    }
    const ctor = t.constructors.find((c) => c.tag === head.tag);
    if (!ctor) return true; // invalid pattern treated as useful so typechecker owns the diagnostic
    const spec = specialize(rows, ctor);
    const qSpec = [...patternFields(head, ctor), ...q.slice(1)];
    return isUseful(spec, [...ctor.fields.map((f) => f.type), ...types.slice(1)], qSpec);
  }
  // primitives/records/actions: only wild patterns can occur in this column
  if (head.p !== "wild") return rows.length === 0;
  const restRows = rows.filter((r) => r[0].p === "wild").map((r) => r.slice(1));
  return isUseful(restRows, types.slice(1), q.slice(1));
}
export function findWitness(rows, types) {
  if (types.length === 0) return rows.length === 0 ? [] : null;
  const t = types[0];
  if (t.kind === "variant") {
    for (const ctor of t.constructors) {
      const spec = specialize(rows, ctor);
      const fieldTypes = ctor.fields.map((f) => f.type);
      const restTypes = types.slice(1);
      const w = findWitness(spec, [...fieldTypes, ...restTypes]);
      if (w !== null) {
        const n = ctor.fields.length;
        const fieldPats = w.slice(0, n);
        const restPats = w.slice(n);
        const fields = {};
        ctor.fields.forEach((f, i) => { fields[f.name] = fieldPats[i]; });
        return [{ p: "ctor", tag: ctor.tag, fields }, ...restPats];
      }
    }
    return null;
  }
  const restRows = rows.filter((r) => r[0].p === "wild").map((r) => r.slice(1));
  if (restRows.length === 0) return [{ p: "wild" }, ...types.slice(1).map(() => WILD)];
  const w = findWitness(restRows, types.slice(1));
  return w === null ? null : [WILD, ...w];
}
export function formatCanonicalPattern(p) {
  if (!p || p.p === "wild") return "_";
  const fields = Object.entries(p.fields ?? {});
  if (fields.length === 0) return p.tag;
  return `${p.tag} { ${fields.map(([k, v]) => `${k}: ${formatCanonicalPattern(v)}`).join(", ")} }`;
}

// ---------------- Module linking / checking ----------------
export function linkModules(moduleTableInput, entryId = null, options = {}) {
  const diagnostics = [];
  const holes = [];
  let holeNodeSeq = 0;
  const limits = { maxModules: 64, maxLinkBytes: 1_000_000, maxAstNodes: 50_000, maxImportDepth: 32, ...(options.limits ?? {}) };
  const capabilities = { ...DEFAULT_CAPABILITIES, ...(options.capabilities ?? {}) };
  const grants = options.grants ?? null;
  const addDiag = (code, message, moduleId, span, extra = {}) => diagnostics.push({ code, severity: "error", message, moduleId: moduleId ?? null, span: span ?? null, ...extra });
  const rawTable = moduleTableInput && typeof moduleTableInput === "object" ? moduleTableInput : {};
  const entries = new Map();
  for (const [id, raw] of Object.entries(rawTable)) {
    if (typeof raw === "string") entries.set(id, { source: raw });
    else if (raw && typeof raw === "object" && typeof raw.source === "string") entries.set(id, { ...raw });
    else addDiag("INVALID_MODULE_ENTRY", `Module '${id}' must be a source string or {source}`, id);
  }
  // Module-id / remote checks
  for (const id of entries.keys()) {
    if (id.includes("://") || id.startsWith("/") || id.includes("..") || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) {
      addDiag("REMOTE_IMPORT_FORBIDDEN", `Module id '${id}' must be a canonical local identifier; remote/path imports are forbidden`, id);
    }
  }
  if (entries.size > limits.maxModules) addDiag("MODULE_LIMIT_EXCEEDED", `Module count ${entries.size} exceeds maxModules (${limits.maxModules})`, null);

  const parsed = new Map();
  let totalBytes = 0, totalAstNodes = 0;
  for (const [id, ent] of entries.entries()) {
    const sourceBytes = Buffer.byteLength(ent.source, "utf8");
    totalBytes += sourceBytes;
    const parsedRes = parseModule(ent.source);
    const ast = parsedRes.ast;
    const astNodes = ast ? countAstNodes(ast) : 0;
    totalAstNodes += astNodes;
    const digest = sha256Text(ent.source);
    parsed.set(id, { id, source: ent.source, expectedDigest: ent.digest ?? null, ast, parseDiagnostics: parsedRes.diagnostics, digest, sourceBytes, astNodes });
    if (parsedRes.diagnostics.length > 0) for (const d of parsedRes.diagnostics) addDiag(d.code, d.message, id, d.span);
    if (ent.digest && ent.digest !== digest) addDiag("MODULE_HASH_MISMATCH", `Module '${id}' digest mismatch: expected ${ent.digest}, computed ${digest}`, id);
    if (ast?.id && ast.id !== id) addDiag("MODULE_ID_MISMATCH", `Module header '${ast.id}' does not match host id '${id}'`, id);
  }
  if (totalBytes > limits.maxLinkBytes) addDiag("MODULE_LIMIT_EXCEEDED", `Total link source bytes ${totalBytes} exceeds maxLinkBytes (${limits.maxLinkBytes})`, null);
  if (totalAstNodes > limits.maxAstNodes) addDiag("MODULE_LIMIT_EXCEEDED", `Total linked AST nodes ${totalAstNodes} exceeds maxAstNodes (${limits.maxAstNodes})`, null);

  // Import graph validation & cycle detection
  const importGraph = new Map();
  const importValidation = new Map();
  for (const [id, p] of parsed.entries()) {
    const deps = [];
    const aliases = new Map();
    const decls = p.ast?.imports ?? [];
    for (const imp of decls) {
      const targetId = imp.moduleId;
      if (targetId.includes("://") || targetId.startsWith("/") || targetId.includes("..")) {
        addDiag("REMOTE_IMPORT_FORBIDDEN", `Import '${targetId}' is remote/path-based; only host-resolved offline module ids are allowed`, id, imp.span);
        continue;
      }
      const target = parsed.get(targetId);
      if (!target) { addDiag("MODULE_NOT_FOUND", `Imported module '${targetId}' is not in the host-resolved module table`, id, imp.span); continue; }
      if (imp.alias) {
        if (aliases.has(imp.alias)) addDiag("DUPLICATE_IMPORT", `Duplicate import alias '${imp.alias}'`, id, imp.span);
        else aliases.set(imp.alias, { moduleId: targetId, symbols: new Set(), span: imp.span });
      }
      if (!imp.alias) addDiag("PARSE_ERROR", `Import of '${targetId}' requires explicit 'as <alias>'`, id, imp.span);
      if (imp.hashPin) {
        const pin = imp.hashPin.replace(/^sha256:/, "").toLowerCase();
        const hex = target.digest.slice("sha256:".length);
        if (!/^[0-9a-f]+$/.test(pin) || !hex.startsWith(pin)) {
          addDiag("MODULE_HASH_MISMATCH", `Import '${targetId}' hash pin '${imp.hashPin}' does not match module digest ${target.digest}`, id, imp.span);
        }
      }
      const seenSyms = new Set();
      for (const s of imp.symbols) {
        if (seenSyms.has(s.name)) addDiag("DUPLICATE_IMPORT_SYMBOL", `Duplicate imported symbol '${s.name}'`, id, s.span);
        seenSyms.add(s.name);
        if (imp.alias && aliases.has(imp.alias)) aliases.get(imp.alias).symbols.add(s.name);
      }
      if (!deps.includes(targetId)) deps.push(targetId);
    }
    importGraph.set(id, deps);
    importValidation.set(id, { aliases, decls });
  }
  // cycle DFS
  const color = new Map(), stack = [];
  let cyclesFound = false;
  function dfsCycle(id) {
    color.set(id, 1); stack.push(id);
    for (const dep of importGraph.get(id) ?? []) {
      if (!parsed.has(dep)) continue;
      if (color.get(dep) === 1) {
        const idx = stack.indexOf(dep);
        const cycle = [...stack.slice(idx), dep];
        addDiag("MODULE_CYCLE", `Import cycle detected: ${cycle.join(" -> ")}`, id);
        cyclesFound = true;
      } else if (!color.has(dep)) dfsCycle(dep);
    }
    stack.pop(); color.set(id, 2);
  }
  for (const id of parsed.keys()) if (!color.has(id)) dfsCycle(id);
  // import depth
  const depthMemo = new Map();
  function importDepth(id, seen = new Set()) {
    if (depthMemo.has(id)) return depthMemo.get(id);
    if (seen.has(id)) return 0;
    seen.add(id);
    let maxD = 0;
    for (const dep of importGraph.get(id) ?? []) if (parsed.has(dep)) maxD = Math.max(maxD, 1 + importDepth(dep, new Set(seen)));
    depthMemo.set(id, maxD);
    return maxD;
  }
  let maxImportDepthObserved = 0;
  for (const id of parsed.keys()) maxImportDepthObserved = Math.max(maxImportDepthObserved, importDepth(id));
  if (maxImportDepthObserved > limits.maxImportDepth) addDiag("MODULE_LIMIT_EXCEEDED", `Import depth ${maxImportDepthObserved} exceeds maxImportDepth (${limits.maxImportDepth})`, null);

  // topological dependency order
  const order = [];
  const visited = new Set();
  function visit(id) {
    if (visited.has(id)) return;
    visited.add(id);
    for (const dep of importGraph.get(id) ?? []) if (parsed.has(dep)) visit(dep);
    order.push(id);
  }
  for (const id of parsed.keys()) visit(id);

  const linked = new Map();
  const allCallEdges = [];
  const callCycleDiagnosed = new Set();

  function analyzeModule(p) {
    const id = p.id;
    const ast = p.ast;
    const mod = {
      id, source: p.source, digest: p.digest, sourceBytes: p.sourceBytes, astNodes: p.astNodes,
      ast, exports: { types: new Map(), functions: new Map() }, allDeclarationNames: new Set(),
      localTypes: new Map(), localTypeDecls: new Map(), localFns: new Map(), fnDecls: new Map(),
      imports: new Map(), ownRequiredCapabilities: new Set(), diagnostics: [], holes: [],
      exportSummary: null,
    };
    if (!ast) return mod;
    const modDiag = (code, message, span, extra = {}) => { diagnostics.push({ code, severity: "error", message, moduleId: id, span: span ?? null, ...extra }); mod.diagnostics.push(code); };
    // local declarations uniqueness
    for (const td of ast.types) {
      if (mod.localTypeDecls.has(td.name)) modDiag("DUPLICATE_TYPE", `Duplicate type '${td.name}'`, td.span);
      else mod.localTypeDecls.set(td.name, td);
      if (td.genericParams?.length) modDiag("USER_GENERICS_UNSUPPORTED", `User-defined generic type '${td.name}' is not supported; only Option<T>, Outcome<T>, list<T> are built in`, td.span);
      mod.allDeclarationNames.add(td.name);
    }
    for (const fn of ast.functions) {
      if (BUILTINS.has(fn.name)) modDiag("RESERVED_NAME", `Function name '${fn.name}' is reserved`, fn.span);
      if (mod.fnDecls.has(fn.name)) modDiag("DUPLICATE_FUNCTION", `Duplicate function '${fn.name}'`, fn.span);
      else mod.fnDecls.set(fn.name, fn);
      mod.allDeclarationNames.add(fn.name);
    }
    // imported aliases: validate symbols against already-linked deps
    const importedTypesByAlias = new Map();
    const importedFnsByAlias = new Map();
    for (const [alias, info] of (importValidation.get(id)?.aliases ?? new Map()).entries()) {
      const target = linked.get(info.moduleId);
      const typesMap = new Map(), fnsMap = new Map();
      if (target) {
        for (const sym of info.symbols) {
          if (target.exports.types.has(sym)) typesMap.set(sym, target.exports.types.get(sym));
          else if (target.exports.functions.has(sym)) fnsMap.set(sym, target.exports.functions.get(sym));
          else if (target.allDeclarationNames.has(sym)) modDiag("PRIVATE_SYMBOL", `Imported symbol '${info.moduleId}.${sym}' is private (not exported)`, info.span);
          else modDiag("MODULE_EXPORT_NOT_FOUND", `Module '${info.moduleId}' has no exported symbol '${sym}'`, info.span);
        }
      }
      importedTypesByAlias.set(alias, typesMap);
      importedFnsByAlias.set(alias, fnsMap);
      mod.imports.set(alias, { moduleId: info.moduleId, symbols: new Set(info.symbols), types: typesMap, functions: fnsMap });
    }
    const resolveType = (te, visiting = new Set()) => {
      if (!te) return T_HOLE;
      if (te.kind === "NamedType") {
        const name = te.name;
        if (name in PRIMITIVES) return PRIMITIVES[name];
        if (name.includes(".")) {
          const [alias, sym] = name.split(".");
          const imp = mod.imports.get(alias);
          if (!imp) { modDiag("UNKNOWN_TYPE", `Unknown module alias or type '${name}'`, te.span); return T_HOLE; }
          if (imp.types.has(sym)) return imp.types.get(sym);
          if (imp.symbols.has(sym)) modDiag("IMPORT_KIND_MISMATCH", `'${alias}.${sym}' is a function, not a type`, te.span);
          else {
            const target = linked.get(imp.moduleId);
            if (target?.exports.types.has(sym)) modDiag("SYMBOL_NOT_IMPORTED", `Type '${alias}.${sym}' is exported but not in the explicit import list`, te.span);
            else if (target?.allDeclarationNames.has(sym)) modDiag("PRIVATE_SYMBOL", `Type '${alias}.${sym}' is private (not exported)`, te.span);
            else modDiag("UNKNOWN_TYPE", `Unknown imported type '${name}'`, te.span);
          }
          return T_HOLE;
        }
        if (mod.localTypes.has(name)) return mod.localTypes.get(name);
        const decl = mod.localTypeDecls.get(name);
        if (!decl) { modDiag("UNKNOWN_TYPE", `Unknown type '${name}'`, te.span); return T_HOLE; }
        if (visiting.has(name)) { modDiag("RECURSIVE_TYPE", `Recursive type/variant declaration '${name}' is forbidden`, te.span); return T_HOLE; }
        visiting.add(name);
        let resolved;
        if (decl.constructors) {
          const seenTags = new Set();
          const ctors = [];
          for (const c of decl.constructors) {
            if (seenTags.has(c.tag)) { modDiag("DUPLICATE_CONSTRUCTOR", `Duplicate constructor '${c.tag}' in variant '${name}'`, c.span); continue; }
            seenTags.add(c.tag);
            const fields = [];
            const seenFields = new Set();
            for (const f of c.fields) {
              if (seenFields.has(f.name)) { modDiag("DUPLICATE_FIELD", `Duplicate field '${f.name}' in constructor '${c.tag}'`, f.span); continue; }
              seenFields.add(f.name);
              fields.push({ name: f.name, type: resolveType(f.typeExpr, visiting) });
            }
            ctors.push({ tag: c.tag, fields, span: c.span });
          }
          resolved = { kind: "variant", builtin: false, moduleId: id, name, args: [], constructors: ctors };
        } else {
          resolved = resolveType(decl.aliasType, visiting);
        }
        visiting.delete(name);
        mod.localTypes.set(name, resolved);
        return resolved;
      }
      if (te.kind === "GenericType") {
        if (te.name === "list" && te.args.length === 1) return listType(resolveType(te.args[0], visiting));
        if ((te.name === "Option" || te.name === "Outcome") && te.args.length === 1) return builtinVariant(te.name, resolveType(te.args[0], visiting));
        if (te.name.startsWith("list") || te.args.length > 0) { modDiag("USER_GENERICS_UNSUPPORTED", `User-defined generic type '${te.name}' is not supported; only Option<T>, Outcome<T>, list<T> are built in`, te.span); return T_HOLE; }
        return resolveType({ ...te, kind: "NamedType", name: te.name }, visiting);
      }
      if (te.kind === "RecordType") {
        const fields = {}, seen = new Set();
        for (const f of te.fields) {
          if (seen.has(f.name)) modDiag("DUPLICATE_FIELD", `Duplicate record field '${f.name}'`, f.span);
          seen.add(f.name);
          fields[f.name] = resolveType(f.typeExpr, visiting);
        }
        return recordType(fields);
      }
      return T_HOLE;
    };
    // resolve all local types (order-independent nonrecursive)
    for (const name of mod.localTypeDecls.keys()) if (!mod.localTypes.has(name)) resolveType({ kind: "NamedType", name, span: mod.localTypeDecls.get(name).span });
    // function signatures
    for (const fn of ast.functions) {
      const seenParams = new Set();
      const params = [];
      for (const p of fn.params) {
        if (seenParams.has(p.name)) modDiag("INVALID_PARAM", `Duplicate parameter '${p.name}'`, p.span);
        seenParams.add(p.name);
        params.push({ name: p.name, type: resolveType(p.typeExpr) });
      }
      const returnType = resolveType(fn.returnType);
      mod.localFns.set(fn.name, { name: fn.name, moduleId: id, exported: fn.exported, params, returnType, decl: fn });
    }
    const exportedTypeNames = new Set(ast.types.filter((t) => t.exported).map((t) => t.name));
    function containsPrivate(t, seen = new Set()) {
      if (!t) return false;
      if (t.kind === "variant") {
        if (!t.builtin && t.moduleId === id && !exportedTypeNames.has(t.name)) return true;
        if (seen.has(typeKey(t))) return false;
        seen.add(typeKey(t));
        return (t.args ?? []).some((a) => containsPrivate(a, seen)) || t.constructors.some((c) => c.fields.some((f) => containsPrivate(f.type, seen)));
      }
      if (t.kind === "list") return containsPrivate(t.item, seen);
      if (t.kind === "record") return Object.values(t.fields).some((f) => containsPrivate(f, seen));
      return false;
    }
    for (const [name, sig] of mod.localFns.entries()) {
      if (sig.exported && (sig.params.some((p) => containsPrivate(p.type)) || containsPrivate(sig.returnType))) {
        modDiag("PRIVATE_TYPE_IN_SIGNATURE", `Exported function '${name}' exposes a private local type`, sig.decl.span);
      }
    }
    for (const td of ast.types) {
      if (!td.exported) continue;
      const rt = mod.localTypes.get(td.name);
      if (containsPrivate(rt)) modDiag("PRIVATE_TYPE_IN_SIGNATURE", `Exported type '${td.name}' references a private local type`, td.span);
    }
    // populate exports
    for (const td of ast.types) if (td.exported) mod.exports.types.set(td.name, mod.localTypes.get(td.name));
    for (const [name, sig] of mod.localFns.entries()) if (sig.exported) mod.exports.functions.set(name, sig);
    // find candidate variant types for constructor resolution
    const candidateVariants = [];
    for (const t of mod.localTypes.values()) if (t.kind === "variant") candidateVariants.push(t);
    for (const imp of mod.imports.values()) for (const t of imp.types.values()) if (t.kind === "variant") candidateVariants.push(t);
    const variantOfName = (name) => {
      if (!name) return null;
      if (name.includes(".")) {
        const [alias, sym] = name.split(".");
        const imp = mod.imports.get(alias);
        const t = imp?.types.get(sym);
        return t?.kind === "variant" ? t : null;
      }
      const local = mod.localTypes.get(name);
      if (local?.kind === "variant") return local;
      for (const imp of mod.imports.values()) { const t = imp.types.get(name); if (t?.kind === "variant") return t; }
      return null;
    };
    function resolveVariantForTag(tag, expected, typeName, span, allowBuiltinName) {
      if (typeName) {
        const v = variantOfName(typeName);
        if (!v) { modDiag("UNKNOWN_CONSTRUCTOR", `Unknown variant type '${typeName}' for constructor '${tag}'`, span); return null; }
        if (!v.constructors.some((c) => c.tag === tag)) { modDiag("UNKNOWN_CONSTRUCTOR", `Variant '${v.name}' has no constructor '${tag}'`, span, { suggestions: v.constructors.map((c) => c.tag) }); return null; }
        return v;
      }
      if (expected?.kind === "variant" && expected.constructors.some((c) => c.tag === tag)) return expected;
      const matches = new Set();
      for (const v of candidateVariants) if (v.constructors.some((c) => c.tag === tag)) matches.add(v);
      if (matches.size === 1) return [...matches][0];
      if (matches.size > 1) {
        modDiag("AMBIGUOUS_CONSTRUCTOR", `Constructor '${tag}' is ambiguous across variant types: ${[...matches].map((v) => v.name).join(", ")}; add a type annotation or qualify the constructor`, span, { suggestions: [...matches].map((v) => `${v.name}.${tag} { ... }`) });
        return null;
      }
      if (["Some", "None", "Ok", "Err"].includes(tag) && expected?.kind !== "variant") {
        modDiag("MISSING_TYPE_CONTEXT", `Constructor '${tag}' requires an Option<T>/Outcome<T> type context`, span, { suggestions: ["annotate the function return/parameter type or use Type.Tag { ... } with an explicit built-in annotation context"] });
        return null;
      }
      if (allowBuiltinName) {
        modDiag("UNKNOWN_CONSTRUCTOR", `Unknown constructor '${tag}'`, span);
        return null;
      }
      modDiag("UNKNOWN_CONSTRUCTOR", `Unknown constructor '${tag}'`, span);
      return null;
    }
    function resolvePattern(pat, variantType, scope, bindings, patternDiag, topLevel = false) {
      if (pat.kind === "Wild") return { p: "wild" };
      if (pat.kind === "Bind") {
        if (bindings.has(pat.name)) patternDiag("DUPLICATE_PATTERN_BINDING", `Duplicate pattern binding '${pat.name}'`, pat.span);
        bindings.set(pat.name, variantType);
        return { p: "wild", bind: pat.name };
      }
      if (pat.kind === "IdentPattern") {
        if (pat.name === "_") return { p: "wild" };
        if (variantType.kind === "variant") {
          const ctor = variantType.constructors.find((c) => c.tag === pat.name);
          if (ctor) {
            const fields = {};
            for (const f of ctor.fields) fields[f.name] = { p: "wild" };
            return { p: "ctor", tag: ctor.tag, fields };
          }
        }
        if (topLevel) { patternDiag("UNKNOWN_CONSTRUCTOR", `Unknown constructor pattern '${pat.name}' for variant '${variantType.name ?? typeToString(variantType)}'`, pat.span); return { p: "wild" }; }
        if (bindings.has(pat.name)) patternDiag("DUPLICATE_PATTERN_BINDING", `Duplicate pattern binding '${pat.name}'`, pat.span);
        bindings.set(pat.name, variantType);
        return { p: "wild", bind: pat.name };
      }
      if (pat.kind === "CtorPattern") {
        if (pat.typeName) {
          const tv = variantOfName(pat.typeName);
          if (!tv) patternDiag("UNKNOWN_CONSTRUCTOR", `Pattern type '${pat.typeName}' is not a variant type`, pat.span);
          else if (variantType.kind === "variant" && typeKey(tv) !== typeKey(variantType)) patternDiag("PATTERN_TYPE_MISMATCH", `Pattern type '${pat.typeName}' does not match scrutinee type '${variantType.name}'`, pat.span);
        }
        if (variantType.kind !== "variant") { patternDiag("PATTERN_TYPE_MISMATCH", `Constructor pattern '${pat.tag}' requires a variant type`, pat.span); return { p: "wild" }; }
        const ctor = variantType.constructors.find((c) => c.tag === pat.tag);
        if (!ctor) {
          patternDiag("UNKNOWN_CONSTRUCTOR", `Variant '${variantType.name}' has no constructor '${pat.tag}'`, pat.span, { suggestions: variantType.constructors.map((c) => c.tag) });
          return { p: "wild" };
        }
        const fields = {};
        for (const f of ctor.fields) fields[f.name] = { p: "wild" };
        if (pat.fields !== null) {
          for (const fp of pat.fields) {
            const declared = ctor.fields.find((f) => f.name === fp.name);
            if (!declared) { patternDiag("UNKNOWN_FIELD", `Constructor '${pat.tag}' has no field '${fp.name}'`, fp.span, { suggestions: ctor.fields.map((f) => f.name) }); continue; }
            fields[fp.name] = resolvePattern(fp.pattern, declared.type, scope, bindings, patternDiag, false);
          }
        }
        return { p: "ctor", tag: ctor.tag, fields };
      }
      patternDiag("MALFORMED_PATTERN", "Unsupported pattern", pat.span);
      return { p: "wild" };
    }

    // check function bodies
    const fnCtx = { id, mod, diagnostics: null };
    const recordHole = (name, expectedType, span, scope) => {
      const h = { nodeId: ++holeNodeSeq, name, moduleId: id, expectedType: expectedType ? typeToString(expectedType) : "unknown", span, scope: [...scope.entries()].map(([n, t]) => ({ name: n, type: typeToString(t) })) };
      holes.push(h); mod.holes.push(h);
    };
    const checkBlock = (block, scope, expected) => {
      const local = new Map(scope);
      for (const l of block.lets) {
        const vt = checkExpr(l.value, local, undefined);
        local.set(l.name, vt);
      }
      return checkExpr(block.result, local, expected);
    };
    const checkExpr = (expr, scope, expected) => {
      if (!expr) return T_HOLE;
      switch (expr.kind) {
        case "NumLit": return T_NUM;
        case "TextLit": return T_TEXT;
        case "BoolLit": return T_BOOL;
        case "HoleExpr": {
          recordHole(expr.name, expected, expr.span, scope);
          return T_HOLE;
        }
        case "Ident": {
          if (scope.has(expr.name)) return scope.get(expr.name);
          const ctorVariant = resolveVariantForTag(expr.name, expected, null, expr.span, true);
          if (ctorVariant) {
            const ctor = ctorVariant.constructors.find((c) => c.tag === expr.name);
            if (ctor && ctor.fields.length > 0) modDiag("MISSING_CONSTRUCTOR_FIELD", `Constructor '${expr.name}' requires fields: ${ctor.fields.map((f) => f.name).join(", ")}`, expr.span);
            expr.resolvedCtor = { variant: ctorVariant, tag: expr.name };
            return ctorVariant;
          }
          modDiag("UNDEFINED_IDENTIFIER", `Undefined identifier '${expr.name}'`, expr.span);
          return T_HOLE;
        }
        case "ListLit": {
          const itemExpected = expected?.kind === "list" ? expected.item : undefined;
          if (expr.items.length === 0) return listType(PRIMITIVES.never);
          let elem = checkExpr(expr.items[0], scope, itemExpected);
          for (let i = 1; i < expr.items.length; i++) {
            const t = checkExpr(expr.items[i], scope, itemExpected ?? elem);
            const u = unify(elem, t);
            if (!u) modDiag("LIST_ELEMENT_MISMATCH", `List element type mismatch: ${typeToString(t)} vs ${typeToString(elem)}`, expr.items[i].span);
            else elem = u;
          }
          return listType(elem);
        }
        case "RecordLit": {
          const recExpected = expected?.kind === "record" ? expected.fields : undefined;
          const fields = {};
          for (const f of expr.fields) fields[f.name] = checkExpr(f.value, scope, recExpected?.[f.name]);
          return recordType(fields);
        }
        case "Field": {
          const t = checkExpr(expr.target, scope, undefined);
          if (t.kind !== "record") { modDiag("NOT_A_RECORD", `Field access on non-record type ${typeToString(t)}`, expr.span); return T_HOLE; }
          if (!(expr.field in t.fields)) { modDiag("UNKNOWN_FIELD", `Record has no field '${expr.field}'`, expr.span); return T_HOLE; }
          return t.fields[expr.field];
        }
        case "Unary": {
          const t = checkExpr(expr.operand, scope, expr.op === "-" ? T_NUM : T_BOOL);
          if (expr.op === "-") { if (!isAssignable(t, T_NUM)) modDiag("TYPE_MISMATCH", `Unary '-' expects num, found ${typeToString(t)}`, expr.span); return T_NUM; }
          if (!isAssignable(t, T_BOOL)) modDiag("TYPE_MISMATCH", `Unary '!' expects bool, found ${typeToString(t)}`, expr.span);
          return T_BOOL;
        }
        case "Binary": {
          if (expr.op === "&&" || expr.op === "||") {
            for (const side of [expr.left, expr.right]) {
              const t = checkExpr(side, scope, T_BOOL);
              if (!isAssignable(t, T_BOOL)) modDiag("TYPE_MISMATCH", `Operator '${expr.op}' expects bool`, side.span);
            }
            return T_BOOL;
          }
          if (expr.op === "++") {
            for (const side of [expr.left, expr.right]) { const t = checkExpr(side, scope, T_TEXT); if (!isAssignable(t, T_TEXT)) modDiag("TYPE_MISMATCH", "'++' expects text", side.span); }
            return T_TEXT;
          }
          if (expr.op === "==" || expr.op === "!=") {
            const lt = checkExpr(expr.left, scope, undefined);
            const rt = checkExpr(expr.right, scope, lt);
            if (!unify(lt, rt)) modDiag("TYPE_MISMATCH", `Cannot compare ${typeToString(lt)} and ${typeToString(rt)}`, expr.span);
            return T_BOOL;
          }
          const lt = checkExpr(expr.left, scope, T_NUM);
          const rt = checkExpr(expr.right, scope, T_NUM);
          if (!isAssignable(lt, T_NUM)) modDiag("TYPE_MISMATCH", `Operator '${expr.op}' expects num, found ${typeToString(lt)}`, expr.left.span);
          if (!isAssignable(rt, T_NUM)) modDiag("TYPE_MISMATCH", `Operator '${expr.op}' expects num, found ${typeToString(rt)}`, expr.right.span);
          return expr.op === "<" || expr.op === "<=" || expr.op === ">" || expr.op === ">=" ? T_BOOL : T_NUM;
        }
        case "If": {
          const ct = checkExpr(expr.cond, scope, T_BOOL);
          if (!isAssignable(ct, T_BOOL)) modDiag("TYPE_MISMATCH", `if condition must be bool, found ${typeToString(ct)}`, expr.cond.span);
          const tt = checkBlock(expr.thenBlock, scope, expected);
          const et = checkBlock(expr.elseBlock, scope, expected);
          if (expected) {
            if (!isAssignable(tt, expected)) modDiag("BRANCH_TYPE_MISMATCH", `if then branch ${typeToString(tt)} is not assignable to ${typeToString(expected)}`, expr.thenBlock.span);
            if (!isAssignable(et, expected)) modDiag("BRANCH_TYPE_MISMATCH", `if else branch ${typeToString(et)} is not assignable to ${typeToString(expected)}`, expr.elseBlock.span);
            return expected;
          }
          const u = unify(tt, et);
          if (!u) { modDiag("BRANCH_TYPE_MISMATCH", `if branches have incompatible types ${typeToString(tt)} and ${typeToString(et)}`, expr.span); return tt; }
          return u;
        }
        case "Ctor": {
          const variant = resolveVariantForTag(expr.tag, expected, expr.typeName, expr.span, true);
          if (!variant) {
            for (const f of expr.fields) checkExpr(f.value, scope, undefined);
            return T_HOLE;
          }
          const ctor = variant.constructors.find((c) => c.tag === expr.tag);
          const declared = new Map(ctor.fields.map((f) => [f.name, f.type]));
          const provided = new Map(expr.fields.map((f) => [f.name, f]));
          for (const f of ctor.fields) {
            if (!provided.has(f.name)) modDiag("MISSING_CONSTRUCTOR_FIELD", `Constructor '${expr.tag}' is missing field '${f.name}' of type ${typeToString(f.type)}`, expr.span, { suggestions: ctor.fields.map((x) => x.name) });
          }
          for (const pf of expr.fields) {
            if (!declared.has(pf.name)) { modDiag("UNKNOWN_FIELD", `Constructor '${expr.tag}' has no field '${pf.name}'`, pf.span, { suggestions: ctor.fields.map((f) => f.name) }); checkExpr(pf.value, scope, undefined); continue; }
            const ft = declared.get(pf.name);
            const vt = checkExpr(pf.value, scope, ft);
            if (!isAssignable(vt, ft)) modDiag("TYPE_MISMATCH", `Constructor field '${expr.tag}.${pf.name}' expects ${typeToString(ft)}, found ${typeToString(vt)}`, pf.value.span);
          }
          expr.resolvedCtor = { variant, tag: expr.tag };
          return variant;
        }
        case "Call": {
          if (expr.qualifier) {
            const imp = mod.imports.get(expr.qualifier);
            if (imp) {
              if (!imp.symbols.has(expr.callee)) {
                const target = linked.get(imp.moduleId);
                if (target?.allDeclarationNames.has(expr.callee)) {
                  if (target.exports.functions.has(expr.callee) || target.exports.types.has(expr.callee)) modDiag("SYMBOL_NOT_IMPORTED", `Function '${expr.qualifier}.${expr.callee}' is exported but not in the explicit import list`, expr.span);
                  else modDiag("PRIVATE_SYMBOL", `'${expr.qualifier}.${expr.callee}' is private (not exported)`, expr.span);
                } else modDiag("MODULE_EXPORT_NOT_FOUND", `Module '${imp.moduleId}' has no symbol '${expr.callee}'`, expr.span);
                for (const a of expr.args) checkExpr(a, scope, undefined);
                return T_HOLE;
              }
              if (imp.types.has(expr.callee) && !imp.functions.has(expr.callee)) { modDiag("IMPORT_KIND_MISMATCH", `'${expr.qualifier}.${expr.callee}' is a type, not a function`, expr.span); return T_HOLE; }
              const sig = imp.functions.get(expr.callee);
              if (!sig) { modDiag("UNKNOWN_FUNCTION", `Unknown imported function '${expr.qualifier}.${expr.callee}'`, expr.span); return T_HOLE; }
              if (expr.args.length !== sig.params.length) modDiag("ARITY_MISMATCH", `Function '${expr.qualifier}.${expr.callee}' expects ${sig.params.length} arguments, got ${expr.args.length}`, expr.span);
              for (let i = 0; i < expr.args.length; i++) {
                const p = sig.params[i];
                const at = checkExpr(expr.args[i], scope, p?.type);
                if (p && !isAssignable(at, p.type)) modDiag("TYPE_MISMATCH", `Argument ${i + 1} of '${expr.qualifier}.${expr.callee}' expects ${typeToString(p.type)}, found ${typeToString(at)}`, expr.args[i].span);
              }
              expr.resolvedCall = { kind: "moduleFn", moduleId: imp.moduleId, fnName: expr.callee };
              allCallEdges.push({ from: `${id}#`, to: `${imp.moduleId}#${expr.callee}` });
              return sig.returnType;
            }
            const capName = `${expr.qualifier}.${expr.callee}`;
            const cap = capabilities[capName];
            if (!cap) {
              modDiag("UNKNOWN_CAPABILITY", `Unknown capability '${capName}' (or unknown import alias '${expr.qualifier}')`, expr.span);
              for (const a of expr.args) checkExpr(a, scope, undefined);
              return T_HOLE;
            }
            mod.ownRequiredCapabilities.add(capName);
            if (expr.args.length !== cap.params.length) modDiag("ARITY_MISMATCH", `Capability '${capName}' expects ${cap.params.length} arguments, got ${expr.args.length}`, expr.span);
            for (let i = 0; i < expr.args.length; i++) {
              const pt = cap.params[i];
              const at = checkExpr(expr.args[i], scope, pt);
              if (pt && !isAssignable(at, pt)) modDiag("TYPE_MISMATCH", `Capability argument ${i + 1} expected ${typeToString(pt)}, found ${typeToString(at)}`, expr.args[i].span);
            }
            expr.resolvedCall = { kind: "capability", capability: capName };
            return cap.returnType;
          }
          if (BUILTINS.has(expr.callee)) {
            if (expr.callee === "len") {
              if (expr.args.length !== 1) modDiag("ARITY_MISMATCH", "len expects 1 argument", expr.span);
              const t = checkExpr(expr.args[0] ?? { kind: "NumLit", value: 0, span: expr.span }, scope, undefined);
              if (t.kind !== "list" && t.kind !== "hole") modDiag("TYPE_MISMATCH", "len expects list", expr.args[0]?.span ?? expr.span);
              return T_NUM;
            }
            if (expr.callee === "at") {
              if (expr.args.length !== 2) modDiag("ARITY_MISMATCH", "at expects 2 arguments", expr.span);
              const lt = checkExpr(expr.args[0], scope, undefined);
              checkExpr(expr.args[1], scope, T_NUM);
              if (lt.kind !== "list" && lt.kind !== "hole") modDiag("TYPE_MISMATCH", "at expects list", expr.args[0]?.span ?? expr.span);
              if (lt.kind !== "list") return T_HOLE;
              return lt.item;
            }
            if (expr.callee === "concat") {
              if (expr.args.length !== 2) modDiag("ARITY_MISMATCH", "concat expects 2 arguments", expr.span);
              const a = checkExpr(expr.args[0], scope, undefined); const b = checkExpr(expr.args[1], scope, undefined);
              const u = unify(a, b);
              if (!u) modDiag("TYPE_MISMATCH", `Cannot concat ${typeToString(a)} and ${typeToString(b)}`, expr.span);
              return u ?? a;
            }
            if (expr.callee === "abs") { checkExpr(expr.args[0], scope, T_NUM); return T_NUM; }
            if (expr.callee === "num_to_text") { checkExpr(expr.args[0], scope, T_NUM); return T_TEXT; }
            if (expr.callee === "bool_to_text") { checkExpr(expr.args[0], scope, T_BOOL); return T_TEXT; }
          }
          const localSig = mod.localFns.get(expr.callee);
          if (localSig) {
            if (expr.args.length !== localSig.params.length) modDiag("ARITY_MISMATCH", `Function '${expr.callee}' expects ${localSig.params.length} arguments, got ${expr.args.length}`, expr.span);
            for (let i = 0; i < expr.args.length; i++) {
              const p = localSig.params[i];
              const at = checkExpr(expr.args[i], scope, p?.type);
              if (p && !isAssignable(at, p.type)) modDiag("TYPE_MISMATCH", `Argument ${i + 1} of '${expr.callee}' expects ${typeToString(p.type)}, found ${typeToString(at)}`, expr.args[i].span);
            }
            expr.resolvedCall = { kind: "localFn", moduleId: id, fnName: expr.callee };
            allCallEdges.push({ from: `${id}#`, to: `${id}#${expr.callee}` });
            return localSig.returnType;
          }
          modDiag("UNKNOWN_FUNCTION", `Unknown function '${expr.callee}'`, expr.span);
          for (const a of expr.args) checkExpr(a, scope, undefined);
          return T_HOLE;
        }
        case "Match": {
          const st = checkExpr(expr.scrutinee, scope, undefined);
          if (st.kind !== "variant" && st.kind !== "hole") {
            modDiag("MATCH_NOT_VARIANT", `match scrutinee must have a closed variant type, found ${typeToString(st)}`, expr.scrutinee.span);
          }
          const armInfos = [];
          const holeStart = holes.length;
          let patternErrors = 0;
          for (const arm of expr.arms) {
            const bindings = new Map();
            const patternDiag = (code, message, span, extra = {}) => { patternErrors++; modDiag(code, message, span, extra); };
            const resolvedPattern = st.kind === "variant"
              ? resolvePattern(arm.pattern, st, scope, bindings, patternDiag, true)
              : { p: "wild" };
            const armScope = new Map(scope);
            for (const [n, t] of bindings.entries()) armScope.set(n, t);
            const bodyType = checkExpr(arm.body, armScope, expected);
            arm.resolvedPattern = resolvedPattern;
            armInfos.push({ arm, resolvedPattern, bodyType, bindings });
          }
          let resultType;
          if (expected) {
            for (const ai of armInfos) if (!isAssignable(ai.bodyType, expected)) modDiag("BRANCH_TYPE_MISMATCH", `match arm type ${typeToString(ai.bodyType)} is not assignable to ${typeToString(expected)}`, ai.arm.span);
            resultType = expected;
          } else {
            let acc = null;
            for (const ai of armInfos) {
              if (ai.bodyType.kind === "hole" || ai.bodyType.kind === "never") continue;
              if (acc === null) acc = ai.bodyType;
              else {
                const u = unify(acc, ai.bodyType);
                if (!u) { modDiag("BRANCH_TYPE_MISMATCH", `match arms have incompatible types ${typeToString(acc)} and ${typeToString(ai.bodyType)}`, ai.arm.span); }
                else acc = u;
              }
            }
            resultType = acc ?? (armInfos[0]?.bodyType ?? T_HOLE);
          }
          if (resultType && resultType.kind !== "hole") {
            for (let i = holeStart; i < holes.length; i++) {
              if (holes[i].moduleId === id && holes[i].expectedType === "unknown") holes[i].expectedType = typeToString(resultType);
            }
          }
          if (st.kind === "variant" && patternErrors === 0) {
            const previousRows = [];
            for (const ai of armInfos) {
              const row = [ai.resolvedPattern];
              const useful = isUseful(previousRows, [st], row);
              if (!useful) {
                const outer = ai.resolvedPattern;
                const priorSameTag = outer.p === "ctor" && previousRows.some((r) => r[0].p === "ctor" && r[0].tag === outer.tag && Object.values(r[0].fields ?? {}).every((f) => f.p === "wild"));
                modDiag(priorSameTag ? "DUPLICATE_MATCH_CASE" : "UNREACHABLE_MATCH_CASE", priorSameTag ? `Duplicate match case for constructor '${outer.tag ?? "_"}'` : "Match arm is unreachable because earlier arms already cover it", ai.arm.span);
              }
              previousRows.push(row);
            }
            const witness = findWitness(previousRows, [st]);
            if (witness !== null) {
              const missing = formatCanonicalPattern(witness[0]);
              modDiag("NON_EXHAUSTIVE_MATCH", `Non-exhaustive match on variant '${st.name}': missing pattern ${missing}`, expr.span, { suggestions: [`add arm: ${missing} => ...`, `or add wildcard arm: _ => ...`], witness: missing });
            }
          }
          return resultType;
        }
      }
      return T_HOLE;
    };
    fnCtx.diagnostics = modDiag;
    for (const fn of ast.functions) {
      const sig = mod.localFns.get(fn.name);
      const scope = new Map(sig.params.map((p) => [p.name, p.type]));
      const bodyType = checkBlock(fn.body, scope, sig.returnType);
      if (!isAssignable(bodyType, sig.returnType)) modDiag("TYPE_MISMATCH", `Function '${fn.name}' returns ${typeToString(bodyType)}, expected ${typeToString(sig.returnType)}`, fn.body.result?.span ?? fn.span);
    }
    mod.exportSummary = {
      types: [...mod.exports.types.keys()].sort().map((n) => ({
        name: n,
        kind: mod.exports.types.get(n).kind,
        variant: mod.exports.types.get(n).kind === "variant" ? mod.exports.types.get(n).constructors.map((c) => ({ tag: c.tag, fields: c.fields.map((f) => ({ name: f.name, type: typeToString(f.type) })) })) : null,
      })),
      functions: [...mod.exports.functions.values()].sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({
        name: s.name,
        params: s.params.map((p) => ({ name: p.name, type: typeToString(p.type) })),
        returnType: typeToString(s.returnType),
      })),
    };
    return mod;
  }

  for (const id of order) {
    const p = parsed.get(id);
    if (!p) continue;
    const mod = analyzeModule(p);
    linked.set(id, mod);
  }
  // Function call graph recursion check across linked modules
  const adj = new Map();
  for (const m of linked.values()) for (const fnName of m.localFns.keys()) adj.set(`${m.id}#${fnName}`, new Set());
  for (const e of allCallEdges) {
    if (e.to.endsWith("#")) continue; // module-level placeholder from direct call collection handled below
    if (adj.has(e.from) && adj.has(e.to)) adj.get(e.from).add(e.to);
  }
  // collect local calls directly from AST (since allCallEdges only captures resolved inside checkExpr with from placeholder)
  function collectLocalCalls(node, modId, fnKey) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { for (const x of node) collectLocalCalls(x, modId, fnKey); return; }
    if (node.kind === "Call" && node.resolvedCall) {
      const key = `${node.resolvedCall.moduleId}#${node.resolvedCall.fnName}`;
      if (adj.has(fnKey) && adj.has(key)) adj.get(fnKey).add(key);
    }
    for (const [k, v] of Object.entries(node)) { if (k !== "span" && k !== "resolvedCtor" && k !== "resolvedCall") collectLocalCalls(v, modId, fnKey); }
  }
  for (const m of linked.values()) for (const fnDecl of (m.ast?.functions ?? [])) collectLocalCalls(fnDecl.body, m.id, `${m.id}#${fnDecl.name}`);
  const color2 = new Map(), stack2 = [];
  function dfsFn(u) {
    color2.set(u, 1); stack2.push(u);
    for (const v of adj.get(u) ?? []) {
      if (color2.get(v) === 1) {
        const idx = stack2.indexOf(v);
        const cycle = [...stack2.slice(idx), v];
        const sigKey = cycle.slice(0, -1).sort().join("|");
        if (!callCycleDiagnosed.has(sigKey)) {
          callCycleDiagnosed.add(sigKey);
          const [modId, fnName] = v.split("#");
          addDiag("RECURSION_FORBIDDEN", `Recursive call cycle detected: ${cycle.join(" -> ")} (${fnName})`, modId, linked.get(modId)?.localFns.get(fnName)?.decl.span);
        }
      } else if (color2.get(v) !== 2) dfsFn(v);
    }
    stack2.pop(); color2.set(u, 2);
  }
  for (const u of adj.keys()) if (!color2.has(u)) dfsFn(u);

  // transitive capabilities and reports
  const transitiveMemo = new Map();
  function transitiveCaps(id, seen = new Set()) {
    if (transitiveMemo.has(id)) return transitiveMemo.get(id);
    if (seen.has(id)) return { capabilities: new Set(), byModule: new Map() };
    seen.add(id);
    const mod = linked.get(id);
    const caps = new Set(mod?.ownRequiredCapabilities ?? []);
    const byModule = new Map();
    if (caps.size) byModule.set(id, [...caps].sort());
    for (const dep of importGraph.get(id) ?? []) {
      if (!linked.has(dep)) continue;
      const sub = transitiveCaps(dep, new Set(seen));
      for (const c of sub.capabilities) caps.add(c);
      for (const [m, list] of sub.byModule) byModule.set(m, list);
    }
    const res = { capabilities: caps, byModule };
    transitiveMemo.set(id, res);
    return res;
  }
  const report = {
    ok: diagnostics.length === 0,
    status: diagnostics.length > 0 ? "invalid" : holes.length > 0 ? "incomplete" : "valid",
    entryId: entryId ?? null,
    diagnostics,
    holes,
    order: order.filter((id) => linked.has(id)),
    totals: { modules: parsed.size, sourceBytes: totalBytes, astNodes: totalAstNodes, maxImportDepth: maxImportDepthObserved },
    modules: {},
    transitiveCapabilities: {},
    allDeclarationNames: Object.fromEntries([...linked.entries()].map(([id, m]) => [id, [...m.allDeclarationNames].sort()])),
  };
  for (const [id, m] of linked.entries()) {
    report.modules[id] = {
      id,
      digest: m.digest,
      sourceBytes: m.sourceBytes,
      astNodes: m.astNodes,
      imports: [...m.imports.entries()].map(([alias, info]) => ({ alias, moduleId: info.moduleId, symbols: [...info.symbols].sort() })),
      exports: m.exportSummary,
      requiredCapabilities: [...m.ownRequiredCapabilities].sort(),
      holes: m.holes.map((h) => ({ name: h.name, expectedType: h.expectedType, span: h.span, scope: h.scope })),
    };
    const tc = transitiveCaps(id);
    const capList = [...tc.capabilities].sort().map((name) => {
      const cap = capabilities[name];
      const effect = cap?.effect ?? null;
      const granted = grants ? (grants.allowedCapabilities ?? []).includes(name) && (!grants.allowedEffects || grants.allowedEffects.includes(effect)) : null;
      return { name, effect, granted, declaredBy: tc.byModule.get(name) ?? tc.byModule.entries().filter(([,list]) => list.includes(name)).map(([m]) => m) };
    });
    const effects = [...new Set(capList.map((c) => c.effect).filter(Boolean))].sort();
    report.transitiveCapabilities[id] = {
      capabilities: capList,
      effects,
      byModule: Object.fromEntries([...tc.byModule.entries()].map(([m, list]) => [m, [...list].sort()])),
    };
  }
  const linkDigestInput = [...linked.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, m]) => ({ id, digest: m.digest, imports: report.modules[id].imports, exports: m.exportSummary }));
  report.linkDigest = sha256Text(JSON.stringify(linkDigestInput));
  Object.defineProperty(report, "_internal", { value: { linked, parsed, importGraph, capabilities, limits, capabilitiesRegistry: capabilities, entryId }, enumerable: false });
  return report;
}

export function checkModule(source, options = {}) {
  let moduleId = options.moduleId;
  if (!moduleId) {
    const p = parseModule(source);
    moduleId = p.ast?.id ?? "main";
  }
  const report = linkModules({ [moduleId]: source }, moduleId, options);
  return {
    status: report.status,
    diagnostics: report.diagnostics,
    holes: report.holes,
    ast: report._internal.parsed.get(moduleId)?.ast ?? null,
    moduleId,
    report,
    exports: report.modules[moduleId]?.exports ?? { types: [], functions: [] },
    requiredCapabilities: report.modules[moduleId]?.requiredCapabilities ?? [],
  };
}

export function evaluateProgram(checked, fnName, args, options = {}) {
  // Deferred import avoids circular dependency; actual evaluator lives in eval.mjs.
  throw new Error("evaluateProgram must be imported from eval.mjs");
}
