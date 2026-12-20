import { createSessionManager, SessionRequest, SessionResponse } from "../src/repl/index.js";

const manager = createSessionManager();

export function handleConsoleWorkerRequest(req: SessionRequest): SessionResponse {
  return manager.handle(req);
}

if (typeof self !== "undefined" && typeof (self as { postMessage?: unknown }).postMessage === "function") {
  self.onmessage = (ev: MessageEvent<{ readonly type?: string; readonly id?: number; readonly payload?: SessionRequest }>) => {
    const data = ev.data;
    if (data && typeof data === "object" && data.type === "run" && data.payload && data.id !== undefined) {
      const res = handleConsoleWorkerRequest(data.payload);
      (self as unknown as { postMessage: (v: unknown) => void }).postMessage({ type: "result", id: data.id, value: res });
      return;
    }
    const res = handleConsoleWorkerRequest(data as unknown as SessionRequest);
    (self as unknown as { postMessage: (v: SessionResponse) => void }).postMessage(res);
  };
}
