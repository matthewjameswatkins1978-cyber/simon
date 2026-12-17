/**
 * Model adapters and safe environment discovery for SIMON-003.
 * Never logs or exposes API keys, tokens, or private endpoints.
 */

import { encode as encodeO200k } from "gpt-tokenizer/encoding/o200k_base";

export interface ModelResponse {
  readonly text: string;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly reasoningTokens: number | null;
  readonly reasoningTokensAvailable: boolean;
  readonly elapsedMs: number;
  readonly estimatedCostUsd: number | null;
}

export interface ModelAdapter {
  readonly name: string;
  readonly provider: string;
  generate(prompt: string): Promise<ModelResponse>;
}

export interface ModelAccessDiscovery {
  readonly localEndpointsConfigured: readonly string[];
  readonly apiProvidersConfigured: readonly string[];
  readonly liveTrialsAuthorized: boolean;
  readonly accessRequirementMessage: string;
}

export function discoverModelAccess(): ModelAccessDiscovery {
  const localEnvVars = ["SIMON_LOCAL_URL", "OLLAMA_HOST", "BERTHA_URL"];
  const localEndpointsConfigured = localEnvVars.filter((k) => Boolean(process.env[k]));

  const apiProvidersConfigured: string[] = [];
  if (process.env.OPENAI_API_KEY) apiProvidersConfigured.push("openai (OPENAI_API_KEY)");
  if (process.env.GEMINI_API_KEY) apiProvidersConfigured.push("gemini (GEMINI_API_KEY)");
  if (process.env.NEBIUS_API_KEY) apiProvidersConfigured.push("nebius (NEBIUS_API_KEY)");

  const liveTrialsAuthorized = localEndpointsConfigured.length > 0;
  const accessRequirementMessage = liveTrialsAuthorized
    ? `Local endpoint configured (${localEndpointsConfigured.join(", ")}).`
    : apiProvidersConfigured.length > 0
      ? `API keys detected (${apiProvidersConfigured.join(", ")}), but paid API inference is disabled by default; pass --local-url <url> for local/Bertha trials or --allow-paid with explicit authorization.`
      : `No local model endpoint (SIMON_LOCAL_URL / OLLAMA_HOST / BERTHA_URL) or authorized endpoint configured.`;

  return {
    localEndpointsConfigured,
    apiProvidersConfigured,
    liveTrialsAuthorized,
    accessRequirementMessage,
  };
}

export function createOpenAICompatibleAdapter(config: {
  endpoint: string;
  model: string;
  provider?: string;
  apiKey?: string;
  temperature?: number;
}): ModelAdapter {
  return {
    name: config.model,
    provider: config.provider ?? "openai-compatible",
    async generate(prompt: string): Promise<ModelResponse> {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`;
      const t0 = performance.now();
      const res = await fetch(`${config.endpoint.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: config.model,
          temperature: config.temperature ?? 0,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      const elapsedMs = performance.now() - t0;
      if (!res.ok) throw new Error(`Model HTTP ${res.status}`);
      const data = (await res.json()) as {
        choices: { message: { content: string } }[];
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          completion_tokens_details?: { reasoning_tokens?: number };
        };
      };
      const text = data.choices[0]?.message.content ?? "";
      const reasoning = data.usage?.completion_tokens_details?.reasoning_tokens;
      return {
        text,
        promptTokens: data.usage?.prompt_tokens ?? encodeO200k(prompt).length,
        completionTokens: data.usage?.completion_tokens ?? encodeO200k(text).length,
        reasoningTokens: typeof reasoning === "number" ? reasoning : null,
        reasoningTokensAvailable: typeof reasoning === "number",
        elapsedMs,
        estimatedCostUsd: null,
      };
    },
  };
}

export function createGeminiAdapter(config: {
  model: string;
  apiKey: string;
  temperature?: number;
}): ModelAdapter {
  return {
    name: config.model,
    provider: "gemini",
    async generate(prompt: string): Promise<ModelResponse> {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
      const t0 = performance.now();
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: config.temperature ?? 0 },
        }),
      });
      const elapsedMs = performance.now() - t0;
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          thoughtsTokenCount?: number;
        };
      };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      const thoughts = data.usageMetadata?.thoughtsTokenCount;
      return {
        text,
        promptTokens: data.usageMetadata?.promptTokenCount ?? encodeO200k(prompt).length,
        completionTokens: data.usageMetadata?.candidatesTokenCount ?? encodeO200k(text).length,
        reasoningTokens: typeof thoughts === "number" ? thoughts : null,
        reasoningTokensAvailable: typeof thoughts === "number",
        elapsedMs,
        estimatedCostUsd: null,
      };
    },
  };
}
