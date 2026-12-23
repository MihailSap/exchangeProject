"use client";

import { useState } from "react";

import styles from "./Administration.module.scss";
import { setUserRole } from "../api/admin-api";

import type { AdminUser } from "../model/contracts";
import type { FormEvent } from "react";

import { Modal } from "@/src/shared/ui/modal";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

type Props = {
  user: AdminUser;
  onClose: () => void;
  onSaved: () => void;
  onDenied: (error: unknown) => boolean;
};

export function UserRoleDialog({ user, onClose, onSaved, onDenied }: Props) {
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();
  const promote = user.role === "USER";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    try {
      await setUserRole(user.id, promote ? "ADMIN" : "USER");
      notify({ kind: "success", title: promote ? "Администратор назначен" : "Права администратора сняты" });
      onSaved();
    } catch (error) {
      if (!onDenied(error)) notify({ kind: "error", title: error instanceof Error ? error.message : "Не удалось изменить роль пользователя" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={promote ? "Назначить администратором?" : "Снять права администратора?"} onClose={onClose} busy={busy}>
      <form className={styles.dialogForm} onSubmit={(event) => void submit(event)}>
        <p>
          <strong>{user.name}</strong>
          {" "}
          {promote ? "получит доступ к админ-панели и инструментам модерации." : "потеряет доступ к админ-панели и инструментам модерации."}
        </p>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={busy} onClick={onClose}>Отмена</button>
          <button type="submit" className={promote ? styles.primary : styles.danger} disabled={busy}>
            {busy ? "Сохраняем…" : promote ? "Назначить администратором" : "Снять права администратора"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
