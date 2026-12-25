"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import styles from "./Catalog.module.scss";
import { CatalogFilters } from "./CatalogFilters";
import { CatalogSearch } from "./CatalogSearch";
import {
  EMPTY_FILTERS,
  SORT_OPTIONS,
  catalogParams,
  resultLabel,
} from "../model/catalog";
import { useCatalogPageSize } from "../model/use-catalog-page-size";
import { useServerCatalog } from "../model/use-server-catalog";

import type { CatalogQuery } from "../model/catalog";
import type { CatalogFilters as Filters } from "../model/catalog";

import { useCategories } from "@/src/entities/category/client";
import { CatalogLotCard } from "@/src/entities/lot/ui";
import { getRegions } from "@/src/entities/profile";
import { useSession } from "@/src/entities/session";
import { EmptyState } from "@/src/shared/ui/empty-state";
import { Icon } from "@/src/shared/ui/icon";
import { LoadMore } from "@/src/shared/ui/load-more";
import { Loading } from "@/src/shared/ui/loading";
import { Select } from "@/src/shared/ui/select";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function CatalogBrowser({
  recommendations,
  query,
}: {
  recommendations: boolean;
  query: CatalogQuery;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const pageSize = useCatalogPageSize();
  const { ready, user } = useSession();
  const server = useServerCatalog(query, pageSize, ready, user?.id, recommendations && Boolean(user?.emailConfirmed));
  const [pending, startTransition] = useTransition();
  const [draftQuery, setDraftQuery] = useState(query.q);
  const [draftFilters, setDraftFilters] = useState<Filters>(query);
  const [navigationKind, setNavigationKind] = useState<"replace" | "append">("replace");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { state: categoryState, retry: retryCategories } = useCategories();

  const [regions, setRegions] = useState<string[]>([]);
  const [regionError, setRegionError] = useState("");
  const [regionLoading, setRegionLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const { notify } = useToast();
  useEffect(() => {
    setDraftQuery(query.q);
    setDraftFilters({
      type: query.type,
      category: query.category,
      region: query.region,
      min: query.min,
      max: query.max,
      delivery: query.delivery,
      pickup: query.pickup,
    });
  }, [query.category, query.delivery, query.max, query.min, query.pickup, query.q, query.region, query.type]);

  useEffect(() => {
    let active = true;
    setRegionLoading(true);
    setRegionError("");
    getRegions()
      .then((items) => {
        if (active) setRegions(items);
      })
      .catch((error: unknown) => {
        if (!active) return;

        const message = error instanceof Error ? error.message : "Не удалось загрузить регионы";
        setRegionError(message);
        notify({ kind: "error", title: message });
      })
      .finally(() => {
        if (active) setRegionLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attempt, notify]);

  function navigate(patch: Partial<CatalogQuery>, append = false): void {
    if (pending) return;

    const params = catalogParams({ ...query, page: 1, ...patch });
    setNavigationKind(append ? "append" : "replace");
    startTransition(() => router.push(`${pathname}?${params}`, { scroll: false }));
  }

  const categoryTree = categoryState.status === "ready" ? categoryState.categories : [];
  const categories = categoryTree.map((item) => ({
    id: String(item.id),
    name: item.name,
    parentId: item.parentId == null ? undefined : String(item.parentId),
  }));

  const items = server.items;
  const visible = items;
  const total = server.total;
  const hasMore = server.hasMore;
  const replacing = (pending && navigationKind === "replace") || (!ready || (server.loading && !server.appending));
  const appending = (pending && navigationKind === "append") || server.appending;
  const filterKey = JSON.stringify([
    query.type,
    query.category,
    query.region,
    query.min,
    query.max,
    query.delivery,
    query.pickup,
  ]);

  const categoryPending = query.category && categoryState.status === "loading";

  return (
    <div className={styles.browser}>
      <CatalogSearch
        key={query.q}
        initial={query.q}
        disabled={pending}
        onValueChange={setDraftQuery}
        onSearch={(q) => navigate({ ...draftFilters, q })}
      />
      <div className={styles.toolbar}>
        <span aria-live="polite">
          {replacing || categoryPending || pageSize === null
            ? "Обновляем предложения…"
            : resultLabel(total)}
        </span>
        <div className={styles.sort}>
          <label id="catalog-sort-label" htmlFor="catalog-sort">
            Сортировать:
          </label>
          <Select
            id="catalog-sort"
            labelledBy="catalog-sort-label"
            variant="sort"
            value={query.sort}
            disabled={pending}
            onChange={(value) => {
              const sort = SORT_OPTIONS.find((item) => item.value === value)?.value;
              if (sort) navigate({ sort });
            }}
            options={SORT_OPTIONS}
          />
        </div>
      </div>
      <div className={styles.layout}>
        <aside className={styles.sidebar} aria-label="Фильтры каталога">
          <button
            type="button"
            className={styles.filterToggle}
            aria-expanded={filtersOpen}
            aria-controls="catalog-filters-panel"
            onClick={() => setFiltersOpen((value) => !value)}
          >
            Фильтры
            {" "}
            <Icon name="down" />
          </button>
          <div id="catalog-filters-panel" className={styles.filterContent} data-open={filtersOpen}>
            {(categoryState.status === "loading" || regionLoading) && (
              <Loading compact label="Загружаем фильтры…" />
            )}
            {categoryState.status === "error" && (
              <div className={styles.referenceError}>
                <p>{categoryState.message}</p>
                <button type="button" disabled={pending} onClick={retryCategories}>
                  Повторить загрузку категорий
                </button>
              </div>
            )}
            {regionError && (
              <div className={styles.referenceError}>
                <p>{regionError}</p>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  Повторить загрузку регионов
                </button>
              </div>
            )}
            <CatalogFilters
              key={filterKey}
              initial={query}
              categories={categories}
              regions={regions}
              disabled={pending}
              categoriesDisabled={categoryState.status !== "ready"}
              regionsDisabled={regionLoading || Boolean(regionError)}
              onDraftChange={setDraftFilters}
              onApply={(filters) => navigate({ ...filters, q: draftQuery })}
              onReset={() => {
                setDraftFilters(EMPTY_FILTERS);
                navigate({ ...EMPTY_FILTERS, q: draftQuery });
              }}
            />
          </div>
        </aside>
        <section
          className={styles.results}
          aria-label="Результаты поиска"
          aria-busy={pending || server.loading || Boolean(categoryPending) || pageSize === null}
        >
          {server.error && visible.length === 0 ? (
            <div className={styles.empty} role="status">
              <p>{server.error}</p>
              <button type="button" className={styles.secondaryButton} onClick={server.retry}>Повторить</button>
              <button type="button" className={styles.secondaryButton} onClick={() => navigate({ ...EMPTY_FILTERS, sort: "newest", q: "" })}>Сбросить поиск и фильтры</button>
            </div>
          ) : replacing || categoryPending || pageSize === null ? (
            <div className={styles.resultsLoading}>
              <Loading label="Ищем подходящие варианты…" />
              <div className={styles.skeletonGrid} aria-hidden="true">
                {Array.from({ length: pageSize ?? 0 }, (_, id) => (
                  <div className={styles.skeleton} key={id}>
                    <span />
                    <span />
                    <span />
                  </div>
                ))}
              </div>
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              heading="h2"
              title="Пока ничего не нашли"
              description="Попробуйте другой запрос или расширьте фильтры."
              icon="search"
              action={{ label: "Сбросить поиск и фильтры", onClick: () => navigate({ ...EMPTY_FILTERS, q: "" }) }}
            />
          ) : (
            <>
              <ul className={styles.grid}>
                {visible.map((item, index) => (
                  <li key={item.id}>
                    <CatalogLotCard item={item} eager={index < 4} />
                  </li>
                ))}
              </ul>
              {server.error && (
                <div className={styles.referenceError} role="status">
                  <p>{server.error}</p>
                  <button type="button" onClick={server.retry}>Повторить загрузку</button>
                </div>
              )}
              <div className={styles.pagination}>
                <span aria-live="polite">
                  Показано {visible.length} из {total}
                </span>
                <div className={styles.loadMoreSlot}>
                  {(appending || (hasMore && !server.error)) && (
                    <LoadMore busy={appending || pending} onClick={() => navigate({ page: query.page + 1 }, true)} />
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
