"use client";

import { useState } from "react";

import styles from "./Report.module.scss";

import type { ComplaintPhoto, ComplaintReason, ComplaintTarget } from "@/src/entities/complaint";
import type { FormEvent } from "react";

import {
  COMPLAINT_COMMENT_LIMIT, COMPLAINT_PHOTO_LIMIT, ComplaintImage, complaintCommentError, complaintPhotoError,
  complaintReasons, complaintTypes, submitComplaint,
} from "@/src/entities/complaint";
import { readSession } from "@/src/entities/session";
import { FormField } from "@/src/shared/ui/form-field";
import { Icon } from "@/src/shared/ui/icon";
import { Modal } from "@/src/shared/ui/modal";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function ReportDialog({ target, userId, onClose }: { target: ComplaintTarget; userId: number; onClose: () => void }) {
  const { notify } = useToast();
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [reasonTouched, setReasonTouched] = useState(false);
  const [commentTouched, setCommentTouched] = useState(false);
  const [photos, setPhotos] = useState<ComplaintPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const error = complaintCommentError(reason, comment);
  const validReason = complaintReasons.some(({ value }) => value === reason);
  const title = complaintTypes.find(({ value }) => value === target.type)?.label;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !validReason || error) return;

    setBusy(true);
    try {
      const user = readSession()?.user;
      if (!user || user.id !== userId || user.status !== "ACTIVE" || !user.emailConfirmed)
        throw new Error("Подача жалобы недоступна");

      await submitComplaint({ target, reporter: { id: String(user.id), name: user.name }, reason: reason as ComplaintReason, comment, photos });
      notify({ kind: "success", title: "Жалоба отправлена", description: "Модератор рассмотрит её в течение 48 часов." });
      onClose();
    } catch (failure) {
      notify({ kind: "error", title: failure instanceof Error ? failure.message : "Не удалось отправить жалобу" });
    } finally {
      setBusy(false);
    }
  }

  function addPhotos(files: FileList | null) {
    const next = [...photos, ...Array.from(files ?? []).map((file) => ({ id: crypto.randomUUID(), name: file.name, source: file }))];
    const validation = complaintPhotoError(next);
    if (validation) {
      notify({ kind: "error", title: validation });

      return;
    }

    setPhotos(next);
  }

  return (
    <Modal title="Подать жалобу" onClose={onClose} busy={busy}>
      <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
        <div className={styles.target}>
          {target.photos?.[0] && <ComplaintImage source={target.photos[0].source} alt="" className={styles.targetImage} />}
          <div>
            <span>{title}</span>
            <strong>{target.label}</strong>
            {target.type === "MESSAGE" && <small>{target.subject.name}{target.detail ? ` · ${target.detail}` : ""}</small>}
          </div>
        </div>
        <FormField
          name="reason"
          label="Причина жалобы"
          value={reason}
          onChange={setReason}
          onBlur={() => setReasonTouched(true)}
          options={complaintReasons}
          maxLength={50}
          required
          disabled={busy}
          error={reasonTouched && !validReason ? "Выберите причину жалобы" : undefined}
        />
        <FormField
          name="comment"
          label="Комментарий"
          value={comment}
          onChange={setComment}
          onBlur={() => setCommentTouched(true)}
          maxLength={COMPLAINT_COMMENT_LIMIT}
          multiline
          required={reason === "OTHER"}
          optional={reason !== "OTHER"}
          disabled={busy}
          error={commentTouched ? error : undefined}
          placeholder="Расскажите, что произошло"
        />
        <div className={styles.attachments}>
          <div className={styles.fileHeading}>
            <strong>Фотографии</strong>
            <span>Необязательно</span>
          </div>
          {photos.length > 0 && (
            <div className={styles.photos}>
              {photos.map((photo) => (
                <div key={photo.id} className={styles.photo}>
                  <ComplaintImage source={photo.source} alt={photo.name} />
                  <button type="button" aria-label={`Удалить ${photo.name}`} disabled={busy} onClick={() => setPhotos((items) => items.filter((item) => item.id !== photo.id))}>
                    <Icon name="close" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {photos.length < COMPLAINT_PHOTO_LIMIT && (
            <label className={styles.upload}>
              <Icon name="plus" />
              {" "}
              Прикрепить фото
              <input
                type="file"
                accept="image/jpeg,image/png"
                multiple
                disabled={busy}
                onChange={(event) => {
                  addPhotos(event.currentTarget.files);
                  event.currentTarget.value = "";
                }}
              />
            </label>
          )}
          <small>JPG или PNG, до 5 фотографий по 10 МБ.</small>
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={onClose} disabled={busy}>Отмена</button>
          <button type="submit" className={styles.primary} disabled={busy || !validReason || Boolean(error)}>{busy ? "Отправляем…" : "Отправить жалобу"}</button>
        </div>
      </form>
    </Modal>
  );
}
