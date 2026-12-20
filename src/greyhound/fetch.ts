import { sha256BytesHex as coreSha256BytesHex } from "../core/hash.js";
import { isSafeRelativeAssetPath } from "./descriptor.js";

export interface FetchHeadersLike {
  get(name: string): string | null;
}

export interface FetchStreamReaderLike {
  read(): Promise<{ readonly done: boolean; readonly value?: Uint8Array }>;
  cancel?(): Promise<void>;
}

export interface FetchResponseLike {
  readonly ok: boolean;
  readonly status: number;
  readonly url?: string;
  readonly headers: FetchHeadersLike;
  readonly body: { getReader(): FetchStreamReaderLike } | null;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export type FetchImpl = (
  url: string,
  init?: {
    readonly credentials?: "omit" | "same-origin" | "include";
    readonly redirect?: "follow" | "error" | "manual";
    readonly signal?: unknown;
  }
) => Promise<FetchResponseLike>;

export async function sha256BytesHex(bytes: Uint8Array): Promise<string> {
  const subtle = (globalThis as { crypto?: { subtle?: { digest: (alg: string, data: Uint8Array) => Promise<ArrayBuffer> } } }).crypto?.subtle;
  if (subtle && typeof subtle.digest === "function") {
    try {
      const digest = await subtle.digest("SHA-256", bytes);
      const out = new Uint8Array(digest);
      let hex = "";
      for (let i = 0; i < out.length; i++) {
        hex += out[i]!.toString(16).padStart(2, "0");
      }
      return hex;
    } catch {
      // Fall back to pure-JS SHA-256 if subtle fails in opaque/non-secure context
    }
  }
  return coreSha256BytesHex(bytes);
}

export function decodeStrictUtf8(
  bytes: Uint8Array
): { readonly ok: true; readonly text: string } | { readonly ok: false; readonly code: string; readonly message: string } {
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    return { ok: true, text: decoder.decode(bytes) };
  } catch (e) {
    return {
      ok: false,
      code: "INVALID_UTF8",
      message: e instanceof Error ? e.message : "Invalid UTF-8 byte sequence",
    };
  }
}

export type PinnedFetchResult =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly sha256: string; readonly mimeType: string }
  | { readonly ok: false; readonly code: string; readonly message: string };

function fail(code: string, message: string): PinnedFetchResult {
  return { ok: false, code, message };
}

function normalizeMime(raw: string | null): string {
  if (!raw) return "";
  return raw.split(";")[0]!.trim().toLowerCase();
}

export async function fetchPinnedBytes(options: {
  readonly baseUrl: string;
  readonly relativePath: string;
  readonly expectedSha256: string;
  readonly maxBytes: number;
  readonly allowedMimeTypes: readonly string[];
  readonly signal?: unknown;
  readonly fetchImpl?: FetchImpl;
}): Promise<PinnedFetchResult> {
  if (!isSafeRelativeAssetPath(options.relativePath)) {
    return fail("FETCH_UNSAFE_PATH", `Unsafe relative path '${String(options.relativePath)}'`);
  }
  if (!Number.isSafeInteger(options.maxBytes) || options.maxBytes <= 0) {
    return fail("FETCH_INVALID_LIMIT", "Invalid maxBytes");
  }

  let base: URL;
  let target: URL;
  try {
    base = new URL(options.baseUrl);
    target = new URL(options.relativePath, base);
  } catch {
    return fail("FETCH_INVALID_URL", "Invalid baseUrl or relativePath");
  }

  if (target.origin !== base.origin) {
    return fail("FETCH_CROSS_ORIGIN", `Resolved URL origin '${target.origin}' does not match '${base.origin}'`);
  }

  const fetchFn = options.fetchImpl ?? ((globalThis as { fetch?: FetchImpl }).fetch);
  if (typeof fetchFn !== "function") {
    return fail("FETCH_UNAVAILABLE", "fetch is not available");
  }

  let res: FetchResponseLike;
  try {
    res = await fetchFn(target.href, {
      credentials: "omit",
      redirect: "error",
      ...(options.signal !== undefined ? { signal: options.signal } : {}),
    });
  } catch (e) {
    const aborted = e && typeof e === "object" && "name" in e && (e as { name: string }).name === "AbortError";
    return fail(aborted ? "FETCH_ABORTED" : "FETCH_NETWORK_ERROR", e instanceof Error ? e.message : String(e));
  }

  if (!res.ok) {
    return fail("FETCH_HTTP_ERROR", `HTTP ${res.status} fetching '${options.relativePath}'`);
  }

  if (res.url && res.url !== target.href) {
    return fail("FETCH_REDIRECT_REJECTED", `Unexpected final URL '${res.url}'`);
  }

  const mimeType = normalizeMime(res.headers.get("content-type"));
  if (!options.allowedMimeTypes.includes(mimeType)) {
    return fail("FETCH_INVALID_MIME", `Disallowed MIME type '${mimeType || "none"}'`);
  }

  let bytes: Uint8Array;
  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > options.maxBytes) {
            await reader.cancel?.().catch(() => undefined);
            return fail("FETCH_TOO_LARGE", `Streamed response exceeds maxBytes (${options.maxBytes})`);
          }
          chunks.push(value);
        }
      }
    } catch (e) {
      const aborted = e && typeof e === "object" && "name" in e && (e as { name: string }).name === "AbortError";
      return fail(aborted ? "FETCH_ABORTED" : "FETCH_STREAM_ERROR", e instanceof Error ? e.message : String(e));
    }
    bytes = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      bytes.set(c, offset);
      offset += c.byteLength;
    }
  } else {
    let ab: ArrayBuffer;
    try {
      ab = await res.arrayBuffer();
    } catch (e) {
      return fail("FETCH_READ_ERROR", e instanceof Error ? e.message : String(e));
    }
    if (ab.byteLength > options.maxBytes) {
      return fail("FETCH_TOO_LARGE", `Response (${ab.byteLength} B) exceeds maxBytes (${options.maxBytes})`);
    }
    bytes = new Uint8Array(ab);
  }

  const actualSha256 = `sha256:${await sha256BytesHex(bytes)}`;
  if (actualSha256 !== options.expectedSha256) {
    return fail("FETCH_HASH_MISMATCH", `Expected ${options.expectedSha256}, got ${actualSha256}`);
  }

  return { ok: true, bytes, sha256: actualSha256, mimeType };
}
