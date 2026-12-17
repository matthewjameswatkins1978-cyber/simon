/**
 * Opt-in CLI for SIMON-003 live model evaluations (`npm run eval:models`).
 * Never runs metered API calls unless `--allow-paid` is explicitly passed.
 */

import { createGeminiAdapter, createOpenAICompatibleAdapter, discoverModelAccess, ModelAdapter } from "./adapters.js";
import { EvalRepresentation } from "./eval_tasks.js";
import { runEvalSuite } from "./harness.js";

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 ? process.argv[idx + 1] : undefined;
}

const discovery = discoverModelAccess();
const localUrl = getArg("--local-url") ?? process.env.SIMON_LOCAL_URL ?? process.env.BERTHA_URL ?? process.env.OLLAMA_HOST;
const provider = getArg("--provider");
const model = getArg("--model");
const allowPaid = process.argv.includes("--allow-paid");
const trials = Number(getArg("--trials") ?? "1");
const seed = Number(getArg("--seed") ?? "42");
const reprsRaw = getArg("--reprs");
const representations = reprsRaw ? (reprsRaw.split(",") as EvalRepresentation[]) : undefined;

if (!localUrl && !provider) {
  console.log("=== SIMON-003 MODEL ACCESS DISCOVERY ===");
  console.log(JSON.stringify(discovery, null, 2));
  console.log("\nNo live trial executed. To run local/Bertha zero-cost trials:");
  console.log("  npm run eval:models -- --local-url http://localhost:11434/v1 --model <model> --trials 3");
  console.log("To run explicit authorized API trials:");
  console.log("  npm run eval:models -- --provider <openai|gemini|nebius> --model <model> --allow-paid --trials 3");
  process.exit(0);
}

let adapter: ModelAdapter;
if (localUrl && !provider) {
  if (!model) {
    console.error("Missing --model <id> for local endpoint.");
    process.exit(1);
  }
  adapter = createOpenAICompatibleAdapter({ endpoint: localUrl, model, provider: "local" });
} else {
  if (!allowPaid) {
    console.error("Refusing metered API inference without explicit --allow-paid flag.");
    process.exit(1);
  }
  if (!model) {
    console.error("Missing --model <id>.");
    process.exit(1);
  }
  if (provider === "gemini") {
    const key = process.env.GEMINI_API_KEY;
    if (!key) { console.error("GEMINI_API_KEY is not set."); process.exit(1); }
    adapter = createGeminiAdapter({ model, apiKey: key });
  } else if (provider === "openai") {
    const key = process.env.OPENAI_API_KEY;
    if (!key) { console.error("OPENAI_API_KEY is not set."); process.exit(1); }
    adapter = createOpenAICompatibleAdapter({ endpoint: "https://api.openai.com/v1", model, provider: "openai", apiKey: key });
  } else if (provider === "nebius") {
    const key = process.env.NEBIUS_API_KEY;
    const base = process.env.NEBIUS_BASE_URL;
    if (!key || !base) { console.error("NEBIUS_API_KEY or NEBIUS_BASE_URL is not set."); process.exit(1); }
    adapter = createOpenAICompatibleAdapter({ endpoint: base, model, provider: "nebius", apiKey: key });
  } else {
    console.error(`Unknown provider '${provider}'. Expected openai, gemini, or nebius.`);
    process.exit(1);
  }
}

const report = await runEvalSuite(adapter, { representations, trials, seed });
console.log(JSON.stringify(report, null, 2));
