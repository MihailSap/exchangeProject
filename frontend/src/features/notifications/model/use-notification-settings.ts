"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getNotificationSettings, updateNotificationSetting } from "../api/notifications-api";

import type { NotificationCategory, NotificationSettings } from "./notifications";

import { readSession } from "@/src/entities/session";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function useNotificationSettings(userId?: number) {
  const { notify } = useToast();
  const [snapshot, setSnapshot] = useState<{ userId: number; settings?: NotificationSettings; error?: string; saving?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const scope = useRef<{ userId: number; saving: boolean } | null>(null);
  const current = snapshot?.userId === userId ? snapshot : undefined;
  const settings = current?.settings;

  useEffect(() => {
    if (userId === undefined || readSession()?.user.id !== userId) return;

    const request = { userId, saving: false };
    scope.current = request;
    setSnapshot({ userId });
    void getNotificationSettings().then((settings) => {
      if (scope.current === request) setSnapshot({ userId, settings });
    }).catch((cause: unknown) => {
      if (scope.current !== request) return;

      const message = cause instanceof Error ? cause.message : "Не удалось загрузить настройки уведомлений.";
      setSnapshot({ userId, error: message });
      notify({ kind: "error", title: message });
    });

    return () => {
      if (scope.current === request) scope.current = null;
    };
  }, [attempt, notify, userId]);

  const setCategory = useCallback(async (category: NotificationCategory, enabled: boolean) => {
    const request = scope.current;
    if (userId === undefined || request?.userId !== userId || readSession()?.user.id !== userId ||
      !settings || settings[category] === enabled || request.saving) return;

    request.saving = true;
    setSnapshot({ userId, settings, saving: true });
    try {
      const updated = await updateNotificationSetting(category, enabled);
      if (scope.current !== request || readSession()?.user.id !== userId) return;

      setSnapshot({ userId, settings: updated });
      notify({ kind: "success", title: "Настройки уведомлений сохранены" });
    } catch (cause: unknown) {
      if (scope.current !== request || readSession()?.user.id !== userId) return;

      setSnapshot({ userId, settings });
      notify({ kind: "error", title: cause instanceof Error ? cause.message : "Не удалось сохранить настройку уведомлений." });
    } finally {
      request.saving = false;
    }
  }, [notify, settings, userId]);

  return {
    settings,
    settingsError: current?.error ?? "",
    savingSettings: Boolean(current?.saving),
    retrySettings: () => setAttempt((value) => value + 1),
    setCategory,
  };
}
