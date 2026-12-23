"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import styles from "./Administration.module.scss";
import { UserRoleDialog } from "./UserRoleDialog";
import { UserStatusDialog } from "./UserStatusDialog";
import { getAdminUsers } from "../api/admin-api";

import type { AdminUser, UsersPage } from "../model/contracts";
import type { FormEvent } from "react";

import { useSession } from "@/src/entities/session";
import { ApiError } from "@/src/shared/api/client";
import { Avatar } from "@/src/shared/ui/avatar";
import { EmptyState } from "@/src/shared/ui/empty-state";
import { Icon } from "@/src/shared/ui/icon";
import { Loading } from "@/src/shared/ui/loading";
import { Select } from "@/src/shared/ui/select";

type Props = { userId: number; active: boolean; onDenied: (error: unknown) => boolean };

export function AdminUsers({ userId, active, onDenied }: Props) {
  const router = useRouter();
  const { user: sessionUser, setUser } = useSession();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<UsersPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState(false);
  const [selected, setSelected] = useState<AdminUser | null>(null);
  const [roleTarget, setRoleTarget] = useState<AdminUser | null>(null);
  useEffect(() => {
    if (!active) return;

    let current = true;
    setLoading(true);
    setError(null);
    void getAdminUsers(page, filter, status)
      .then((data) => {
        if (!current) return;

        if (data.page !== page)
          throw new ApiError("Сервер вернул другую страницу пользователей", 502);

        if (page > 0 && data.totalPages <= page) {
          setPage(Math.max(0, data.totalPages - 1));

          return;
        }

        setResult(data);
      })
      .catch((error: unknown) => {
        if (!current || onDenied(error)) return;

        setResult(null);
        setError(
          error instanceof Error ? error.message : "Не удалось загрузить пользователей",
        );
      })
      .finally(() => {
        if (current) setLoading(false);
      });

    return () => {
      current = false;
    };
  }, [page, filter, status, attempt, onDenied, active]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(0);
    setFilter(query.trim());
  }

  return (
    <section className={styles.panel} aria-labelledby="admin-users-title">
      <div className={styles.heading}>
        <div>
          <h2 id="admin-users-title">Пользователи</h2>
          <p>Управление аккаунтами и доступом к сервису</p>
        </div>
        {!loading && result && <span className={styles.counter}>{result.totalElements}</span>}
      </div>
      <form className={styles.search} onSubmit={search}>
        <label htmlFor="admin-user-search" className={styles.srOnly}>
          Поиск пользователей
        </label>
        <Icon name="search" />
        <input
          id="admin-user-search"
          type="search"
          maxLength={120}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Имя пользователя"
        />
        <button type="submit" className={styles.primary}>
          Найти
        </button>
      </form>
      <div className={styles.statusFilter}>
        <span id="admin-user-status-label">Статус:</span>
        <div className={styles.statusControl}>
          <Select
            id="admin-user-status"
            value={status}
            variant="filter"
            labelledBy="admin-user-status-label"
            options={[
              { value: "", label: "Все пользователи" },
              { value: "ACTIVE", label: "Активные" },
              { value: "FROZEN", label: "Замороженные" },
            ]}
            onChange={(value) => {
              setStatus(value);
              setPage(0);
            }}
          />
        </div>
      </div>
      {loading ? (
        <Loading label="Загружаем пользователей…" />
      ) : error ? (
        <div className={styles.state} role="status">
          <p>{error}</p>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => setAttempt((value) => value + 1)}
          >
            Повторить загрузку
          </button>
        </div>
      ) : (
        result && (
          <>
            {result.content.length === 0 ? (
              <EmptyState
                title="Пользователи не найдены"
                icon="search"
                action={filter || status ? { label: "Сбросить поиск и фильтры", onClick: () => {
                  setQuery("");
                  setFilter("");
                  setStatus("");
                  setPage(0);
                } } : undefined}
              />
            ) : (
              <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Таблица пользователей">
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Пользователь</th>
                      <th scope="col">Регистрация</th>
                      <th scope="col">Статус и роль</th>
                      <th scope="col">Действия</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.content.map((user) => (
                      <tr key={user.id}>
                        <td>
                          <div className={styles.identity}>
                            <Avatar name={user.name} src={user.avatarUrl} />
                            <div>
                              <Link href={user.id === userId ? "/profile" : `/users/${user.id}`}>
                                {user.name}
                              </Link>
                              <span>{user.email}</span>

                            </div>
                          </div>
                        </td>
                        <td>
                          <time dateTime={user.createdAt}>{new Intl.DateTimeFormat("ru-RU").format(new Date(user.createdAt))}</time>
                        </td>
                        <td>
                          <div className={styles.badges}>
                            <span className={user.status === "FROZEN" ? styles.frozen : styles.active}>
                              {user.status === "FROZEN" ? "Заморожен" : "Активен"}
                            </span>
                            <span className={user.role === "ADMIN" ? styles.adminBadge : styles.badge}>
                              {user.role === "ADMIN" ? "Администратор" : "Пользователь"}
                            </span>
                            <small>
                              {user.emailConfirmed ? "Почта подтверждена" : "Почта не подтверждена"}
                              {user.frozenReason && <span>{user.frozenReason}</span>}
                            </small>
                          </div>
                        </td>
                        <td>
                          <div className={styles.userActions}>
                            <button
                              type="button"
                              className={user.status === "FROZEN" ? styles.secondary : styles.dangerOutline}
                              disabled={user.id === userId || (user.role === "ADMIN" && user.status !== "FROZEN")}
                              title={
                                user.id === userId ? "Нельзя заморозить собственный аккаунт" : undefined
                              }
                              onClick={() => {
                                setWarning(false);
                                setSelected(user);
                              }}
                            >
                              {user.status === "FROZEN" ? "Разморозить" : "Заморозить"}
                            </button>
                            <button
                              type="button"
                              className={styles.secondary}
                              disabled={user.id === userId}
                              onClick={() => {
                                setWarning(true);
                                setSelected(user);
                              }}
                            >Предупредить
                            </button>
                            <button
                              type="button"
                              className={user.role === "ADMIN" ? styles.dangerOutline : styles.secondary}
                              disabled={user.role === "USER" && (user.status !== "ACTIVE" || !user.emailConfirmed)}
                              title={user.role === "USER" && (user.status !== "ACTIVE" || !user.emailConfirmed) ? "Доступно активным пользователям с подтверждённой почтой" : undefined}
                              onClick={() => setRoleTarget(user)}
                            >
                              {user.role === "ADMIN" ? "Снять права администратора" : "Назначить администратором"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {result.totalPages > 1 && (
              <nav className={styles.pagination} aria-label="Страницы пользователей">
                <button
                  className={styles.secondary}
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage((value) => value - 1)}
                >
                  <Icon name="back" />
                  Назад
                </button>
                <span>
                  {page + 1} из {result.totalPages}
                </span>
                <button
                  className={styles.secondary}
                  type="button"
                  disabled={page + 1 >= result.totalPages}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Далее
                  <Icon name="arrow" />
                </button>
              </nav>
            )}
          </>
        )
      )}
      {selected && (
        <UserStatusDialog
          user={selected}
          warning={warning}
          onClose={() => setSelected(null)}
          onDenied={onDenied}
          onSaved={() => {
            setSelected(null);
            setAttempt((value) => value + 1);
          }}
        />
      )}
      {roleTarget && (
        <UserRoleDialog
          user={roleTarget}
          onClose={() => setRoleTarget(null)}
          onDenied={onDenied}
          onSaved={() => {
            setRoleTarget(null);
            if (roleTarget.id === userId && sessionUser?.id === userId) {
              setUser({ ...sessionUser, role: "USER" });
              router.replace("/");

              return;
            }

            setAttempt((value) => value + 1);
          }}
        />
      )}
    </section>
  );
}
