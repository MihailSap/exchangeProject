import { apiRequest } from "./client";

import { readTokens, SESSION_CHANGED_EVENT } from "@/src/shared/lib/session-storage";

const listeners = new Set<() => void>();
let controller: AbortController | undefined;
let reconnect: ReturnType<typeof setTimeout> | undefined;
let token: string | undefined;

export function publishAccountRefresh() {
  listeners.forEach((listener) => listener());
}

async function connect() {
  if (!listeners.size || controller || !readTokens()) return;

  const scope = new AbortController();
  controller = scope;
  token = readTokens()?.refreshToken;
  try {
    const response = await apiRequest("/events", { authenticated: true, responseType: "response", signal: scope.signal, cache: "no-store" });
    if (!(response instanceof Response) || !response.body) return;

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (!scope.signal.aborted) {
      const result = await reader.read();
      if (result.done) break;

      buffer += decoder.decode(result.value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      if (frames.some((frame) => frame.includes("event:sync"))) publishAccountRefresh();
    }
  } catch {
    if (!scope.signal.aborted && readTokens()) publishAccountRefresh();
  } finally {
    if (controller === scope) {
      controller = undefined;
      if (listeners.size && readTokens()) reconnect = setTimeout(() => void connect(), 2_000);
    }
  }
}

function sessionChanged() {
  const next = readTokens()?.refreshToken;
  if (token === next) return;

  controller?.abort();
  controller = undefined;
  if (reconnect) clearTimeout(reconnect);

  reconnect = undefined;
  token = next;
  if (next) void connect();
}

export function subscribeAccountEvents(listener: () => void) {
  if (!listeners.size) {
    window.addEventListener(SESSION_CHANGED_EVENT, sessionChanged);
    window.addEventListener("storage", sessionChanged);
  }

  listeners.add(listener);
  void connect();

  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener(SESSION_CHANGED_EVENT, sessionChanged);
      window.removeEventListener("storage", sessionChanged);
      controller?.abort();
      controller = undefined;
      if (reconnect) clearTimeout(reconnect);

      reconnect = undefined;
    }
  };
}
