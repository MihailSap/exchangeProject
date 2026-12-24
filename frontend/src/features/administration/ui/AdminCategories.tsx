"use client";

import { useState } from "react";

import styles from "./Administration.module.scss";
import { CategoryDialog } from "./CategoryDialog";
import { deleteAdminCategory, getAdminCategories, hideAdminCategory } from "../api/admin-api";
import { categoryRows } from "../model/category-tree";

import type { AdminCategory } from "../model/contracts";
import type { CSSProperties } from "react";

import { treeAncestors } from "@/src/shared/lib/tree";
import { EmptyState } from "@/src/shared/ui/empty-state";
import { Icon } from "@/src/shared/ui/icon";
import { Modal } from "@/src/shared/ui/modal";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

type Props = { initial: AdminCategory[]; onDenied: (error: unknown) => boolean };

type CategoryStyle = CSSProperties & { "--category-depth": number };

const categoryStyle = (depth: number): CategoryStyle => ({ "--category-depth": depth });
export function AdminCategories({ initial, onDenied }: Props) {
  const [categories, setCategories] = useState(initial);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(new Set<number>());
  const [editor, setEditor] = useState<{ category: AdminCategory | null } | null>(null);
  const [pendingAction, setPendingAction] = useState<{ category: AdminCategory; action: "hide" | "delete" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { notify } = useToast();
  const byId = new Map(categories.map((category) => [category.id, category]));

  function inactiveAncestor(category: AdminCategory) {
    const seen = new Set([category.id]);
    let parent = category.parentId === null ? undefined : byId.get(category.parentId);
    while (parent && !seen.has(parent.id)) {
      if (!parent.isActive) return parent;

      seen.add(parent.id);
      parent = parent.parentId === null ? undefined : byId.get(parent.parentId);
    }
  }

  const parents = new Map(categories.map((category) => [category.id, category.parentId]));
  const branches = new Set(categories.map((category) => category.parentId));
  const search = query.trim().toLocaleLowerCase("ru");
  const matching = new Set<number>();
  if (search) {
    for (const category of categories) {
      if (`${category.name} ${category.slug}`.toLocaleLowerCase("ru").includes(search)) {
        matching.add(category.id);
        treeAncestors(category.id, parents).forEach((id) => matching.add(id));
      }
    }
  }

  const visible = categoryRows(categories).filter(({ category }) => search
    ? matching.has(category.id)
    : treeAncestors(category.id, parents).every((id) => expanded.has(id)));

  function toggleBranch(id: number) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);

      return next;
    });
  }

  async function reload() {
    setBusy(true);
    setError(null);
    try {
      setCategories(await getAdminCategories());
    } catch (error) {
      if (!onDenied(error))
        setError(error instanceof Error ? error.message : "Не удалось обновить категории");
    } finally {
      setBusy(false);
    }
  }

  async function confirmAction() {
    if (!pendingAction || busy) return;

    const { category, action } = pendingAction;
    setBusy(true);
    try {
      if (action === "hide") await hideAdminCategory(category.id);
      else await deleteAdminCategory(category.id);

      setPendingAction(null);
      notify({ kind: "success", title: action === "hide" ? "Категория скрыта" : "Категория удалена" });
      await reload();
    } catch (error) {
      if (!onDenied(error))
        notify({
          kind: "error",
          title: error instanceof Error ? error.message : action === "hide" ? "Не удалось скрыть категорию" : "Не удалось удалить категорию",
        });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="admin-categories-title" aria-busy={busy}>
      <div className={styles.heading}>
        <div>
          <h2 id="admin-categories-title">Категории</h2>
          <p>Справочник товаров и услуг для обмена</p>
        </div>
        <button
          type="button"
          className={styles.primary}
          disabled={busy || Boolean(error)}
          onClick={() => setEditor({ category: null })}
        >
          <Icon name="plus" />
          Добавить
        </button>
      </div>
      <div className={styles.search}>
        <label htmlFor="admin-category-search" className={styles.srOnly}>
          Поиск категорий
        </label>
        <Icon name="search" />
        <input
          id="admin-category-search"
          type="search"
          maxLength={120}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Название или адрес категории"
        />
        <button
          type="button"
          className={styles.secondary}
          disabled={busy}
          onClick={() => void reload()}
        >
          Обновить
        </button>
      </div>
      {error ? (
        <div className={styles.state} role="status">
          <p>{error}</p>
          <button
            type="button"
            className={styles.secondary}
            disabled={busy}
            onClick={() => void reload()}
          >
            Повторить загрузку
          </button>
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          title={categories.length ? "Категории не найдены" : "Категорий пока нет"}
          description={categories.length ? undefined : "Создайте первую категорию."}
          icon={categories.length ? "search" : "lots"}
          action={categories.length ? { label: "Сбросить поиск", onClick: () => setQuery("") } : { label: "Добавить категорию", onClick: () => setEditor({ category: null }), disabled: busy }}
        />
      ) : (
        <div className={styles.categoryList}>
          {visible.map(({ category, depth }) => (
            <article
              key={category.id}
              style={categoryStyle(depth)}
              className={`${styles.categoryCard}${depth > 0 ? ` ${styles.subcategoryCard}` : ""}`}
            >
              <div>
                <h3 className={styles.categoryTitle}>
                  {!search && branches.has(category.id) && (
                    <button
                      type="button"
                      className={styles.categoryToggle}
                      aria-expanded={expanded.has(category.id)}
                      aria-label={`${expanded.has(category.id) ? "Свернуть" : "Развернуть"} подкатегории ${category.name}`}
                      onClick={() => toggleBranch(category.id)}
                    >
                      <Icon name="chevron" />
                    </button>
                  )}
                  {category.name}
                </h3>
                <span>/{category.slug}</span>
                <small>{!category.isActive ? "Скрыта" : inactiveAncestor(category) ? "Недоступна из-за родительской категории" : "Включена"}</small>
                <small>
                  {category.parentId
                    ? `В разделе «${categories.find((item) => item.id === category.parentId)?.name ?? category.parentId}»`
                    : "Основная категория"}
                </small>
              </div>
              <div className={styles.rowActions}>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={busy}
                  onClick={() => setEditor({ category })}
                >
                  Редактировать
                </button>
                <button
                  type="button"
                  className={`${styles.secondary} ${styles.iconButton}`}
                  aria-label={`Скрыть категорию ${category.name}`}
                  title="Скрыть категорию"
                  disabled={busy || !category.isActive}
                  onClick={() => setPendingAction({ category, action: "hide" })}
                >
                  <Icon name="eyeOff" />
                </button>
                <button
                  type="button"
                  className={styles.iconDanger}
                  aria-label={`Удалить категорию ${category.name}`}
                  title="Удалить категорию"
                  disabled={busy}
                  onClick={() => setPendingAction({ category, action: "delete" })}
                >
                  <Icon name="trash" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {editor && (
        <CategoryDialog
          category={editor.category}
          categories={categories}
          onClose={() => setEditor(null)}
          onDenied={onDenied}
          onSaved={() => {
            setEditor(null);
            void reload();
          }}
        />
      )}
      {pendingAction && (
        <Modal title={pendingAction.action === "hide" ? "Скрыть категорию?" : "Удалить категорию?"} onClose={() => setPendingAction(null)} busy={busy}>
          <div className={styles.dialogForm}>
            {pendingAction.action === "hide" ? (
              <>
                <p>Категория «{pendingAction.category.name}» будет скрыта. Включить её снова можно через редактирование.</p>
                <p>Подкатегории станут недоступны, сохранив собственные настройки активности.</p>
              </>
            ) : (
              <>
                <p>Категория «{pendingAction.category.name}» будет удалена без возможности восстановления.</p>
                {categories.some((category) => category.parentId === pendingAction.category.id) && <p>Её дочерние категории станут основными категориями.</p>}
              </>
            )}
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() => setPendingAction(null)}
              >
                Отмена
              </button>
              <button
                type="button"
                className={pendingAction.action === "hide" ? styles.primary : styles.danger}
                disabled={busy}
                onClick={() => void confirmAction()}
              >
                {pendingAction.action === "hide" ? busy ? "Скрываем…" : "Скрыть" : busy ? "Удаляем…" : "Удалить"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
