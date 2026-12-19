import { readSession } from "@/src/entities/session";

export type DecisionEntry = {
  id: string;
  action: string;
  target: string;
  href?: string;
  reason?: string;
  moderator: string;
  at: number;
};

const key = "exchange.moderation-decisions.v1";
const event = "exchange:moderation-decisions";

export function readDecisions(): DecisionEntry[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");

    return Array.isArray(value) ? value.filter((item) => item && typeof item.id === "string" && typeof item.at === "number" && typeof item.action === "string" && typeof item.target === "string" && typeof item.moderator === "string" && item.at > Date.now() - 90 * 86400_000) : [];
  } catch {
    return [];
  }
}

export function recordDecision(entry: Omit<DecisionEntry, "id" | "at" | "moderator">) {
  const user = readSession()?.user;
  if (user?.role !== "ADMIN") return;

  try {
    localStorage.setItem(key, JSON.stringify([{ ...entry, id: crypto.randomUUID(), at: Date.now(), moderator: user.name }, ...readDecisions()]));
    window.dispatchEvent(new Event(event));
  } catch {
    return;
  }
}

export function subscribeDecisions(listener: () => void) {
  window.addEventListener(event, listener);
  window.addEventListener("storage", listener);

  return () => {
    window.removeEventListener(event, listener);
    window.removeEventListener("storage", listener);
  };
}
