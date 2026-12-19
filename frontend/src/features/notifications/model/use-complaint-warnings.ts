"use client";

import { useEffect, useState } from "react";

import type { NotificationItem } from "./notifications";

import { listComplaintWarnings, subscribeComplaints } from "@/src/entities/complaint";

export function useComplaintWarnings(userId: number | undefined) {
  const [state, setState] = useState<{ userId: number; items: NotificationItem[] }>();

  useEffect(() => {
    if (!userId) return;

    let active = true;
    const id = userId;

    function load() {
      void listComplaintWarnings(id).then((warnings) => {
        if (!active) return;

        setState({
          userId: id,
          items: warnings.map((warning) => ({
            id: warning.id, type: "MODERATOR_WARNING", reason: warning.reason,
            createdAt: new Date(warning.createdAt).toISOString(),
            unread: warning.unread, acknowledged: warning.acknowledged, count: 1,
          })),
        });
      }).catch(() => undefined);
    }

    load();
    const unsubscribe = subscribeComplaints(load);
    const timer = window.setInterval(load, 60_000);

    return () => {
      active = false;
      unsubscribe();
      clearInterval(timer);
    };
  }, [userId]);

  return state?.userId === userId ? state?.items : undefined;
}
