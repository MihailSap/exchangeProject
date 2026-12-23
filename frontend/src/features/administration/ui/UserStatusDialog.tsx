"use client";

import { useState } from "react";

import styles from "./Administration.module.scss";
import { setUserFrozen, warnUser } from "../api/admin-api";
import { reasonError } from "../model/contracts";

import type { AdminUser } from "../model/contracts";
import type { FormEvent } from "react";

import { FormField } from "@/src/shared/ui/form-field";
import { Modal } from "@/src/shared/ui/modal";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

type Props = {
  user: AdminUser;
  warning?: boolean;
  onClose: () => void;
  onSaved: () => void;
  onDenied: (error: unknown) => boolean;
};

export function UserStatusDialog({ user, warning = false, onClose, onSaved, onDenied }: Props) {
  const frozen = user.status !== "FROZEN";
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();
  const error = reasonError(reason);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    if (busy || ((warning || frozen) && error)) return;

    setBusy(true);
    try {
      if (warning) await warnUser(user.id, reason);
      else await setUserFrozen(user.id, frozen, reason);

      notify({
        kind: "success",
        title: warning ? "Предупреждение отправлено" : frozen ? "Пользователь заморожен" : "Пользователь разморожен",
      });
      onSaved();
    } catch (error) {
      if (!onDenied(error))
        notify({
          kind: "error",
          title: error instanceof Error ? error.message : "Не удалось изменить статус пользователя",
        });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={warning ? "Предупредить пользователя?" : frozen ? "Заморозить пользователя?" : "Разморозить пользователя?"}
      onClose={onClose}
      busy={busy}
    >
      <form className={styles.dialogForm} onSubmit={submit}>
        <p>
          {warning ? "Отправить предупреждение для" : frozen ? "Ограничить доступ к обменам для" : "Восстановить доступ к обменам для"}
          {" "}
          <strong>{user.name}</strong>
          ?
        </p>
        {(warning || frozen) && (
          <FormField
            label={warning ? "Причина предупреждения" : "Причина заморозки"}
            name="freeze-reason"
            value={reason}
            onChange={setReason}
            onBlur={() => setTouched(true)}
            maxLength={500}
            error={touched ? error : undefined}
            required
            multiline
            disabled={busy}
          />
        )}
        <div className={styles.actions}>
          <button className={styles.secondary} type="button" disabled={busy} onClick={onClose}>
            Отмена
          </button>
          <button
            className={frozen ? styles.danger : styles.primary}
            type="submit"
            disabled={busy || ((warning || frozen) && Boolean(error))}
          >
            {busy ? "Сохраняем…" : warning ? "Предупредить" : frozen ? "Заморозить" : "Разморозить"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
