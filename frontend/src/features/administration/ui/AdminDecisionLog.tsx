"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import styles from "./Administration.module.scss";
import { getDecisionPage } from "../api/admin-api";

type DecisionEntry = Awaited<ReturnType<typeof getDecisionPage>>["entries"][number];

import { EmptyState } from "@/src/shared/ui/empty-state";
import { Select } from "@/src/shared/ui/select";

const pageSize = 10;
const formatDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" });

export function AdminDecisionLog({ active }: { active: boolean }) {
  const [entries, setEntries] = useState<DecisionEntry[]>([]);
  const [query, setQuery] = useState("");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!active) return;

    let current = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void getDecisionPage(page, query.trim(), action, from, to).then((result) => {
        if (current) {
          setEntries(result.entries);
          setTotal(result.total);
          setError("");
        }
      }).catch((failure: unknown) => {
        if (current) setError(failure instanceof Error ? failure.message : "Не удалось загрузить журнал");
      }).finally(() => {
        if (current) setLoading(false);
      });
    }, 250);

    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [active, page, query, action, from, to]);

  const actions = ["Одобрение лота", "Отклонение лота", "Скрытие лота", "Заморозка аккаунта", "Разморозка аккаунта", "Предупреждение пользователя", "Назначение администратора", "Снятие прав администратора", "Жалоба удовлетворена", "Жалоба отклонена"];
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = page;

  return (
    <section className={styles.panel} aria-labelledby="admin-log-title">
      <div className={styles.heading}>
        <div>
          <h2 id="admin-log-title">Журнал решений</h2>
          <p>История действий модераторов за последние 90 дней</p>
        </div>
        <span className={styles.counter}>{total}</span>
      </div>
      <div className={styles.search}>
        <input
          type="search"
          aria-label="Поиск по журналу"
          maxLength={120}
          value={query}
          placeholder="Объект, причина или модератор"
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
        />
      </div>
      <div className={styles.statusFilter}>
        <span id="log-action-label">Действие:</span>
        <div className={styles.statusControl}>
          <Select
            id="log-action"
            value={action}
            variant="filter"
            labelledBy="log-action-label"
            options={[
              { value: "", label: "Все действия" },
              ...actions.map((item) => ({ value: item, label: item })),
            ]}
            onChange={(value) => {
              setAction(value);
              setPage(0);
            }}
          />
        </div>
      </div>
      <div className={styles.statusFilter} role="group" aria-label="Период журнала решений">
        <label className={styles.dateField}>
          <span>С</span>
          <input
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(0);
            }}
          />
        </label>
        <label className={styles.dateField}>
          <span>По</span>
          <input
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(0);
            }}
          />
        </label>
      </div>
      {loading ? <p className={styles.state}>Загружаем журнал…</p> : error ? <p className={styles.state} role="status">{error}</p> : entries.length ? (
        <div className={styles.tableScroll} role="region" aria-label="Журнал решений" tabIndex={0}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Дата</th>
                <th>Действие</th>
                <th>Объект</th>
                <th>Модератор</th>
                <th>Причина</th>
              </tr>
            </thead>
            <tbody>{entries.map((entry) => (
              <tr key={entry.id}>
                <td>{formatDate.format(entry.at)}</td>
                <td>{entry.action}</td>
                <td>{entry.href ? <Link href={entry.href}>{entry.target}</Link> : entry.target}</td>
                <td>{entry.moderator}</td>
                <td className={styles.description}>{entry.reason || "—"}</td>
              </tr>
            ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="Решений пока нет."
          icon="shield"
          action={query || action || from || to ? { label: "Сбросить поиск и фильтры", onClick: () => {
            setQuery("");
            setAction("");
            setFrom("");
            setTo("");
            setPage(0);
          } } : undefined}
        />
      )}
      {pages > 1 && (
        <nav className={styles.pagination} aria-label="Страницы журнала">
          <button type="button" className={styles.secondary} disabled={!current} onClick={() => setPage(current - 1)}>Назад</button>
          <span>{current + 1} из {pages}</span>
          <button type="button" className={styles.secondary} disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>Далее</button>
        </nav>
      )}
    </section>
  );
}
