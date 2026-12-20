"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import styles from "./Report.module.scss";
import { ReportDialog } from "./ReportDialog";

import type { ComplaintTarget } from "@/src/entities/complaint";

import { readSession, useSession, updateSessionProfile } from "@/src/entities/session";
import { Icon } from "@/src/shared/ui/icon";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

const labels = { LOT: "Пожаловаться на лот", USER: "Пожаловаться на пользователя", MESSAGE: "Пожаловаться на сообщение" };

export function ReportButton({ target, variant = "link" }: { target: ComplaintTarget; variant?: "link" | "icon" }) {
  const { user, ready } = useSession();
  const router = useRouter();
  const { notify } = useToast();
  const [reporterId, setReporterId] = useState<number>();
  const [checking, setChecking] = useState(false);
  const label = labels[target.type];

  async function show() {
    if (!user) {
      router.push("/login");

      return;
    }

    setChecking(true);
    try {
      const current = user.emailConfirmed === undefined ? await updateSessionProfile() : user;
      if (current.status !== "ACTIVE" || !current.emailConfirmed) {
        notify({ kind: "error", title: current.status !== "ACTIVE" ? "Аккаунт ограничен" : "Подтвердите почту для подачи жалобы" });

        return;
      }

      if (readSession()?.user.id === current.id) setReporterId(current.id);
    } catch (error) {
      notify({ kind: "error", title: error instanceof Error ? error.message : "Не удалось открыть форму жалобы" });
    } finally {
      setChecking(false);
    }
  }

  if (String(user?.id) === target.subject.id) return null;

  return (
    <>
      <button
        type="button"
        className={variant === "icon" ? styles.compact : styles.link}
        aria-label={label}
        title={label}
        disabled={!ready || checking}
        onClick={() => void show()}
      >
        <Icon name="flag" />
        {variant !== "icon" && label}
      </button>
      {reporterId !== undefined && reporterId === user?.id && <ReportDialog target={target} userId={reporterId} onClose={() => setReporterId(undefined)} />}
    </>
  );
}
