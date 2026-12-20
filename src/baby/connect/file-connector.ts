/**
 * Simon Baby Connect — bounded file connector prototype (Stage C preparation).
 *
 * Host-injected file operations: no ambient filesystem authority. The host
 * provides a `FileOperations` interface; the connector enforces bounds and
 * authority rules. This is a prototype for the external connector pattern.
 *
 * Authority rules:
 * - Host provides all I/O; connector never touches the filesystem directly.
 * - All reads/writes are bounded by explicit limits.
 * - Paths are validated against a host-provided allowlist.
 * - No path traversal, no absolute paths outside the sandbox.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import type { ConnectorStatus, ConnectorLimits, ConnectorMessage, ExternalConnector } from "./connector.js";
import { DEFAULT_CONNECTOR_LIMITS } from "./connector.js";

export interface FileOperations {
  /** Read a file. Returns null if not found. Host-authorized. */
  read(path: string): Promise<string | null>;
  /** Write a file. Returns success. Host-authorized. */
  write(path: string, content: string): Promise<boolean>;
  /** Check if a file exists. */
  exists(path: string): Promise<boolean>;
  /** List files in a directory (bounded). */
  list(dir: string, maxEntries?: number): Promise<readonly string[]>;
}

export interface FileConnectorOptions {
  readonly limits?: ConnectorLimits;
  readonly allowedPaths?: readonly string[];
  readonly maxFileBytes?: number;
}

const DEFAULT_MAX_FILE_BYTES = 1048576; // 1 MB

/**
 * Bounded file connector using host-injected I/O. Demonstrates the external
 * connector pattern: host-authorized, bounded, inspectable.
 */
export class FileConnector implements ExternalConnector {
  readonly kind = "file" as const;
  readonly limits: ConnectorLimits;
  private readonly ops: FileOperations;
  private readonly allowedPaths: readonly string[];
  private readonly maxFileBytes: number;
  private _connected = false;
  private _authorized = false;
  private _sent = 0;
  private _received = 0;
  private _bytes = 0;
  private _errors: string[] = [];

  constructor(ops: FileOperations, options: FileConnectorOptions = {}) {
    this.ops = ops;
    this.limits = options.limits ?? DEFAULT_CONNECTOR_LIMITS;
    this.allowedPaths = options.allowedPaths ?? ["/"];
    this.maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  }

  async connect(hostCredentials: Readonly<Record<string, string>>): Promise<ConnectorStatus> {
    if (!hostCredentials.token) {
      this._errors.push("missing host token");
      return this.status();
    }
    this._connected = true;
    this._authorized = true;
    return this.status();
  }

  async disconnect(): Promise<void> {
    this._connected = false;
    this._authorized = false;
  }

  async send(message: Omit<ConnectorMessage, "timestampMs" | "bytes">): Promise<{ ok: boolean; error?: string }> {
    if (!this._connected) return { ok: false, error: "not connected" };
    // Outbound file writes: payload must be { path, content }.
    const payload = message.payload as { path?: string; content?: string };
    if (!payload?.path || typeof payload.content !== "string") {
      return { ok: false, error: "file write requires { path, content }" };
    }
    if (!this._isAllowed(payload.path)) {
      return { ok: false, error: `path '${payload.path}' not in allowlist` };
    }
    const bytes = payload.content.length;
    if (bytes > this.maxFileBytes) return { ok: false, error: `file exceeds ${this.maxFileBytes} bytes` };
    if (this._bytes + bytes > this.limits.maxTotalBytes) return { ok: false, error: "total byte budget exceeded" };
    const ok = await this.ops.write(payload.path, payload.content);
    if (!ok) return { ok: false, error: "host write refused" };
    this._sent++;
    this._bytes += bytes;
    return { ok: true };
  }

  async receive(): Promise<readonly ConnectorMessage[]> {
    if (!this._connected) return [];
    // Inbound file reads: payload must be { path }.
    return []; // reads are explicit via readFile
  }

  /** Read a file through the host (bounded, allowlisted). */
  async readFile(path: string): Promise<{ ok: boolean; content?: string; error?: string }> {
    if (!this._connected) return { ok: false, error: "not connected" };
    if (!this._isAllowed(path)) return { ok: false, error: `path '${path}' not in allowlist` };
    const content = await this.ops.read(path);
    if (content === null) return { ok: false, error: "file not found" };
    if (content.length > this.maxFileBytes) return { ok: false, error: `file exceeds ${this.maxFileBytes} bytes` };
    this._received++;
    this._bytes += content.length;
    return { ok: true, content };
  }

  /** List files in an allowlisted directory (bounded). */
  async listFiles(dir: string, maxEntries = 100): Promise<readonly string[]> {
    if (!this._connected) return [];
    if (!this._isAllowed(dir)) return [];
    return this.ops.list(dir, Math.min(maxEntries, this.limits.maxMessagesPerStep));
  }

  status(): ConnectorStatus {
    return {
      kind: this.kind,
      connected: this._connected,
      authorized: this._authorized,
      messagesSent: this._sent,
      messagesReceived: this._received,
      bytesTransferred: this._bytes,
      errors: [...this._errors],
    };
  }

  private _isAllowed(path: string): boolean {
    // Reject path traversal and absolute paths outside sandbox.
    if (path.includes("..")) return false;
    return this.allowedPaths.some((prefix) => path.startsWith(prefix));
  }
}

/**
 * In-memory file operations for testing. No real I/O.
 */
export class MemoryFileOperations implements FileOperations {
  private readonly files = new Map<string, string>();

  async read(path: string): Promise<string | null> {
    return this.files.get(path) ?? null;
  }

  async write(path: string, content: string): Promise<boolean> {
    this.files.set(path, content);
    return true;
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(path);
  }

  async list(dir: string, maxEntries = 100): Promise<readonly string[]> {
    const results: string[] = [];
    for (const key of this.files.keys()) {
      if (key.startsWith(dir)) {
        results.push(key);
        if (results.length >= maxEntries) break;
      }
    }
    return results;
  }

  /** Test helper: seed a file. */
  seed(path: string, content: string): void {
    this.files.set(path, content);
  }
}
