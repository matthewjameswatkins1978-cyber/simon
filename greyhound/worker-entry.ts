import { validateWorkerRequest } from "../src/greyhound/protocol.js";
import { createGreyhoundWorkerCore } from "../src/greyhound/worker-core.js";

const core = createGreyhoundWorkerCore();

self.onmessage = (ev: MessageEvent) => {
  const data = ev.data;
  if (!data || typeof data !== "object" || data.type !== "run" || typeof data.id !== "number") {
    return;
  }
  if (!validateWorkerRequest(data.payload)) {
    (self as unknown as { postMessage: (v: unknown) => void }).postMessage({
      type: "error",
      id: data.id,
      code: "WORKER_INVALID_REQUEST",
      message: "Worker request failed schema validation",
    });
    return;
  }
  const res = core.handle(data.payload);
  (self as unknown as { postMessage: (v: unknown) => void }).postMessage({
    type: "result",
    id: data.id,
    value: res,
  });
};
