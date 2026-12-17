// P4: measurement of surface size, canonical DAG compression, and metric sensitivity.
// Deliberately avoids claiming BPE token counts: bytes, lexemes (a cheap proxy), and deflate are reported together.
import { readFileSync } from "node:fs";
import { textStats, sha256, canonJSON, round } from "./lib.mjs";
import { hashAst } from "./canonical.mjs";

const exampleFiles = [
  "../../../examples/w1_turtle_star.simon",
  "../../../examples/w2_music_pattern.simon",
  "../../../examples/w3_stateful_counter.simon",
  "../../../examples/w4_physics_oscillator.simon",
  "../../../examples/w5_data_transform.simon",
  "../../../examples/w6_hole_incomplete.simon",
];

// Surface fixtures in two styles (from the same array/list workloads used by P5).
const surfaceFixtures = [
  {
    name: "vectorNorm",
    list: "sqrt(fold(xs, 0, fn(acc, x) => acc + x * x))",
    array: "sqrt(sum(xs * xs))",
    concat: "[ dup * ] map sum sqrt",
  },
  {
    name: "scaleMatrix",
    list: "map(M, fn(row) => map(row, fn(x) => x * 2))",
    array: "M * 2",
    concat: "[ [ 2 * ] map ] map",
  },
  {
    name: "matrixAdd",
    list: "zipWith(A, B, fn(ra, rb) => zipWith(ra, rb, fn(x, y) => x + y))",
    array: "A + B",
    concat: "n/a (needs zipWith word)",
  },
  {
    name: "turtleCoords36",
    list: "map(range(36), fn(i) => cos(i * 2pi/36) * 40)",
    array: "cos(iota(36) * 2pi/36) * 40",
    concat: "36 range [ 0.17453292519943295 * cos 40 * ] map",
  },
  {
    name: "musicPattern8",
    list: "map(range(8), fn(i) => 60 + i mod 12)",
    array: "60 + iota(8) mod 12",
    concat: "8 range [ 12 mod 60 + ] map",
  },
  {
    name: "normalizeMatrix",
    list: "map(M, fn(row) => map(row, fn(x) => (x - mean(M)) / std(M)))",
    array: "(M - mean(M)) / std(M)",
    concat: "n/a (needs mean/std words)",
  },
];

// Build a canonical DAG serialization and compare with the tree serialization.
function dagStats(canon) {
  const defs = [];
  const ids = new Map();
  let occurrences = 0;
  const go = (node) => {
    occurrences++;
    let key, def;
    switch (node.k) {
      case "lit": case "fvar": case "bvar": case "hole": {
        key = canonJSON(node);
        def = key;
        break;
      }
      case "fn": {
        const b = go(node.body);
        key = `fn:${node.arity}:${b}`;
        def = `fn ${node.arity} ${b}`;
        break;
      }
      case "app": {
        const c = go(node.callee);
        const as = node.args.map(go);
        key = `app:${c}:${as.join(",")}`;
        def = `app ${c} ${as.join(" ")}`;
        break;
      }
      case "let": {
        const v = go(node.value), b = go(node.body);
        key = `let:${v}:${b}`;
        def = `let ${v} ${b}`;
        break;
      }
      case "if": {
        const c = go(node.cond), t = go(node.then), e = go(node.else);
        key = `if:${c}:${t}:${e}`;
        def = `if ${c} ${t} ${e}`;
        break;
      }
      case "list": {
        const xs = node.items.map(go);
        key = `list:${xs.join(",")}`;
        def = `list ${xs.join(" ")}`;
        break;
      }
      case "rec": {
        const fs = node.fields.map((f) => `${f.key}=${go(f.value)}`);
        key = `rec:${fs.join(",")}`;
        def = `rec ${fs.join(" ")}`;
        break;
      }
      case "cap": {
        const as = node.args.map(go);
        key = `cap:${node.cap}.${node.op}:${as.join(",")}`;
        def = `cap ${node.cap}.${node.op} ${as.join(" ")}`;
        break;
      }
      default:
        throw new Error("unknown canonical kind " + node.k);
    }
    let id = ids.get(key);
    if (id === undefined) {
      id = defs.length;
      ids.set(key, id);
      defs.push(def);
    }
    return id;
  };
  // Def strings reference numeric ids. Rebuild table in id order.
  const rootId = go(canon);
  const dagBytes = JSON.stringify({ root: rootId, defs }).length;
  const treeBytes = JSON.stringify(canon).length;
  return { occurrences, uniqueNodes: defs.length, treeBytes, dagBytes, rootId };
}

const lit = (v) => ({ k: "lit", t: "num", v });
const vr = (name) => ({ k: "var", name });
const app = (callee, args) => ({ k: "app", callee, args });
const list = (items) => ({ k: "list", items });

function repeatedProgram(copies) {
  const formula = app(vr("*"), [app(vr("+"), [vr("x"), lit(1)]), app(vr("+"), [vr("x"), lit(1)])]);
  return list(Array.from({ length: copies }, () => formula));
}

export function run() {
  const examples = exampleFiles.map((rel) => {
    const p = new URL(rel, import.meta.url);
    const text = readFileSync(p, "utf8");
    return { file: rel.split("/").pop(), ...textStats(text) };
  });

  const surfaces = surfaceFixtures.map((f) => ({
    name: f.name,
    list: textStats(f.list),
    array: textStats(f.array),
    concat: f.concat === "n/a (needs zipWith word)" ? null : textStats(f.concat),
    arrayVsListBytes: Number((textStats(f.array).bytes / textStats(f.list).bytes).toFixed(2)),
    arrayVsListLexemes: round(textStats(f.array).lexemes / textStats(f.list).lexemes, 2),
    arrayVsListDeflate: round(textStats(f.array).deflateBytes / textStats(f.list).deflateBytes, 2),
  }));

  const dag = [];
  for (const copies of [2, 10, 50, 200]) {
    const ast = repeatedProgram(copies);
    const h = hashAst(ast);
    const d = dagStats(h.canon);
    dag.push({
      copies,
      totalOccurrences: d.occurrences,
      uniqueNodes: d.uniqueNodes,
      sharingFraction: round(1 - d.uniqueNodes / d.occurrences, 3),
      treeJsonBytes: d.treeBytes,
      dagJsonBytes: d.dagBytes,
      dagVsTree: round(d.dagBytes / d.treeBytes, 3),
      canonicalHashPrefix: h.hash.slice(0, 12),
    });
  }

  // Locally built library-abstraction comparison: inline two copies vs a named helper.
  const inlineText = `${surfaceFixtures[3].list}; ${surfaceFixtures[3].list}`;
  const helperText = "fn coords(n) { map(range(n), fn(i) => cos(i * 2pi/n) * 40) }\ncoords(36) * 2";
  const abstraction = {
    inline: textStats(inlineText),
    helper: textStats(helperText),
    note: "Illustrative surface strings only; the helper trades a reusable definition for call/indirection cost.",
  };

  return {
    prototype: "compression",
    metricCaveat: "bytes, lexemes and deflate are deterministic proxies; none is a BPE/LLM token count. Cross-tokenizer comparisons are not valid.",
    examples,
    surfaces,
    dagCompression: dag,
    abstraction,
  };
}

const argPath = process.argv[1] ? process.argv[1].replace(/\\/g, "/") : "";
if (import.meta.url === `file:///${argPath.replace(/^\//, "")}` || import.meta.url === `file://${argPath}`) {
  console.log(JSON.stringify(run(), null, 2));
}
