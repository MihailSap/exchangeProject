"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import styles from "./Administration.module.scss";
import { readDecisions, subscribeDecisions } from "../model/decision-log";

import type { DecisionEntry } from "../model/decision-log";

import { Select } from "@/src/shared/ui/select";

const pageSize = 10;
const formatDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" });

export function AdminDecisionLog({ active }: { active: boolean }) {
  const [entries, setEntries] = useState<DecisionEntry[]>([]);
  const [query, setQuery] = useState("");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(0);

  useEffect(() => {
    if (!active) return;

    const refresh = () => setEntries(readDecisions());
    refresh();

    return subscribeDecisions(refresh);
  }, [active]);

  const actions = [...new Set(entries.map((entry) => entry.action))];
  const filtered = entries.filter((entry) => (!action || entry.action === action) &&
    [entry.target, entry.reason, entry.moderator].some((value) => value?.toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru"))));

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);

  return (
    <section className={styles.panel} aria-labelledby="admin-log-title">
      <div className={styles.heading}>
        <div>
          <h2 id="admin-log-title">Журнал решений</h2>
          <p>История действий модераторов за последние 90 дней</p>
        </div>
        <span className={styles.counter}>{filtered.length}</span>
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
      {filtered.length ? (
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
            <tbody>{filtered.slice(current * pageSize, (current + 1) * pageSize).map((entry) => (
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
      ) : <p className={styles.state}>Решений пока нет.</p>}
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
