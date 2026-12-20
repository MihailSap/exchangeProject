"use client";

import { useCallback, useEffect, useState } from "react";

type State = { userId: number; dismissed: string[]; acknowledged: string[]; clearedAt: number };

const event = "exchange:server-notification-state";
const key = (id: number) => `exchange.server-notifications.v1.${id}`;

function read(userId: number): State {
  try {
    const value = JSON.parse(localStorage.getItem(key(userId)) ?? "null");
    if (value && Array.isArray(value.dismissed) && Array.isArray(value.acknowledged) && typeof value.clearedAt === "number")
      return { userId, dismissed: value.dismissed, acknowledged: value.acknowledged, clearedAt: value.clearedAt };
  } catch {
    return { userId, dismissed: [], acknowledged: [], clearedAt: 0 };
  }

  return { userId, dismissed: [], acknowledged: [], clearedAt: 0 };
}

export function useServerNotificationState(userId: number | undefined) {
  const [state, setState] = useState<State>();

  useEffect(() => {
    if (!userId) return;

    const refresh = () => setState(read(userId));
    refresh();
    window.addEventListener(event, refresh);
    window.addEventListener("storage", refresh);

    return () => {
      window.removeEventListener(event, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [userId]);

  const change = useCallback((update: (current: State) => State) => {
    if (!userId) return;

    const next = update(read(userId));
    try {
      localStorage.setItem(key(userId), JSON.stringify(next));
      window.dispatchEvent(new Event(event));
    } catch {
      setState(next);
    }
  }, [userId]);

  return { state: state?.userId === userId ? state : undefined, change };
}
