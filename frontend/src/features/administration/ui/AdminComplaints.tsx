"use client";

import { useEffect, useState } from "react";

import complaintStyles from "./AdminComplaints.module.scss";
import styles from "./Administration.module.scss";
import { ComplaintReviewDialog } from "./ComplaintReviewDialog";

import type { Complaint, ComplaintType } from "@/src/entities/complaint";

import {
  COMPLAINT_REVIEW_TIME, complaintReasonLabel, complaintStatuses, complaintTypes, getServerComplaintPage,
} from "@/src/entities/complaint";
import { EmptyState } from "@/src/shared/ui/empty-state";
import { Loading } from "@/src/shared/ui/loading";

const pageSize = 6;
const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" });

export function AdminComplaints({ active, userId, onDenied }: { active: boolean; userId: number; onDenied: (error: unknown) => boolean }) {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [counts, setCounts] = useState({ LOT: 0, USER: 0, MESSAGE: 0 });
  const [pending, setPending] = useState(0);
  const [total, setTotal] = useState(0);
  const [category, setCategory] = useState<ComplaintType>("LOT");
  const [pages, setPages] = useState<Record<ComplaintType, number>>({ LOT: 0, USER: 0, MESSAGE: 0 });
  const [selected, setSelected] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const page = pages[category];
  useEffect(() => {
    if (!active) return;

    let current = true;
    setLoading(true);

    function load() {
      void getServerComplaintPage(category, page, pageSize).then((result) => {
        if (!current) return;

        setComplaints(result.items);
        setCounts(result.counts);
        setPending(result.pending);
        setTotal(result.total);
        setError("");
      }).catch((failure: unknown) => {
        if (!current || onDenied(failure)) return;

        setComplaints([]);
        setError(failure instanceof Error ? failure.message : "Не удалось загрузить жалобы");
      }).finally(() => {
        if (current) setLoading(false);
      });
    }

    load();

    return () => {
      current = false;
    };
  }, [active, userId, attempt, onDenied, category, page]);

  const items = complaints;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = complaints.find((item) => item.id === selected);

  function changePage(next: number) {
    setPages((previous) => ({ ...previous, [category]: next }));
  }

  return (
    <section className={styles.panel} aria-labelledby="admin-complaints-title">
      <div className={styles.heading}>
        <div>
          <h2 id="admin-complaints-title">Жалобы</h2>
          <p>Рассмотрение жалоб на лоты, пользователей и сообщения</p>
        </div>
        {!loading && !error && <span className={styles.counter}>{pending} на рассмотрении</span>}
      </div>
      <nav className={complaintStyles.categories} aria-label="Типы жалоб">
        {complaintTypes.map(({ value, label }) => (
          <button type="button" key={value} aria-pressed={category === value} onClick={() => setCategory(value)}>
            {label}
            <span>{counts[value]}</span>
          </button>
        ))}
      </nav>
      {loading ? <Loading label="Загружаем жалобы…" /> : error ? (
        <div className={styles.state} role="status">
          <p>{error}</p>
          <button className={styles.secondary} type="button" onClick={() => setAttempt((value) => value + 1)}>Повторить загрузку</button>
        </div>
      ) : items.length ? (
        <>
          <div className={styles.tableScroll} role="region" aria-label="Список жалоб" tabIndex={0}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Объект жалобы</th>
                  <th scope="col">Заявитель</th>
                  <th scope="col">Причина</th>
                  <th scope="col">Дата подачи</th>
                  <th scope="col">Статус</th>
                  <th scope="col">Действия</th>
                </tr>
              </thead>
              <tbody>
                {items.map((complaint) => (
                  <tr key={complaint.id}>
                    <td>
                      <div className={complaintStyles.objectCell}>
                        <strong>{complaint.target.label}</strong>
                        {complaint.target.type !== "USER" && <small>{complaint.target.subject.name}</small>}
                      </div>
                    </td>
                    <td>{complaint.reporter.name}</td>
                    <td>{complaintReasonLabel(complaint.reason)}</td>
                    <td className={styles.noWrap}>{dateFormat.format(complaint.createdAt)}
                      {complaint.status === "PENDING" && Date.now() >= complaint.createdAt + COMPLAINT_REVIEW_TIME && <small className={complaintStyles.overdue}>Срок истёк</small>}
                    </td>
                    <td>
                      <span className={`${complaintStyles.status} ${complaintStyles[complaint.status]}`}>{complaintStatuses[complaint.status]}</span>
                    </td>
                    <td>
                      <button className={complaint.status === "PENDING" ? styles.primary : styles.secondary} type="button" onClick={() => setSelected(complaint.id)}>
                        {complaint.status === "PENDING" ? "Рассмотреть" : "Открыть"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <nav className={styles.pagination} aria-label="Страницы жалоб">
              <button type="button" className={styles.secondary} disabled={page === 0} onClick={() => changePage(page - 1)}>Назад</button>
              <span>{page + 1} из {totalPages}</span>
              <button type="button" className={styles.secondary} disabled={page + 1 >= totalPages} onClick={() => changePage(page + 1)}>Далее</button>
            </nav>
          )}
        </>
      ) : <EmptyState title="В этом разделе пока нет жалоб." icon="flag" />}
      {active && current && <ComplaintReviewDialog
        key={current.id}
        complaint={current}
        userId={userId}
        onClose={() => setSelected(undefined)}
        onDenied={onDenied}
        onSaved={() => {
          setSelected(undefined);
          setAttempt((value) => value + 1);
        }}
      />}
    </section>
  );
}
