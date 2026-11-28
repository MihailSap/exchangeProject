"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { ApiError } from "@/src/shared/api/client";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function useOfferFeedback() {
  const router = useRouter();
  const { notify } = useToast();

  return useCallback((error: unknown, fallback: string) => {
    const message = error instanceof Error ? error.message : fallback;

    notify({ kind: "error", title: message });
    if (error instanceof ApiError) {
      if (error.status === 401) router.replace("/login");

      if (error.status === 403) router.replace("/");
    }

    return message;
  }, [notify, router]);
}
