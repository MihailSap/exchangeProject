"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import complaintStyles from "./AdminComplaints.module.scss";
import styles from "./Administration.module.scss";
import { recordDecision } from "../model/decision-log";

import type { Complaint, ComplaintAction, ComplaintDecision, ComplaintPhoto } from "@/src/entities/complaint";
import type { FormEvent } from "react";

import {
  COMPLAINT_COMMENT_LIMIT, COMPLAINT_REVIEW_TIME, ComplaintImage, availableComplaintActions, complaintActions, complaintReasonLabel,
  complaintStatuses, resolveComplaint,
} from "@/src/entities/complaint";
import { getLot } from "@/src/entities/lot";
import { readSession } from "@/src/entities/session";
import { dataSources } from "@/src/shared/config/data-sources";
import { FormField } from "@/src/shared/ui/form-field";
import { Modal } from "@/src/shared/ui/modal";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" });
const decisions = [{ value: "ACCEPTED", label: "Удовлетворить жалобу" }, { value: "REJECTED", label: "Отклонить жалобу" }];

export function ComplaintReviewDialog({ complaint, userId, onClose, onSaved, onDenied }: { complaint: Complaint; userId: number; onClose: () => void; onSaved: () => void; onDenied: (error: unknown) => boolean }) {
  const { notify } = useToast();
  const [status, setStatus] = useState("");
  const [actions, setActions] = useState<ComplaintAction[]>([]);
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [objectPhotos, setObjectPhotos] = useState<ComplaintPhoto[] | undefined>(complaint.target.photos);
  const accepted = status === "ACCEPTED";
  const valid = status === "REJECTED" || (accepted && actions.length > 0 && Boolean(note.trim()));

  useEffect(() => {
    if (dataSources.complaints !== "api" || complaint.target.type !== "LOT") return;

    let active = true;
    void getLot(Number(complaint.target.id)).then((lot) => {
      if (active) setObjectPhotos(lot.photos.map((photo) => ({ id: String(photo.id), name: lot.title, source: photo.name })));
    }).catch((failure: unknown) => {
      if (active) notify({ kind: "error", title: failure instanceof Error ? failure.message : "Не удалось загрузить фотографии лота" });
    });

    return () => {
      active = false;
    };
  }, [complaint.target.type, complaint.target.id, notify]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || busy) return;

    setBusy(true);
    try {
      const user = readSession()?.user;
      if (!user || user.id !== userId || user.role !== "ADMIN" || user.status !== "ACTIVE")
        throw new Error("Действие недоступно");

      await resolveComplaint(complaint, {
        moderator: { id: String(user.id), name: user.name }, at: Date.now(),
        status: status as ComplaintDecision["status"], actions, note,
      });
      notify({ kind: "success", title: "Решение сохранено" });
      recordDecision({ action: status === "ACCEPTED" ? "Жалоба удовлетворена" : "Жалоба отклонена", target: complaint.target.label, href: complaint.target.href, reason: note.trim() });
      if (status === "ACCEPTED") {
        for (const action of actions) {
          const label = action === "WARN_USER"
            ? dataSources.complaints === "mock" ? "Предупреждение отправлено" : "Решение о предупреждении пользователя"
            : action === "FREEZE_ACCOUNT" ? "Решение о заморозке аккаунта" : "Решение о скрытии лота";

          recordDecision({ action: label, target: action === "HIDE_LOT" ? complaint.target.label : complaint.target.subject.name, reason: note.trim() });
        }
      }

      onSaved();
    } catch (failure) {
      if (onDenied(failure)) return;

      notify({ kind: "error", title: failure instanceof Error ? failure.message : "Не удалось сохранить решение" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Жалоба" size="wide" onClose={onClose} busy={busy}>
      <form className={styles.dialogForm} onSubmit={(event) => void submit(event)} noValidate>
        <dl className={styles.lotDetails}>
          <dt>Объект</dt>
          <dd className={complaintStyles.fullText}>{complaint.target.href ? <Link className={complaintStyles.link} href={complaint.target.href} target="_blank" rel="noopener noreferrer">{complaint.target.label}</Link> : complaint.target.label}</dd>
          {complaint.target.type === "MESSAGE" && (
            <>
              <dt>Лот</dt>
              <dd>{complaint.target.detail}</dd>
              {complaint.target.messageAt !== undefined && (
                <>
                  <dt>Дата сообщения</dt>
                  <dd>{dateFormat.format(complaint.target.messageAt)}</dd>
                </>
              )}
            </>
          )}
          <dt>{complaint.target.type === "LOT" ? "Владелец" : "Пользователь"}</dt>
          <dd>{complaint.target.subject.name}</dd>
          <dt>Заявитель</dt>
          <dd>{complaint.reporter.name}</dd>
          <dt>Причина</dt>
          <dd>{complaintReasonLabel(complaint.reason)}</dd>
          <dt>Комментарий</dt>
          <dd className={complaintStyles.fullText}>{complaint.comment || "Нет комментария"}</dd>
          <dt>Дата подачи</dt>
          <dd>{dateFormat.format(complaint.createdAt)}</dd>
          <dt>Срок рассмотрения</dt>
          <dd>{dateFormat.format(complaint.createdAt + COMPLAINT_REVIEW_TIME)}</dd>
          <dt>Статус</dt>
          <dd>
            <span className={`${complaintStyles.status} ${complaintStyles[complaint.status]}`}>{complaintStatuses[complaint.status]}</span>
          </dd>
        </dl>
        {[{ label: "Фотографии объекта", photos: objectPhotos }, { label: "Приложенные фотографии", photos: complaint.photos }].map(({ label, photos }) => (
          photos?.length ? (
            <section key={label} className={complaintStyles.evidence}>
              <h3>{label}</h3>
              {photos.map((photo) => <ComplaintImage key={photo.id} source={photo.source} alt={photo.name} className={complaintStyles.evidenceImage} />)}
            </section>
          ) : null
        ))}
        {complaint.decision ? (
          <dl className={styles.lotDetails}>
            <dt>Модератор</dt>
            <dd>{complaint.decision.moderator.name}</dd>
            <dt>Дата решения</dt>
            <dd>{dateFormat.format(complaint.decision.at)}</dd>
            <dt>Меры</dt>
            <dd>{complaintActions.filter(({ value }) => complaint.decision?.actions?.includes(value)).map(({ label }) => label).join(", ") || (complaint.decision.actions ? "Не применены" : "Нет сведений")}</dd>
            <dt>Причина решения</dt>
            <dd className={complaintStyles.fullText}>{complaint.decision.note || "Не указана"}</dd>
          </dl>
        ) : complaint.status === "PENDING" ? (
          <>
            <FormField
              name="decision"
              label="Решение"
              value={status}
              onChange={setStatus}
              onBlur={() => undefined}
              options={decisions}
              maxLength={20}
              required
              disabled={busy}
            />
            {accepted && (
              <fieldset className={complaintStyles.measures}>
                <legend>Меры</legend>
                {availableComplaintActions(complaint.target.type).map(({ value, label }) => (
                  <label key={value}>
                    <input
                      type="checkbox"
                      checked={actions.includes(value)}
                      disabled={busy}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        setActions((items) => checked ? [...items, value] : items.filter((item) => item !== value));
                      }}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
            )}
            {status && <FormField
              name="note"
              label="Причина решения"
              value={note}
              onChange={setNote}
              onBlur={() => setTouched(true)}
              multiline
              maxLength={COMPLAINT_COMMENT_LIMIT}
              required={accepted}
              optional={!accepted}
              disabled={busy}
              error={touched && accepted && !note.trim() ? "Укажите причину решения" : undefined}
            />}
          </>
        ) : null}
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={busy} onClick={onClose}>{complaint.status === "PENDING" ? "Отмена" : "Закрыть"}</button>
          {complaint.status === "PENDING" && <button type="submit" className={styles.primary} disabled={!valid || busy}>{busy ? "Сохраняем…" : "Сохранить решение"}</button>}
        </div>
      </form>
    </Modal>
  );
}
