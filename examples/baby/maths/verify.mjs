import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { canonical, fingerprint } from "../../../dist/src/baby/maths/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const text = readFileSync(join(here, "lab_evidence.json"), "utf8");
const file = JSON.parse(text);
console.log("kind:", file.kind);
console.log("file bytes are canonical:", text.trim() === canonical(file));
console.log("fingerprint matches:", file.fingerprint === fingerprint(file.evidence));
console.log("fit status:", file.evidence.fit.status, "params:", JSON.stringify(file.evidence.fit.params));
console.log("control points:", file.evidence.controlSignal.control.length, "carrier:", file.evidence.controlSignal.carrierHz);
